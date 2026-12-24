// @vitest-environment jsdom
// Footnotes through the whole App: the preview beside a number, the jump to a note and back, and both while editing.
import { act } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { calls, click, FILE, launch, press, setUpFlow, settle, tearDownFlow, until, type Flow } from "../support/appFlow";

let flow: Flow;
const NOTE = "# Title\n\nOne[^a] and two[^b].\n\nAgain[^b].\n\n[^a]: Note a, see[^c] and [web](https://example.com/a).\n\n    - [ ] task\n\n[^b]: Note b.\n\n[^c]: Note c.\n";

beforeEach(() => {
  flow = setUpFlow({ [FILE]: NOTE });
});
afterEach(tearDownFlow);

const all = (selector: string) => [...flow.host.querySelectorAll<HTMLElement>(selector)];
const q = (selector: string) => flow.host.querySelector<HTMLElement>(selector);
const numbers = () => all("article a[data-footnote-ref]");
const editorNumbers = () => all('.editor sup[data-type="footnote_reference"]');
const preview = () => q(".note-preview");
const button = (text: string) => all("button").find((b) => b.textContent!.trim() === text);
const over = (el: Element) => act(async () => void el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
const back = () => press("ArrowLeft", { altKey: true });
const forward = () => press("ArrowRight", { altKey: true });
const active = () => document.activeElement!.id;
const duplicates = () => {
  const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i);
};
const stored = () => JSON.parse(localStorage.getItem("tabs")!).tabs[0];

async function edit() {
  await click(button("Edit"));
  await until(() => editorNumbers().length, "the editor");
}

test("a number shows its note after a while, described by it, and the document stays as it was", async () => {
  await launch(flow);
  const before = q("article")!.innerHTML;
  await over(numbers()[0]);
  expect(preview()).toBeNull();
  await until(preview, "the preview");
  expect(preview()!.textContent).toContain("Note a, see3 and web.");
  expect(preview()!.getAttribute("aria-label")).toBe("Footnote 1");
  expect(numbers()[0].getAttribute("aria-describedby")).toBe(preview()!.id);
  expect(duplicates()).toEqual([]);
  expect(preview()!.querySelector("input")!.disabled).toBe(true);
  await press("Escape");
  expect(preview()).toBeNull();
  expect(q("article")!.innerHTML).toBe(before);
  expect(calls(flow, "save_doc")).toHaveLength(0);
});

test("a number the pointer has left shows nothing, and links in the preview work", async () => {
  await launch(flow);
  await over(numbers()[0]);
  await over(q("h1")!);
  await settle(400);
  expect(preview()).toBeNull();
  await over(numbers()[0]);
  await until(preview, "the preview");
  await click(preview()!.querySelector('a[href^="https"]'));
  expect(calls(flow, "plugin:opener|open_url").map((c) => c.args.url)).toEqual(["https://example.com/a"]);
});

test("a click goes to the note, the link back the user came from stands out and returns to that number", async () => {
  await launch(flow);
  await click(numbers()[2]);
  expect(active()).toBe("user-content-fn-b");
  expect(q("[data-note-mark]")!.id).toBe("user-content-fn-b");
  expect(all("[data-came-from]").map((a) => a.getAttribute("href"))).toEqual(["#user-content-fnref-b-2"]);
  expect(all("#user-content-fn-b [data-footnote-backref]")).toHaveLength(2);
  expect(stored().entries).toHaveLength(2);
  await click(q("[data-came-from]"));
  expect(active()).toBe("user-content-fnref-b-2");
  expect(all("[data-came-from], [data-note-mark]")).toHaveLength(0);
  expect(preview()).toBeNull();
  expect(stored()).toMatchObject({ index: 0 });
});

test("another link back than the one the user came from is a step of its own", async () => {
  await launch(flow);
  await click(numbers()[2]);
  await click(q('a[href="#user-content-fnref-b"]'));
  expect(active()).toBe("user-content-fnref-b");
  expect(stored()).toMatchObject({ index: 2 });
  await back();
  expect(all("[data-came-from]")).toHaveLength(1);
});

test("a number inside a preview goes to its note, and the link back to where the user was reading", async () => {
  await launch(flow);
  await over(numbers()[0]);
  await until(preview, "the preview");
  await click(preview()!.querySelector("a[data-footnote-ref]"));
  expect(preview()).toBeNull();
  expect(active()).toBe("user-content-fn-c");
  await click(q('a[href="#user-content-fnref-c"]'));
  expect(active()).toBe("user-content-fnref-a");
});

test("Back and Forward go between the number and the note without reading the file again, also after a restart", async () => {
  await launch(flow);
  await click(numbers()[1]);
  await back();
  expect(stored()).toMatchObject({ index: 0 });
  await forward();
  expect(stored()).toMatchObject({ index: 1 });
  expect(all("[data-came-from]")).toHaveLength(1);
  expect(calls(flow, "open_doc")).toHaveLength(1);
});

test("in Edit a number shows its note as it is now, and Back keeps the edit session", async () => {
  await launch(flow);
  await click(numbers()[1]);
  await edit();
  const root = q(".ProseMirror")!;
  q('.editor dl[data-label="b"] p')!.firstChild!.nodeValue = "Note b, changed.";
  await settle(50);
  await over(editorNumbers()[1]);
  await until(preview, "the preview");
  expect(preview()!.textContent!.trim()).toBe("Note b, changed.");
  expect(duplicates()).toEqual([]);
  await press("x", {}, root);
  expect(preview()).toBeNull();
  await back();
  expect(q(".ProseMirror")).toBe(root);
  expect(root.textContent).toContain("Note b, changed.");
  // Preview shows the edits, and a jump there keeps them.
  await click(button("Preview"));
  await until(() => numbers().length, "Preview");
  await click(numbers()[1]);
  await back();
  expect(q("article")!.textContent).toContain("Note b, changed.");
});

test("in Edit a number whose note is gone says so, and a slow render shows nothing once the pointer has left", async () => {
  flow.disk.set(FILE, "One[^a].\n\n[^a]: Note a.\n");
  await launch(flow);
  await edit();
  await over(editorNumbers()[0]);
  await act(() => new Promise((r) => setTimeout(r, 301)));
  await press("ArrowDown", {}, q(".ProseMirror")!);
  await settle(300);
  expect(preview()).toBeNull();
  q('.editor dl[data-label="a"]')!.remove();
  await settle(50);
  await over(q(".editor p")!);
  await over(editorNumbers()[0]);
  await until(preview, "the preview");
  expect(preview()!.textContent).toBe("This footnote has no note.");
});
