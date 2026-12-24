import { useLayoutEffect, useRef, type RefObject } from "react";
import { currentEntry, jumpTo, returnTo, type Tab, type Tabs } from "@/tabs/tabs";
import { BACK_LINK, fragmentTarget, NUMBER, numberId } from "./footnotes";
import { placeShowing } from "./scrollAnchor";

/** How far below the top of the view a note goes. */
const NOTE_TOP = 16;
/** How long the mark on a note takes: it stays 2 seconds, then fades (footnotes.css). */
const MARK_TIME = 2500;

type Options = {
  article: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
  tab: Tab | undefined;
  changeTabs: (fn: (s: Tabs) => Tabs) => void;
  editing: boolean;
  /** Changes with the entry of the tab's history that is shown, once the view has gone to its place. */
  entryKey: string | undefined;
  /** Change with each rendering of the document. */
  shownHtml: string | undefined;
  dark: boolean;
};

/** Moves the focus to `el`, which the jump has already brought into view, for as long as it stays there. */
function focusNote(el: HTMLElement) {
  el.tabIndex = -1;
  el.addEventListener("blur", () => el.removeAttribute("tabindex"), { once: true });
  el.focus({ preventScroll: true });
}

/**
 * Goes from a footnote's number to its note and back. Both are steps in the tab's history; the link back to the number
 * the user came from undoes the step instead.
 */
export function useFootnotes(o: Options) {
  // What is left to do once the view has gone to the new step's place.
  const arrive = useRef<() => void>(undefined);
  // Takes the mark off the note that has it.
  const unmark = useRef<() => void>(undefined);
  // True while a number gets the focus back, so that its preview doesn't open.
  const returning = useRef(false);

  useLayoutEffect(() => {
    unmark.current?.();
    arrive.current?.();
    arrive.current = undefined;
  }, [o.entryKey]);

  // Among several links back, the one to the number the user came from stands out.
  const from = o.tab && currentEntry(o.tab).jump?.from;
  useLayoutEffect(() => {
    if (!from) return;
    const links = [...(o.article.current?.querySelectorAll(BACK_LINK) ?? [])];
    const link = links.find((a) => fragmentTarget(a.getAttribute("href") ?? "")?.id === from);
    if (!link || link.closest("li")!.querySelectorAll(BACK_LINK).length < 2) return;
    link.setAttribute("data-came-from", "");
    link.setAttribute("aria-description", "Where you came from");
    return () => {
      link.removeAttribute("data-came-from");
      link.removeAttribute("aria-description");
    };
  }, [from, o.entryKey, o.shownHtml, o.dark, o.editing]);

  /** Marks the note for a moment. */
  function mark(note: HTMLElement) {
    note.setAttribute("data-note-mark", "");
    const timer = setTimeout(() => unmark.current?.(), MARK_TIME);
    unmark.current = () => {
      clearTimeout(timer);
      note.removeAttribute("data-note-mark");
    };
  }

  function focusNumber(number: HTMLElement) {
    // A table that scrolls sideways may have the number out of its view.
    number.scrollIntoView({ block: "nearest", inline: "nearest" });
    returning.current = true;
    number.focus({ preventScroll: true });
    returning.current = false;
  }

  /**
   * Follows a footnote's number or a link back to one, if that is what was clicked. `shown` is the number whose preview
   * the click was in.
   */
  function follow(link: HTMLElement, shown?: HTMLElement) {
    const [root, scroller, tab] = [o.article.current, o.scroller.current, o.tab];
    if (!link.matches(`${NUMBER}, ${BACK_LINK}`)) return false;
    // In the editor the link belongs to a preview, and the document has no such place to go to.
    if (o.editing) return true;
    const target = fragmentTarget(link.getAttribute("href") ?? "");
    if (!root || !scroller || !tab || !target || !root.contains(target)) return false;
    const seen = root.contains(link) ? link : (shown ?? target);
    const y = Math.max(0, Math.min(seen.getBoundingClientRect().top - scroller.getBoundingClientRect().top, scroller.clientHeight));
    const now = currentEntry(tab);
    if (link.matches(NUMBER)) {
      const jump = { from: numberId(link), seen: seen.id, y };
      arrive.current = () => {
        mark(target);
        focusNote(target);
      };
      const [here, to] = [placeShowing(scroller, root, seen, y), placeShowing(scroller, root, target, NOTE_TOP)];
      o.changeTabs((s) => jumpTo(s, tab.id, here, to, jump));
    } else if (now.jump?.from === target.id && tab.entries[tab.index - 1]?.path === now.path) {
      const number = document.getElementById(now.jump.seen) ?? target;
      const place = placeShowing(scroller, root, number, now.jump.y);
      arrive.current = () => focusNumber(number);
      o.changeTabs((s) => returnTo(s, tab.id, place));
    } else {
      const [here, to] = [placeShowing(scroller, root, seen, y), placeShowing(scroller, root, target, Math.round(scroller.clientHeight / 3))];
      arrive.current = () => focusNumber(target);
      o.changeTabs((s) => jumpTo(s, tab.id, here, to));
    }
    return true;
  }

  return { follow, returning };
}
