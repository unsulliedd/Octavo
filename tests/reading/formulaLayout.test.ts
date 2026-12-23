// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { hasFormulas, layOutFormulas } from "@/reading/formulaLayout";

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
