// @vitest-environment jsdom
import { expect, test } from "vitest";
import { anchorAt, isAnchor, placeIn, placeShowing, scrollTopFor } from "@/reading/scrollAnchor";

test("the anchor is the last heading at or above the top, and the distance below it", () => {
  expect(anchorAt([0, 500, 1200], 800, 3000)).toEqual({ heading: 1, offset: 300 });
  expect(anchorAt([0, 500, 1200], 500, 3000)).toEqual({ heading: 1, offset: 0 });
  expect(anchorAt([0, 500, 1200], 2000, 3000)).toEqual({ heading: 2, offset: 800 });
});

test("above the first heading, or without headings, the position is a fraction of the height", () => {
  expect(anchorAt([300, 900], 150, 3000)).toEqual({ fraction: 0.05 });
  expect(anchorAt([], 1500, 3000)).toEqual({ fraction: 0.5 });
  expect(anchorAt([], 0, 0)).toEqual({ fraction: 0 });
});

test("the other view scrolls to the same heading, offset alike", () => {
  expect(scrollTopFor({ heading: 1, offset: 300 }, [0, 540, 1300], 3200)).toBe(840);
  expect(scrollTopFor({ fraction: 0.5 }, [], 4000)).toBe(2000);
  // The other view has fewer headings (one was deleted while editing): use the last one there is.
  expect(scrollTopFor({ heading: 3, offset: 10 }, [0, 400], 1000)).toBe(410);
  expect(scrollTopFor({ heading: 0, offset: 10 }, [], 1000)).toBe(0);
});

test("a place holds the heading it is under, only in a document with formulas", () => {
  const scroller = document.createElement("main");
  scroller.innerHTML = '<article class="doc"><h2>One</h2><p>a</p><h2>Two</h2><p><span class="katex">x</span></p></article>';
  scroller.scrollTop = 700;
  [...scroller.querySelectorAll("h2")].forEach((h, i) => (h.getBoundingClientRect = () => new DOMRect(0, i * 500 - 700, 0, 0)));
  expect(placeIn(scroller)).toEqual({ scroll: 700, anchor: { heading: 1, offset: 200, text: "Two" } });
  scroller.querySelector(".katex")!.remove();
  expect(placeIn(scroller)).toEqual({ scroll: 700 });
});

test("a stored anchor needs all its parts", () => {
  expect(isAnchor({ heading: 1, offset: 20, text: "Two" })).toBe(true);
  for (const junk of [undefined, null, "x", {}, { heading: 1, offset: 20 }, { heading: "1", offset: 20, text: "" }]) expect(isAnchor(junk)).toBe(false);
});

/** A document scrolled to 1000 whose blocks out of view are guessed 10px tall and are 40px once laid out. */
function pendingDocument() {
  const scroller = document.createElement("main");
  scroller.innerHTML = `<article class="doc" data-formulas-later>${"<h2>H</h2><p>a</p><p>b</p><p>c</p>".repeat(20)}</article>`;
  scroller.scrollTop = 1000;
  const root = scroller.firstElementChild!;
  const blocks = [...root.children] as HTMLElement[];
  const height = (el: HTMLElement) => (el.tagName === "H2" || el.style.getPropertyValue("content-visibility") || !root.hasAttribute("data-formulas-later") ? 40 : 10);
  blocks.forEach((el, i) => {
    el.getBoundingClientRect = () => new DOMRect(0, blocks.slice(0, i).reduce((sum, b) => sum + height(b), -scroller.scrollTop), 100, height(el));
  });
  return { scroller, root, blocks };
}

test("the place that shows an element is exact while formulas are still being laid out", () => {
  const { scroller, root, blocks } = pendingDocument();
  // The last block under heading 10, 30px below the top: the heading is 120px above it, so 90px over the top.
  expect(placeShowing(scroller, root, blocks[43], 30)).toMatchObject({ anchor: { heading: 10, offset: 90, text: "H" } });
  // Further down the view, the anchor is the heading before.
  expect(placeShowing(scroller, root, blocks[43], 200)).toMatchObject({ anchor: { heading: 9, offset: 80 } });
  expect(root.hasAttribute("data-formulas-later")).toBe(true);
});

test("with no heading over the top of the view, everything is laid out and the position itself is right", () => {
  const { scroller, root, blocks } = pendingDocument();
  expect(placeShowing(scroller, root, blocks[3], 500)).toEqual({ scroll: 0 });
  expect(root.hasAttribute("data-formulas-later")).toBe(false);
});
