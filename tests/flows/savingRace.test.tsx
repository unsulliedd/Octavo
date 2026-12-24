// @vitest-environment jsdom
// Edits made while a save is still writing: whatever closes or changes the view meanwhile, the newest text ends up in
// the file, or is kept when it can't be written.
import { emit } from "@tauri-apps/api/event";
import { EditorView } from "@codemirror/view";
import { act } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { calls, click, FILE, launch, OTHER, press, settle, setUpFlow, tearDownFlow, until, type Flow } from "../support/appFlow";

const COPY = "C:\\docs\\copy.md";
const text = (paragraph: string) => `# Title\n\n*   kept as written\n\n${paragraph}\n\n[Other](other.md)\n`;
const ORIGINAL = text("Original text.");
const FIRST = text("First edit.");
const SECOND = text("Second edit.");
const NO_AUTOSAVE = { autosave: false };

let flow: Flow;
beforeEach(() => {
  flow = setUpFlow({ [FILE]: ORIGINAL, [OTHER]: "# Other\n\nMore.\n" });
});
afterEach(async () => {
  flow.saveGate = undefined;
  await tearDownFlow();
});

const q = (selector: string) => flow.host.querySelector<HTMLElement>(selector);
const saves = () => calls(flow, "save_doc").map((c) => c.args.text as string);
const status = () => q("button.save-state")?.dataset.state;
const button = (label: string) => [...flow.host.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.trim() === label || b.getAttribute("aria-label")?.startsWith(label));
const editor = () => q(".ProseMirror") && [...flow.host.querySelectorAll(".ProseMirror p")].find((p) => /text|edit/.test(p.textContent ?? ""));

/** The two ways to edit: how to open them, and how to change the paragraph under the list. */
const VIEWS = {
  Edit: {
    open: async () => {
      await press("e", { ctrlKey: true });
      await until(editor, "the editor");
    },
    write: async (paragraph: string) => {
      await act(async () => void (editor()!.firstChild!.nodeValue = paragraph));
      await settle(60);
    },
  },
  Source: {
    open: async () => {
      await press("M", { ctrlKey: true, shiftKey: true });
      await until(() => q(".cm-editor"), "the source");
      await settle(20);
    },
    write: async (paragraph: string) => {
      const view = EditorView.findFromDOM(q(".cm-editor")!)!;
      await act(async () => void view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text(paragraph) } }));
    },
  },
};
type View = keyof typeof VIEWS;
const views = Object.keys(VIEWS) as View[];

/**
 * Opens the document in `view`, makes the first edit and starts saving it with Ctrl+S; the save waits. Then writes
 * `next` in the same view. Returns what lets the save finish.
 */
async function whileSaving(view: View, next: string, prefs: object = {}) {
  await launch(flow, prefs);
  await VIEWS[view].open();
  await VIEWS[view].write("First edit.");
  const finish = holdSaves();
  await press("s", { ctrlKey: true });
  await until(() => saves().length === 1, "the save to start");
  await VIEWS[view].write(next);
  return finish;
}

/** The saves from now on wait until the returned function is called. */
function holdSaves() {
  let open = () => {};
  flow.saveGate = new Promise<void>((done) => (open = done));
  return async () => {
    flow.saveGate = undefined;
    await act(async () => open());
  };
}

/** Past the delay of an autosave, when it is on. */
const pastAutosave = () => settle(JSON.parse(localStorage.getItem("prefs")!).autosave === false ? 100 : 1200);

/** The file ends up holding `wanted`, the saves only ever move forward, and nothing counts as unsaved. */
async function endsWith(wanted: string, steps = [FIRST, wanted]) {
  await until(() => flow.disk.get(FILE) === wanted, "the newest edits to be written");
  await pastAutosave();
  expect(flow.disk.get(FILE)).toBe(wanted);
  expect(saves()).toEqual(steps);
  expect(q(".conflict")).toBeNull();
  expect(q(".error")).toBeNull();
  expect(q(".unsaved-dot")).toBeNull();
}

for (const view of views) {
  test.each([
    ["on", {}],
    ["off", NO_AUTOSAVE],
  ])(`Done during a save writes the later edits too: ${view}, autosave %s`, async (_, prefs) => {
    const finish = await whileSaving(view, "Second edit.", prefs);
    await click(button("Done"));
    await settle(100);
    await finish();
    await endsWith(SECOND);
    expect(q(".doc")?.textContent).toContain("Second edit.");
  });

  test(`Done during a save writes an undo of the edit being saved: ${view}`, async () => {
    const finish = await whileSaving(view, "Original text.", NO_AUTOSAVE);
    await click(button("Done"));
    await settle(100);
    await finish();
    await endsWith(ORIGINAL);
  });

  test(`Preview during a save keeps the later edits and saves them: ${view}`, async () => {
    const finish = await whileSaving(view, "Second edit.");
    await press("P", { ctrlKey: true, shiftKey: true });
    await until(() => !q(".ProseMirror") && !q(".cm-editor"), "the preview");
    await finish();
    await endsWith(SECOND);
  });

  test(`with autosave off, Preview during a save leaves the later edits unsaved until they are saved: ${view}`, async () => {
    const finish = await whileSaving(view, "Second edit.", NO_AUTOSAVE);
    await press("P", { ctrlKey: true, shiftKey: true });
    await until(() => !q(".ProseMirror") && !q(".cm-editor"), "the preview");
    await finish();
    await until(() => flow.disk.get(FILE) === FIRST, "the first edit to be written");
    await settle(100);
    expect(q(".doc")?.textContent).toContain("Second edit.");
    expect(q(".unsaved-dot")).not.toBeNull();
    await press("s", { ctrlKey: true });
    await endsWith(SECOND);
  });

  const other: View = view === "Edit" ? "Source" : "Edit";
  test(`switching from ${view} to ${other} during a save keeps the later edits, and edits made there follow`, async () => {
    const finish = await whileSaving(view, "Second edit.");
    // The Source shortcut switches between the two.
    await press("M", { ctrlKey: true, shiftKey: true });
    await until(() => (other === "Edit" ? editor() : q(".cm-editor")), other);
    await settle(50);
    await finish();
    await endsWith(SECOND);
    await VIEWS[other].write("Third edit.");
    await endsWith(text("Third edit."), [FIRST, SECOND, text("Third edit.")]);
  });

  test(`another tab during a save: the later edits of the one left are saved: ${view}`, async () => {
    const finish = await whileSaving(view, "Second edit.");
    await act(async () => void (await emit("open-file", OTHER)));
    await until(() => q(".breadcrumb")?.textContent?.endsWith("other.md"), "the other document");
    await finish();
    await endsWith(SECOND);
  });

  test(`with autosave off, another tab during a save leaves the later edits unsaved: ${view}`, async () => {
    const finish = await whileSaving(view, "Second edit.", NO_AUTOSAVE);
    await act(async () => void (await emit("open-file", OTHER)));
    await until(() => q(".breadcrumb")?.textContent?.endsWith("other.md"), "the other document");
    await finish();
    await until(() => flow.disk.get(FILE) === FIRST, "the first edit to be written");
    await settle(100);
    expect(q(".unsaved-dot")).not.toBeNull();
    await click(flow.host.querySelector(".tab .tab-open"));
    await until(() => (view === "Edit" ? editor() : q(".cm-editor")), "the view again");
    expect(q(view === "Edit" ? ".ProseMirror" : ".cm-content")?.textContent).toContain("Second edit.");
    await press("s", { ctrlKey: true });
    await endsWith(SECOND);
  });

  test.each([
    ["on", {}],
    ["off", NO_AUTOSAVE],
  ])(`closing the tab during a save writes the later edits: ${view}, autosave %s`, async (_, prefs) => {
    const finish = await whileSaving(view, "Second edit.", prefs);
    await click(q('button[aria-label^="Close note.md"]'));
    await settle(50);
    await finish();
    await until(() => !flow.host.querySelector("[data-tab-id]"), "the tab to close");
    await endsWith(SECOND);
  });

  test(`closing the tab during a save writes an undo of the edit being saved: ${view}`, async () => {
    const finish = await whileSaving(view, "Original text.", NO_AUTOSAVE);
    await click(q('button[aria-label^="Close note.md"]'));
    await settle(50);
    await finish();
    await until(() => !flow.host.querySelector("[data-tab-id]"), "the tab to close");
    await endsWith(ORIGINAL);
  });

  test(`edits typed while closing the tab saves are written before it closes: ${view}`, async () => {
    await launch(flow, NO_AUTOSAVE);
    await VIEWS[view].open();
    await VIEWS[view].write("First edit.");
    const finish = holdSaves();
    await click(q('button[aria-label^="Close note.md"]'));
    await until(() => saves().length === 1, "the save to start");
    await VIEWS[view].write("Second edit.");
    await finish();
    await until(() => !flow.host.querySelector("[data-tab-id]"), "the tab to close");
    await endsWith(SECOND);
  });

  test.each([
    ["while editing", false],
    ["after Done", true],
  ])(`closing the window during a save writes the later edits first, %s: ${view}`, async (_, done) => {
    const finish = await whileSaving(view, "Second edit.");
    if (done) await click(button("Done"));
    await act(async () => void (await emit("tauri://close-requested")));
    await settle(50);
    expect(calls(flow, "plugin:window|destroy")).toEqual([]);
    await finish();
    await until(() => calls(flow, "plugin:window|destroy").length, "the window to close");
    expect(flow.disk.get(FILE)).toBe(SECOND);
  });

  test(`the save fails after Done: the later edits are kept and a retry writes them: ${view}`, async () => {
    const finish = await whileSaving(view, "Second edit.", NO_AUTOSAVE);
    flow.refuseSave = "No space left on device";
    await click(button("Done"));
    await settle(100);
    await finish();
    await until(() => q(".error"), "the error");
    await settle(100);
    expect(q(".error")?.textContent).toContain("No space left on device");
    expect(status()).toBe("error");
    expect(q(".doc")?.textContent).toContain("Second edit.");
    expect(flow.disk.get(FILE)).toBe(ORIGINAL);
    flow.refuseSave = undefined;
    await press("s", { ctrlKey: true });
    await until(() => flow.disk.get(FILE) === SECOND, "the retry to write");
  });

  test(`the file changes on disk during a save: the later edits are kept and the choice is offered: ${view}`, async () => {
    const finish = await whileSaving(view, "Second edit.");
    const elsewhere = text("Elsewhere.");
    flow.disk.set(FILE, elsewhere);
    await click(button("Done"));
    await settle(100);
    await finish();
    await act(async () => void (await emit("doc-changed", FILE)));
    await until(() => q(".conflict"), "the choice");
    await settle(1300);
    expect(flow.disk.get(FILE)).toBe(elsewhere);
    await click(button("Keep my version"));
    await until(() => flow.disk.get(FILE) === SECOND, "the later edits to be written");
    await until(() => !q(".conflict"), "the choice to go");
  });

  test(`Save As during a save writes the later edits to the copy: ${view}`, async () => {
    const finish = await whileSaving(view, "Second edit.", NO_AUTOSAVE);
    flow.savePath = COPY;
    await press("P", { ctrlKey: true, shiftKey: true });
    await until(() => !q(".ProseMirror") && !q(".cm-editor"), "the preview");
    await press("S", { ctrlKey: true, shiftKey: true });
    await settle(50);
    await finish();
    await until(() => q('button[aria-label^="Close copy.md"]'), "the tab to show the copy");
    await settle(100);
    expect(flow.disk.get(COPY)).toBe(SECOND);
    expect(flow.disk.get(FILE)).toBe(FIRST);
    expect(q(".doc")?.textContent).toContain("Second edit.");
    expect(q(".unsaved-dot")).toBeNull();
  });

  for (const [when, gate] of [["writes", "saveGate"], ["opens the copy", "openGate"]] as const) {
    test.each([
      ["in the same view", false],
      ["and left with Preview", true],
    ])(`edits made while Save As ${when}, %s, go to the copy: ${view}`, async (_, preview) => {
      await launch(flow);
      await VIEWS[view].open();
      await VIEWS[view].write("First edit.");
      flow.savePath = COPY;
      let open = () => {};
      flow[gate] = new Promise<void>((done) => (open = done));
      await press("S", { ctrlKey: true, shiftKey: true });
      await until(() => (gate === "saveGate" ? saves().length : calls(flow, "open_doc").some((c) => c.args.path === COPY)), "Save As to start");
      await VIEWS[view].write("Second edit.");
      if (preview) {
        await press("P", { ctrlKey: true, shiftKey: true });
        await until(() => !q(".ProseMirror") && !q(".cm-editor"), "the preview");
      }
      flow[gate] = undefined;
      await act(async () => open());
      await until(() => q('button[aria-label^="Close copy.md"]'), "the tab to show the copy");
      await until(() => flow.disk.get(COPY) === SECOND, "the later edits to reach the copy");
      await settle(1200);
      expect(flow.disk.get(FILE)).toBe(ORIGINAL);
      expect(flow.disk.get(COPY)).toBe(SECOND);
      expect(q(".doc-column")?.textContent).toContain("Second edit.");
      expect(q(".unsaved-dot")).toBeNull();
    });
  }
}

test("closing the window while Save As writes also saves the edits that moved to the copy", async () => {
  await launch(flow);
  await VIEWS.Edit.open();
  await VIEWS.Edit.write("First edit.");
  flow.savePath = COPY;
  const finish = holdSaves();
  await press("S", { ctrlKey: true, shiftKey: true });
  await until(() => saves().length === 1, "Save As to start");
  await VIEWS.Edit.write("Second edit.");
  await act(async () => void (await emit("tauri://close-requested")));
  await finish();
  await until(() => calls(flow, "plugin:window|destroy").length, "the window to close");
  expect(flow.disk.get(COPY)).toBe(SECOND);
});

test("a copy that can't be opened after Save As leaves the edits with the document, still unsaved", async () => {
  await launch(flow, NO_AUTOSAVE);
  await VIEWS.Edit.open();
  await VIEWS.Edit.write("First edit.");
  flow.savePath = COPY;
  flow.unreadable = COPY;
  await press("S", { ctrlKey: true, shiftKey: true });
  await until(() => q(".error"), "the error");
  await VIEWS.Edit.write("Second edit.");
  expect(q(".unsaved-dot")).not.toBeNull();
  await press("s", { ctrlKey: true });
  await until(() => flow.disk.get(FILE) === SECOND, "the edits to be written");
});

test("a link followed during a save opens its document, and the later edits are saved", async () => {
  const finish = await whileSaving("Edit", "Second edit.");
  await press("P", { ctrlKey: true, shiftKey: true });
  await until(() => q('.doc a[href="other.md"]') && !q(".ProseMirror"), "the preview");
  await click(q('.doc a[href="other.md"]'));
  await until(() => q(".breadcrumb")?.textContent?.endsWith("other.md"), "the linked document");
  await finish();
  await endsWith(SECOND);
});

test("Revert during a save, with later edits in Preview, brings the original back for good", async () => {
  const finish = await whileSaving("Edit", "Second edit.");
  await press("P", { ctrlKey: true, shiftKey: true });
  await until(() => !q(".ProseMirror"), "the preview");
  await click(button("Revert to original"));
  await settle(50);
  await finish();
  await until(() => flow.disk.get(FILE) === ORIGINAL && saves().length > 1, "the original");
  await settle(1300);
  expect(flow.disk.get(FILE)).toBe(ORIGINAL);
  expect(q(".doc")?.textContent).toContain("Original text.");
  expect(q(".unsaved-dot")).toBeNull();
});

test("saved edits don't draw the reading view again after Done during a save", async () => {
  const finish = await whileSaving("Edit", "Second edit.");
  await click(button("Done"));
  await until(() => q("article.doc"), "the reading view");
  const shown = q("article.doc");
  await finish();
  await endsWith(SECOND);
  expect(q("article.doc")).toBe(shown);
});

test("Done during a save with nothing typed since shows the edits throughout and saves once", async () => {
  await launch(flow);
  await VIEWS.Edit.open();
  await VIEWS.Edit.write("First edit.");
  const finish = holdSaves();
  await press("s", { ctrlKey: true });
  await until(() => saves().length === 1, "the save to start");
  await click(button("Done"));
  await until(() => q("article.doc"), "the reading view");
  const shown = q("article.doc");
  await finish();
  await endsWith(FIRST, [FIRST]);
  expect(q("article.doc")).toBe(shown);
});

for (const view of views) {
  test(`text typed while Done renders the edits is kept, and nothing older is written over it: ${view}`, async () => {
    await launch(flow, NO_AUTOSAVE);
    await VIEWS[view].open();
    await VIEWS[view].write("First edit.");
    await act(async () => {
      button("Done")!.click();
      if (view === "Edit") editor()!.firstChild!.nodeValue = "Second edit.";
      else {
        const source = EditorView.findFromDOM(q(".cm-editor")!)!;
        source.dispatch({ changes: { from: 0, to: source.state.doc.length, insert: SECOND } });
      }
    });
    await endsWith(SECOND, [SECOND]);
    expect(q(".doc")?.textContent).toContain("Second edit.");
  });
}
