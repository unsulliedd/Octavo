import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { watchBrokenImages } from "@/files/images";
import { tabStops } from "@/ui/modalFocus";
import { keyboardFocus } from "@/ui/tooltip";
import { fragmentTarget, noteCopy, noteFromHtml, noteMessage, NUMBER } from "./footnotes";
import { placeNote, previewTimer } from "./previewTimer";
import { selectionIn } from "./readingMenu";
import { renderMermaid } from "./renderDoc";

/** A footnote's number in the editor. */
const EDITOR_NUMBER = 'sup[data-type="footnote_reference"]';
export const PREVIEW_ID = "note-preview";
/** The number may move this far, in px, before the preview closes: the browser adjusts the scroll position by less. */
const MOVED = 2;

/** The note of a footnote as rendered HTML, and its place in the list of footnotes there. */
export type NoteHtml = { html: string; index: number };

type Options = {
  article: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
  editing: boolean;
  dark: boolean;
  /** Changes when another document, view or place shows. */
  shownKey: string;
  /** True while a number gets the focus back from its note. */
  returning: RefObject<boolean>;
  /** Renders the note of the editor's number `label` as the document has it now; undefined when there is none. */
  renderNote: (label: string) => Promise<NoteHtml | undefined>;
};

export type ShownNote = { number: HTMLElement; name: string; content: Node[] };

/** The preview of a footnote's note, beside the number the pointer or the focus is on. */
export function useNotePreview(o: Options) {
  const [note, setNote] = useState<ShownNote>();
  const box = useRef<HTMLDivElement>(null);
  // Counts what was opened, so that a slow answer for an earlier one is dropped.
  const opened = useRef(0);
  const latest = useRef(o);
  latest.current = o;

  /** Shows the note of `number`, unless the preview has closed or gone to another number by the time it is ready. */
  async function open(number: HTMLElement) {
    const run = ++opened.current;
    if (!latest.current.editing) {
      const li = fragmentTarget(number.getAttribute("href") ?? "");
      return li ? setNote({ number, name: number.textContent ?? "", content: noteCopy(li) }) : timer.hide();
    }
    const label = number.dataset.label ?? "";
    let content: Node[] | undefined;
    try {
      const rendered = await latest.current.renderNote(label);
      content = rendered ? noteFromHtml(rendered.html, rendered.index) : [noteMessage("This footnote has no note.")];
    } catch (e) {
      console.error(e);
    }
    if (timer.shown() !== number || run !== opened.current) return;
    if (content && number.isConnected) setNote({ number, name: label, content });
    else timer.hide();
  }

  const [timer] = useState(() =>
    previewTimer<HTMLElement>({
      open: (number) => void open(number),
      close: () => setNote(undefined),
      // Text selected in the preview stays, so that it can be copied.
      held: () => !!selectionIn(box.current),
    }),
  );

  useEffect(() => {
    /** Whether `target` is a number of the shown document, or in the preview. */
    const where = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return undefined;
      if (box.current?.contains(target)) return "preview";
      const number = target.closest<HTMLElement>(latest.current.editing ? EDITOR_NUMBER : NUMBER);
      return number && latest.current.article.current?.contains(number) ? number : undefined;
    };
    const over = (e: MouseEvent) => {
      const on = where(e.target);
      // Dragging, such as selecting text, opens nothing.
      timer.pointer(e.buttons && on !== timer.shown() && on !== "preview" ? undefined : on);
    };
    const focusIn = (e: FocusEvent) => {
      const on = where(e.target);
      if (on === undefined || on === "preview") timer.focus(on);
      else if (!latest.current.returning.current && keyboardFocus(on)) timer.focus(on);
    };
    const focusOut = (e: FocusEvent) => !e.relatedTarget && !latest.current.editing && timer.focus(undefined);
    const down = (e: Event) => {
      const on = where(e.target);
      if (on === undefined || (on !== "preview" && on !== timer.shown())) timer.hide();
    };
    const key = (e: KeyboardEvent) => {
      const number = timer.shown();
      if (!number) return latest.current.editing ? timer.hide() : undefined;
      const inside = !!box.current?.contains(e.target as Node);
      const focusNumber = () => (latest.current.editing ? number.closest<HTMLElement>(".ProseMirror") : number)?.focus({ preventScroll: true });
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (inside) focusNumber();
        timer.hide();
      } else if (e.key === "Tab" && box.current && !latest.current.editing) {
        // The preview's links come right after the number; Tab from the last one goes on from the number.
        const stops = [...(box.current.tabIndex >= 0 ? [box.current] : []), ...tabStops(box.current)];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? at - 1 : at + 1;
        if (!inside && (document.activeElement !== number || e.shiftKey)) return;
        if (stops[next]) stops[next].focus();
        else if (inside) focusNumber();
        if (stops[next] || e.shiftKey) e.preventDefault();
      } else if (latest.current.editing && !inside && !["Control", "Shift", "Alt", "Meta"].includes(e.key)) timer.hide();
    };
    const listeners: [string, (e: never) => unknown][] = [
      ["mouseover", over],
      ["focusin", focusIn],
      ["focusout", focusOut],
      ["pointerdown", down],
      ["keydown", key],
    ];
    const left = () => timer.pointer(undefined);
    for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener, true);
    document.documentElement.addEventListener("mouseleave", left);
    window.addEventListener("resize", timer.hide);
    return () => {
      timer.hide();
      for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener, true);
      document.documentElement.removeEventListener("mouseleave", left);
      window.removeEventListener("resize", timer.hide);
    };
  }, []);

  // Another document, view or place closes it.
  useLayoutEffect(() => timer.hide, [o.shownKey, o.dark]);

  // The content goes in, then the preview goes beside the number, again when a diagram or an image changes its size.
  // It closes when the number moves away from it.
  useLayoutEffect(() => {
    const el = box.current;
    const reader = latest.current.scroller.current;
    if (!note || !el || !reader) return;
    el.replaceChildren(...note.content);
    el.scrollTop = 0;
    const { number } = note;
    const at = number.getBoundingClientRect();
    const place = () => {
      const view = reader.getBoundingClientRect();
      const avoid = [...document.querySelectorAll(".editor-pane > :not(.doc), .table-bar, .find")].map((b) => b.getBoundingClientRect());
      // A number stands above its line; the preview keeps clear of the line too.
      const line = { left: at.left, right: at.right, top: at.top, bottom: at.bottom + at.height * 0.3 };
      const { left, top, side } = placeNote(line, view, avoid, (width, height) => {
        Object.assign(el.style, { maxWidth: `${width}px`, maxHeight: `${height}px` });
        return { width: el.offsetWidth, height: el.offsetHeight };
      });
      Object.assign(el.style, { left: `${left}px`, top: `${top}px` });
      el.dataset.side = side;
      // A note that scrolls can be scrolled with the keyboard.
      if (el.scrollHeight > el.clientHeight) el.tabIndex = 0;
      else el.removeAttribute("tabindex");
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(el);
    const scrolled = () => {
      const now = number.getBoundingClientRect();
      if (Math.abs(now.top - at.top) > MOVED || Math.abs(now.left - at.left) > MOVED) timer.hide();
    };
    document.addEventListener("scroll", scrolled, true);
    const stopWatchingImages = watchBrokenImages(el);
    void renderMermaid(el, latest.current.dark);
    // The editor's own elements stay as they are.
    const describes = !latest.current.editing;
    const description = number.getAttribute("aria-describedby");
    if (describes) {
      number.setAttribute("data-note-open", "");
      number.setAttribute("aria-describedby", PREVIEW_ID);
    }
    return () => {
      resized.disconnect();
      document.removeEventListener("scroll", scrolled, true);
      stopWatchingImages();
      if (!describes) return;
      number.removeAttribute("data-note-open");
      if (description === null) number.removeAttribute("aria-describedby");
      else number.setAttribute("aria-describedby", description);
    };
  }, [note]);

  return {
    note,
    box,
    /** Shows the note of the number selected in the editor, or none. */
    select: (number: HTMLElement | undefined) => timer.focus(number),
  };
}
