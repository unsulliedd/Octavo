// Keeps the reading position when the same document is shown in another view (reading ↔ editing),
// whose blocks have slightly different heights. The anchor is the last heading at or above the top
// of the view and how far below it the view is.

import { formulasPending, layOutAll, layOutBetween } from "./formulaLayout";

type HeadingAnchor = { heading: number; offset: number };
export type Anchor = HeadingAnchor | { fraction: number };

/**
 * Where a document is scrolled to: the scroll position and, for a document with formulas, the anchor with its heading's
 * text. The anchor is good for the document as long as it has that heading in that place.
 */
export type Place = { scroll: number; anchor?: HeadingAnchor & { text: string } };

/** Whether a stored value is the anchor of a place. */
export function isAnchor(raw: unknown): raw is NonNullable<Place["anchor"]> {
  const a = raw as Partial<NonNullable<Place["anchor"]>> | null | undefined;
  return typeof a?.heading === "number" && typeof a.offset === "number" && typeof a.text === "string";
}

/**
 * `headingTops` are the headings' positions in scroll coordinates (top of the content = 0), in order;
 * `scrollTop` and `scrollHeight` describe the view.
 */
export function anchorAt(headingTops: number[], scrollTop: number, scrollHeight: number): Anchor {
  let heading = -1;
  for (let i = 0; i < headingTops.length && headingTops[i] <= scrollTop + 1; i++) heading = i;
  if (heading < 0) return { fraction: scrollHeight > 0 ? scrollTop / scrollHeight : 0 };
  return { heading, offset: scrollTop - headingTops[heading] };
}

/** The scroll position in the other view for `anchor`, given that view's headings and height. */
export function scrollTopFor(anchor: Anchor, headingTops: number[], scrollHeight: number): number {
  if ("fraction" in anchor) return Math.round(anchor.fraction * scrollHeight);
  const top = headingTops[Math.min(anchor.heading, headingTops.length - 1)];
  return top === undefined ? 0 : Math.max(0, Math.round(top + anchor.offset));
}

const HEADINGS = "h1, h2, h3, h4, h5, h6";

/** The headings of the document element `root` and their positions in `scroller`'s scroll coordinates, in order. */
export function headingsIn(root: Element, scroller: Element) {
  const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
  const headings = [...root.querySelectorAll(HEADINGS)];
  return { headings, tops: headings.map((h) => h.getBoundingClientRect().top - base) };
}

/** Where the document in `scroller` is scrolled to. */
export function placeIn(scroller: Element): Place {
  const scroll = scroller.scrollTop;
  const root = scroller.querySelector(".doc");
  if (!scroll || !root?.querySelector(".katex")) return { scroll };
  const { headings, tops } = headingsIn(root, scroller);
  const anchor = anchorAt(tops, scroll, scroller.scrollHeight);
  return "heading" in anchor ? { scroll, anchor: { ...anchor, text: headings[anchor.heading].textContent ?? "" } } : { scroll };
}

/**
 * The place that shows `el`, inside `root`, `y` px below the top of the view. It is given from a heading, and what is
 * between that heading and `el` is laid out, so it holds while the document's formulas are still being laid out.
 */
export function placeShowing(scroller: Element, root: Element, el: Element, y: number): Place {
  const top = () => el.getBoundingClientRect().top - y;
  const above = headingsIn(root, scroller).headings.filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  const pending = formulasPending(root);
  let anchor: Place["anchor"];
  for (let heading = above.length - 1; heading >= 0 && !anchor; heading--) {
    if (pending) layOutBetween(root, above[heading], el);
    const offset = top() - above[heading].getBoundingClientRect().top;
    // Only a heading over the view's top is an anchor.
    if (offset >= 0) anchor = { heading, offset, text: above[heading].textContent ?? "" };
  }
  if (!anchor && pending) layOutAll(root);
  const scroll = Math.max(0, Math.round(top() - scroller.getBoundingClientRect().top + scroller.scrollTop));
  return { scroll, ...(scroll && anchor && { anchor }) };
}
