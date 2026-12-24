// Keeps the reading position when the same document is shown in another view (reading ↔ editing),
// whose blocks have slightly different heights. The anchor is the last heading at or above the top
// of the view and how far below it the view is.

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
