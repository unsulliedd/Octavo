// @vitest-environment jsdom
import { expect, test } from "vitest";
import { createEditor } from "@/editor/session";
import { noteFromHtml } from "@/reading/footnotes";
import { render } from "@/reading/render";

const open = (markdown: string) => createEditor(document.createElement("div"), markdown, { imageUrl: String, onChange: () => {} });

/** The text of note `label` as the preview in Edit shows it. */
async function preview(markdown: string, label: string) {
  const s = await open(markdown);
  const before = s.markdown();
  const note = s.note(label);
  expect(s.markdown()).toBe(before);
  expect(s.edited()).toBe(false);
  await s.destroy();
  if (!note) return undefined;
  const nodes = noteFromHtml(await render(note.markdown, "C:\\docs", String), note.index);
  return nodes!.map((n) => n.textContent).join("").trim();
}

const DOC = "A[^b] and[^a] and[^missing].\n\n[^a]: Note a, see[^c].\n\n[^b]: Note **b**.\n\n[^c]: Note c.\n\n[^unused]: Not used[^only].\n\n[^only]: Only there.\n";

test("a note is found by its label, whatever its place, and in any case", async () => {
  expect(await preview(DOC, "a")).toBe("Note a, see3.");
  expect(await preview(DOC, "b")).toBe("Note b.");
  expect(await preview(DOC, "B")).toBe("Note b.");
  expect(await preview(DOC, "c")).toBe("Note c.");
});

test("a number in a note that nothing refers to has its note too", async () => {
  expect(await preview(DOC, "only")).toBe("Only there.");
});

test("a number without a note has none", async () => {
  expect(await preview(DOC, "missing")).toBeUndefined();
});

test("a note in a document with prices and formulas shows them as they are", async () => {
  expect(await preview("A[^a].\n\n[^a]: It costs $5 or $6.\n", "a")).toBe("It costs $5 or $6.");
});
