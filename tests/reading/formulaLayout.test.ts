// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { formulasPending, hasFormulas, layOutAll, layOutBelow, layOutBetween, layOutFormulas } from "@/reading/formulaLayout";

afterEach(() => document.body.replaceChildren());

function article(blocks: number) {
  const root = document.createElement("article");
  root.setAttribute("data-formulas-later", "true");
  root.innerHTML = '<h2>Title</h2><p>Text</p><span class="katex-display"></span><ul><li><p>Item</p></li></ul>'.repeat(blocks);
  document.body.append(root);
  return root;
}

test("only a document with formulas has them", () => {
  expect(hasFormulas('<p>a <span class="katex">x</span></p>')).toBe(true);
  expect(hasFormulas("<p>The katex package</p>")).toBe(false);
});

test("the blocks are laid out in steps from the top, then the mark and the steps' styles are gone", async () => {
  const root = article(100);
  const html = root.innerHTML;
  const laidOut = () => [...root.querySelectorAll<HTMLElement>(":scope > p, :scope > .katex-display")].map((b) => b.style.getPropertyValue("content-visibility") === "visible");
  const done = layOutFormulas(root);
  expect(laidOut().some(Boolean)).toBe(false);
  await new Promise((r) => setTimeout(r, 0));
  while (!laidOut().some(Boolean)) await new Promise((r) => setTimeout(r, 1));
  const first = laidOut();
  expect(first[0]).toBe(true);
  expect(first[first.length - 1]).toBe(false);
  expect(root.hasAttribute("data-formulas-later")).toBe(true);
  await done;
  expect(root.hasAttribute("data-formulas-later")).toBe(false);
  expect(root.innerHTML).toBe(html);
});

test("a document that is closed meanwhile stops", async () => {
  const root = article(1000);
  const done = layOutFormulas(root);
  root.remove();
  const start = performance.now();
  await done;
  expect(performance.now() - start).toBeLessThan(1000);
});

test("below a heading only what a place needs is laid out", () => {
  const root = article(100);
  // Every block is 10px tall.
  [...root.children].forEach((el, i) => (el.getBoundingClientRect = () => new DOMRect(0, i * 10, 100, 10)));
  const at = 50 * 4;
  layOutBelow(root, root.children[at], 200);
  const styled = [...root.children].flatMap((el, i) => (el.hasAttribute("style") ? [i] : []));
  expect(styled[0]).toBe(at + 1);
  expect(styled[styled.length - 1] * 10).toBeGreaterThanOrEqual(at * 10 + 200);
  expect(styled[styled.length - 1]).toBeLessThan(at + 40);
  expect(formulasPending(root)).toBe(true);
});

test("a heading inside a quote counts from the quote on", () => {
  const root = article(1);
  root.insertAdjacentHTML("afterbegin", "<blockquote><h2>Quoted</h2></blockquote>");
  layOutBelow(root, root.querySelector("blockquote h2")!, 100);
  expect([...root.querySelectorAll("[style]")].map((el) => el.className || el.tagName)).toEqual(["P", "katex-display"]);
});

test("laying out everything at once ends the steps", async () => {
  const root = article(1000);
  const html = root.innerHTML;
  const done = layOutFormulas(root);
  layOutAll(root);
  await done;
  expect(formulasPending(root)).toBe(false);
  expect(root.innerHTML).toBe(html);
});

test("between a heading and an element everything is laid out, and nothing else", () => {
  const root = article(10);
  layOutBetween(root, root.children[8], root.children[19].querySelector("li")!);
  const styled = [...root.children].flatMap((el, i) => (el.hasAttribute("style") ? [i] : []));
  expect(styled).toEqual([9, 10, 13, 14, 17, 18]);
});
