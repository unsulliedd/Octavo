import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { watchBrokenImages } from "@/files/images";
import type { Doc } from "@/files/useDocuments";
import { dirname, joinPath, MD, safeDecode } from "@/lib/paths";
import { loadTableWidths, save, type Prefs } from "@/settings/storage";
import type { SourceEditor } from "@/source/sourceEditor";
import { currentEntry, type Tab, type Tabs } from "@/tabs/tabs";
import { widenBlocks } from "./breakout";
import { addOpenButtons, largeContent, type LargeContent } from "./largeView";
import { NO_OPTIONS } from "./find";
import type { FindState } from "./FindBar";
import { fragmentTarget } from "./footnotes";
import { renderMermaid } from "./renderDoc";
import { formulasPending, layOutAll, layOutBelow } from "./formulaLayout";
import { anchorAt, headingsIn, scrollTopFor, type Anchor, type Place } from "./scrollAnchor";
import { outlineDashes } from "./sidePanels";
import { enableTaskBoxes } from "./taskBoxes";
import { linkTarget } from "./svgLinks";
import { addResizeHandles, applyWidths, headersOf } from "./tableResize";
import { savedWidths, withWidths, type Widths } from "./tableWidths";
import { useFootnotes } from "./useFootnotes";

export type Heading = { id: string; text: string; level: number };

type Options = {
  /** The reading view's or the editor's document element, the reading area, and the tab strip. */
  article: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
  tabStrip: RefObject<HTMLElement | null>;
  sourceEditor: RefObject<SourceEditor | undefined>;
  sourceHeadingStarts: RefObject<number[]>;
  prefs: Prefs;
  dark: boolean;
  tab: Tab | undefined;
  path: string | undefined;
  doc: Doc | undefined;
  /** The HTML the reading view shows: the edits once rendered, else the file. */
  shownHtml: string | undefined;
  editing: boolean;
  source: boolean;
  editorReady: boolean;
  editorShown: { key: string; root: HTMLElement } | undefined;
  /** Where a reloaded document stays scrolled to. */
  keepScroll: RefObject<Place | undefined>;
  saveScrollSoon: () => void;
  openPath: (path: string, from?: number) => unknown;
  changeTabs: (fn: (s: Tabs) => Tabs) => void;
  /** The task boxes can be ticked: the option is on and nothing else writes the document. */
  tickable: boolean;
  /** Ticks or unticks the task box at `offset` of `file` and saves it; resolves to an error message when nothing was written. */
  tickTask: (file: string, offset: number) => Promise<string | undefined>;
};

/**
 * What the reading area shows around the document: its outline, word count, find, links, the large view,
 * table widths, and the scroll position across tabs and views.
 */
export function useReadingView(o: Options) {
  const { article, scroller, tabStrip, sourceEditor, sourceHeadingStarts, prefs, dark, tab, path, doc, shownHtml, editing, source, editorReady, editorShown, keepScroll, tickable } = o;
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [activeId, setActiveId] = useState<string>();
  const [words, setWords] = useState(0);
  // The diagram, image or table open large over the window.
  const [large, setLarge] = useState<LargeContent>();
  const [find, setFind] = useState<FindState>({ open: false, query: "", options: NO_OPTIONS, replace: "", replaceOpen: false, focusKey: 0 });
  // Counts finished renders of the document (after diagrams), so find searches the final DOM.
  const [rendered, setRendered] = useState(0);
  // Column widths set by hand in the reading view, by file and table.
  const tableWidths = useRef(loadTableWidths());
  const pendingAnchor = useRef<Anchor>(undefined);
  // The task box that had the focus when it was ticked, by its offset; it gets the focus back in the new render.
  const refocus = useRef<number>(undefined);
  // A tick is being written and not yet shown; the boxes wait for it, so the next tick starts from the text it wrote.
  const ticking = useRef(false);

  /** Where the view is, relative to the headings of what it shows (reading view, editor or source). */
  function headingTops() {
    const sc = scroller.current;
    const root = article.current;
    if (!sc) return [];
    const base = sc.getBoundingClientRect().top - sc.scrollTop;
    if (source) return sourceEditor.current?.headingTops().map((top) => top - base) ?? [];
    return root ? headingsIn(root, sc).tops : [];
  }

  /** The outline of the source: its headings down to level 4, by where each starts in the text. */
  function showSourceHeadings() {
    const found = sourceEditor.current?.headings().filter((h) => h.level <= 4) ?? [];
    sourceHeadingStarts.current = found.map((h) => h.from);
    setHeadings(found.map((h, i) => ({ id: `source-heading-${i}`, text: h.text, level: h.level })));
  }
  const currentAnchor = () => anchorAt(headingTops(), scroller.current?.scrollTop ?? 0, scroller.current?.scrollHeight ?? 0);
  function restoreAnchor() {
    const sc = scroller.current;
    const root = article.current;
    const anchor = pendingAnchor.current;
    if (!sc || !anchor) return;
    if (root && formulasPending(root)) {
      const heading = "heading" in anchor ? headingsIn(root, sc).headings[anchor.heading] : undefined;
      if (heading && "heading" in anchor) layOutBelow(root, heading, anchor.offset + sc.clientHeight);
      // A share of the height is only right once everything is laid out.
      else if (!("fraction" in anchor && !anchor.fraction)) layOutAll(root);
    }
    sc.scrollTop = scrollTopFor(anchor, headingTops(), sc.scrollHeight);
    pendingAnchor.current = undefined;
  }

  /** Scrolls the document to `place`: by its anchor when it has one and its heading is still there. */
  function goToPlace({ scroll, anchor }: Place) {
    const sc = scroller.current;
    const root = article.current;
    // The source has the same headings, by their place in the document.
    if (anchor && source && sourceEditor.current) {
      pendingAnchor.current = anchor;
      return restoreAnchor();
    }
    if (sc && root && scroll) {
      if (anchor && headingsIn(root, sc).headings[anchor.heading]?.textContent === anchor.text) {
        pendingAnchor.current = anchor;
        return restoreAnchor();
      }
      layOutAll(root);
    }
    sc?.scrollTo(0, scroll);
  }

  // The tab and document whose place was last returned to.
  const placed = useRef<string>(undefined);
  /** Whether the document shown next goes to a place of its own, so its formulas can wait; one shown again where it is is laid out whole. */
  const returnsToPlace = () => !!tab && (!currentEntry(tab).scroll || !!keepScroll.current || !!pendingAnchor.current || placed.current !== entryKey);

  /** Opens the find bar, or focuses it again, with Replace shown for `replace`; a one-line selection becomes the query. */
  function openFind(replace = false) {
    if (!doc) return;
    const selected = getSelection()?.toString().trim() ?? "";
    const seed = selected && !selected.includes("\n") && selected.length <= 200 ? selected : undefined;
    setFind((f) => ({ ...f, open: true, query: seed ?? f.query, replaceOpen: replace || f.replaceOpen, focusKey: f.focusKey + 1 }));
  }

  const closeFind = useCallback(() => setFind((f) => ({ ...f, open: false })), []);

  // Remembers a table's column widths, from the reading view or the large view.
  const storeWidths = (file: string, index: number, headers: string[], widths: Widths) => {
    tableWidths.current = withWidths(tableWidths.current, file, index, headers, widths);
    save("tableWidths", tableWidths.current);
  };

  // Column widths set by hand apply, and tables and code blocks wider than the text column grow beside it.
  // This runs before the scroll position is restored, since it changes how tall the document is, and the
  // widening again when the reading area's width changes.
  useLayoutEffect(() => {
    const root = article.current;
    const area = scroller.current;
    const file = doc?.path;
    if (!root || !area || !file || editing || shownHtml === undefined) return;
    const tables = [...root.querySelectorAll("table")];
    tables.forEach((table, i) => {
      const widths = savedWidths(tableWidths.current, file, i, headersOf(table));
      if (widths) applyWidths(table, widths);
    });
    const stopResizing = addResizeHandles(root, (table, widths) => {
      storeWidths(file, tables.indexOf(table), headersOf(table), widths);
      widenBlocks(root, area, prefs.wideBlocks);
    });
    widenBlocks(root, area, prefs.wideBlocks);
    let widths = `${area.clientWidth}:${root.clientWidth}`;
    const observer = new ResizeObserver(() => {
      const next = `${area.clientWidth}:${root.clientWidth}`;
      if (next === widths) return;
      widths = next;
      widenBlocks(root, area, prefs.wideBlocks);
    });
    observer.observe(area);
    observer.observe(root);
    return () => {
      observer.disconnect();
      stopResizing();
    };
  }, [shownHtml, editing, dark, doc?.path, prefs.size, prefs.font, prefs.width, prefs.wideBlocks]);

  // Buttons that open tables, and with the reading settings' option diagrams and images, large. Added again once
  // the diagrams are drawn, since they come after the rest of the document.
  useLayoutEffect(() => {
    const root = article.current;
    if (!root || editing || shownHtml === undefined) return;
    return addOpenButtons(root, prefs.openLarge !== "click");
  }, [shownHtml, editing, rendered, prefs.openLarge]);

  // Task boxes take clicks and the keyboard while they can be ticked; otherwise they stay read-only.
  useLayoutEffect(() => {
    const root = article.current;
    ticking.current = false;
    if (!root || editing || !tickable || shownHtml === undefined) return;
    const undo = enableTaskBoxes(root, refocus.current);
    refocus.current = undefined;
    return undo;
  }, [shownHtml, editing, dark, doc?.path, tickable]);

  // Back in a tab, or switching tabs, returns to where that document was scrolled to.
  const entryKey = tab && doc ? `${tab.id}:${tab.index}:${doc.path}` : undefined;
  useLayoutEffect(() => {
    if (tab && entryKey) goToPlace(currentEntry(tab));
    placed.current = entryKey;
    tabStrip.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [entryKey]);

  const footnotes = useFootnotes({ article, scroller, tab, changeTabs: o.changeTabs, editing, entryKey, shownHtml, dark });

  // After switching between reading and editing, the reading view returns to the same place.
  useLayoutEffect(() => {
    if (!editing && !source && shownHtml) restoreAnchor();
  }, [editing, source, shownHtml]);

  // The editor replaces the reading view once it has loaded, at the same place.
  useLayoutEffect(() => {
    if (!editorReady || !editorShown) return;
    const root = editorShown.root;
    article.current = root;
    restoreAnchor();
    // The closed editor's DOM must not stay as the reading view's: the effects above would change it while the editor is being destroyed.
    return () => {
      if (article.current === root) article.current = null;
    };
  }, [editorReady, editorShown]);

  // A reloaded document stays where it was scrolled to, also after its diagrams are drawn again.
  useLayoutEffect(() => {
    if (keepScroll.current) goToPlace(keepScroll.current);
  }, [doc]);

  // After each render of the document (new file, reload, edits or theme switch): diagrams, outline, word count.
  useEffect(() => {
    const root = article.current;
    if (!doc || !root) return;
    if (editing) {
      // The editor's headings have no ids; the outline finds them by position while editing.
      const found = [...root.querySelectorAll<HTMLElement>("h1, h2, h3, h4")];
      if (editorReady) setHeadings(found.map((h, i) => ({ id: `editor-heading-${i}`, text: h.textContent ?? "", level: Number(h.tagName[1]) })));
      return;
    }
    const stopWatchingImages = watchBrokenImages(root);
    renderMermaid(root, dark).finally(() => {
      if (keepScroll.current) goToPlace(keepScroll.current);
      keepScroll.current = undefined;
      setRendered((n) => n + 1);
    });
    const found = [...root.querySelectorAll<HTMLElement>("h1[id], h2[id], h3[id], h4[id]")];
    setHeadings(found.map((h) => ({ id: h.id, text: h.textContent ?? "", level: Number(h.tagName[1]) })));
    setActiveId(found[0]?.id);
    const properties = root.querySelector(".doc-properties, .doc-properties-yaml")?.textContent ?? "";
    setWords((root.textContent ?? "").slice(properties.length).split(/\s+/).filter(Boolean).length);
    return stopWatchingImages;
  }, [doc, shownHtml, dark, editing, editorReady]);

  // The outline highlights the last heading that has scrolled past the top of the reading area.
  const onScroll = useCallback(() => {
    o.saveScrollSoon();
    const main = scroller.current;
    if (!main || !headings.length) return;
    const top = main.getBoundingClientRect().top + 96;
    let current = headings[0].id;
    for (const h of headings) {
      const el = document.getElementById(h.id);
      if (el && el.getBoundingClientRect().top <= top) current = h.id;
      else break;
    }
    setActiveId(current);
  }, [headings]);

  // The large view closes when another document is shown.
  useEffect(() => setLarge(undefined), [path, tab?.id]);

  // Links never navigate the webview: fragments scroll, URLs go to the browser, .md links open here. An open button
  // opens its table, diagram or image large; so does a click on a diagram or an image that isn't a link, when the
  // reading settings say so. `shown` is the footnote's number whose preview the click was in.
  function onDocClick(e: React.MouseEvent, shown?: HTMLElement) {
    const box = (e.target as Element).closest?.<HTMLInputElement>("input[data-task-offset]");
    if (box && ticking.current) e.preventDefault();
    else if (box) void tick(box);
    if (box) return;
    const copy = (e.target as HTMLElement).closest<HTMLButtonElement>(".code-copy");
    if (copy) {
      const code = copy.closest(".code-block")?.querySelector("pre")?.textContent ?? "";
      navigator.clipboard.writeText(code).then(
        () => (copy.textContent = "Copied"),
        () => (copy.textContent = "Copy failed"),
      );
      setTimeout(() => (copy.textContent = "Copy"), 1500);
      return;
    }
    const opened = article.current && largeContent(e.target as Element, article.current, {
        editing,
        selecting: window.getSelection()?.isCollapsed === false,
        click: prefs.openLarge !== "button",
      });
    if (opened) {
      e.preventDefault();
      setLarge(opened);
      return;
    }
    const link = (e.target as Element).closest<HTMLElement>("a");
    if (link && footnotes.follow(link, shown)) return e.preventDefault();
    const href = linkTarget(e.target as Element);
    if (href === undefined || !doc) return;
    e.preventDefault();
    if (href) followLink(href);
  }

  /** A task box was ticked or unticked by the click; the file follows, or the box goes back when nothing was written. */
  async function tick(box: HTMLInputElement) {
    if (!doc || box.disabled) return;
    const offset = Number(box.dataset.taskOffset);
    if (document.activeElement === box) refocus.current = offset;
    ticking.current = true;
    const failed = await o.tickTask(doc.path, offset);
    if (!failed) return;
    ticking.current = false;
    if (box.isConnected) box.checked = !box.checked;
  }

  /** Fragments scroll, URLs go to the browser, .md links open here. */
  function followLink(href: string) {
    if (!doc) return;
    if (href.startsWith("#")) {
      fragmentTarget(href)?.scrollIntoView();
    } else if (/^(https?|mailto):/i.test(href)) {
      openUrl(href);
    } else {
      const file = safeDecode(href.split("#")[0]);
      if (MD.test(file)) o.openPath(joinPath(dirname(doc.path), file), tab?.id);
    }
  }

  const headingDashes = useMemo(() => outlineDashes(headings, activeId), [headings, activeId]);

  /** Scrolls to the heading with this index in the outline: in the reading view, the editor or the source. */
  const goToHeading = (i: number) => {
    if (source) return void sourceEditor.current?.reveal(sourceHeadingStarts.current[i]);
    // The editor's headings have no ids; they are in the same order.
    const target = editing ? article.current?.querySelectorAll("h1, h2, h3, h4")[i] : document.getElementById(headings[i].id);
    target?.scrollIntoView();
  };

  return {
    headings,
    activeId,
    words,
    rendered,
    large,
    setLarge,
    find,
    setFind,
    pendingAnchor,
    returnsToPlace,
    currentAnchor,
    restoreAnchor,
    showSourceHeadings,
    storeWidths,
    onScroll,
    onDocClick,
    followLink,
    returningToNumber: footnotes.returning,
    entryKey,
    goToHeading,
    openFind,
    closeFind,
    headingDashes,
  };
}
