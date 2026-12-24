// When the preview of a footnote opens and closes, and where it goes.

import { GAP, MARGIN, placeTip, type Box } from "@/ui/tooltip";

/** How long the pointer rests on a number before its note shows, and how long it stays away before the note goes. */
export const OPEN_DELAY = 300;
export const CLOSE_DELAY = 300;

/** The preview's largest size; a longer note scrolls. */
const WIDTH = 380;
const HEIGHT = 280;

/** Where the pointer or the focus is: on a number, in the preview, or on neither. */
type Where<T> = T | "preview" | undefined;

type Options<T> = {
  /** Shows the note of a number; an earlier one it replaces isn't closed first. */
  open: (number: T) => void;
  close: () => void;
  /** Whether the preview stays even with the pointer and the focus away from it. */
  held: () => boolean;
};

/**
 * Follows the pointer and the focus over the numbers and the preview. A number the pointer rests on opens after a short
 * while, one that gets the focus at once; the preview closes when both have been away from it for a short while.
 */
export function previewTimer<T>({ open, close, held }: Options<T>) {
  let shown: T | undefined;
  let waiting: T | undefined;
  // The one timer runs for the number in `waiting` to open or, with `closing`, for the preview to close.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closing = false;
  const at: { pointer: Where<T>; focus: Where<T> } = { pointer: undefined, focus: undefined };

  const stop = () => {
    clearTimeout(timer);
    waiting = undefined;
    closing = false;
  };
  const show = (number: T) => {
    stop();
    if (shown === number) return;
    shown = number;
    open(number);
  };
  const hide = () => {
    stop();
    at.pointer = at.focus = undefined;
    if (shown === undefined) return;
    shown = undefined;
    close();
  };
  const isOn = (where: Where<T>) => where !== undefined && (where === "preview" || where === shown);
  /** Closes the preview in a while, unless the pointer or the focus is on it or comes back. */
  const settle = () => {
    const away = shown !== undefined && !isOn(at.pointer) && !isOn(at.focus);
    if (away && closing) return;
    stop();
    if (!away) return;
    closing = true;
    timer = setTimeout(() => {
      closing = false;
      if (!held()) hide();
    }, CLOSE_DELAY);
  };
  return {
    pointer(where: Where<T>) {
      at.pointer = where;
      if (where === undefined || isOn(where)) return settle();
      if (where === waiting) return;
      stop();
      waiting = where as T;
      timer = setTimeout(() => show(where as T), OPEN_DELAY);
    },
    focus(where: Where<T>) {
      at.focus = where;
      if (where !== undefined && where !== "preview") show(where);
      // A number the pointer rests on still opens.
      else if (waiting === undefined) settle();
    },
    hide,
    /** The number whose note shows, or is about to once it is ready. */
    shown: () => shown,
  };
}

/**
 * Where the preview of the number at `number` goes inside the reading area `view`, in the window: at the side with room,
 * clear of `avoid` where it can be. `measure` sets its largest size and returns the size it takes.
 */
export function placeNote(number: Box, view: Box, avoid: Box[], measure: (width: number, height: number) => { width: number; height: number }) {
  const inView = (b: Box): Box => ({ left: b.left - view.left, right: b.right - view.left, top: b.top - view.top, bottom: b.bottom - view.top });
  const [anchor, width, height] = [inView(number), view.right - view.left, view.bottom - view.top];
  const room = Math.max(anchor.top, height - anchor.bottom) - GAP - MARGIN;
  const size = measure(Math.min(WIDTH, width - 2 * MARGIN), Math.max(0, Math.min(HEIGHT, room)));
  const { left, top, side } = placeTip(anchor, size, { width, height }, avoid.map(inView));
  return { left: left + view.left, top: top + view.top, side };
}
