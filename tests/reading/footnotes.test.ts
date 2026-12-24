// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { BACK_LINK, fragmentTarget, noteCopy, noteFromHtml, NUMBER, numberId } from "@/reading/footnotes";
import { render } from "@/reading/render";

const html = (md: string) => render(md, "C:\\docs", (p) => `asset://${p}`);
afterEach(() => document.body.replaceChildren());

async function show(md: string) {
  document.body.innerHTML = await html(md);
  return (n: number) => document.querySelectorAll<HTMLElement>(".footnotes > ol > li")[n];
}
function box(content: Node[]) {
  const el = document.createElement("div");
  el.append(...content);
  document.body.append(el);
  return el;
}
const duplicates = () => {
  const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i);
};

test("numbers and links back lead to each other, also with a label that isn't ASCII", async () => {
  await show("A[^x] b[^x] c[^ö].\n\n[^x]: X\n\n[^ö]: Ö\n");
  const numbers = [...document.querySelectorAll(NUMBER)];
  const notes = numbers.map((n) => fragmentTarget(n.getAttribute("href")!));
  expect(notes.map((n) => n?.textContent?.trim()[0])).toEqual(["X", "X", "Ö"]);
  const back = [...document.querySelectorAll(BACK_LINK)];
  expect(back.map((b) => fragmentTarget(b.getAttribute("href")!))).toEqual(numbers);
});

test("a note's copy has its content without the links back, resize handles, open buttons or ids", async () => {
  const note = await show("A[^x] b[^x] c[^y].\n\n[^x]: **Bold** $x^2$ and[^y]\n\n    - [ ] task\n    - [x] done\n\n[^y]: Y\n");
  const li = note(0);
  li.querySelectorAll("input").forEach((i) => ((i.disabled = false), (i.dataset.taskOffset = "3")));
  li.append(Object.assign(document.createElement("button"), { className: "large-open" }));
  const before = li.innerHTML;
  const copy = box(noteCopy(li));
  expect(li.innerHTML).toBe(before);
  expect(copy.querySelector("strong")?.textContent).toBe("Bold");
  expect(copy.querySelector(".katex")).not.toBeNull();
  expect(copy.querySelectorAll(`${BACK_LINK}, .large-open, [id]`)).toHaveLength(0);
  expect([...copy.querySelectorAll("input")].map((i) => [i.disabled, i.checked, i.dataset.taskOffset])).toEqual([[true, false, undefined], [true, true, undefined]]);
  expect(duplicates()).toEqual([]);
  // The number inside it still says which number of the document it is.
  const number = copy.querySelector(NUMBER)!;
  expect(document.getElementById(numberId(number))).toBe(li.querySelector(NUMBER));
});

test("a diagram's copy has ids of its own, and its references follow them", async () => {
  const note = await show("A[^x].\n\n[^x]: X\n");
  note(0).insertAdjacentHTML(
    "beforeend",
    `<div class="mermaid"><svg id="m-1" aria-labelledby="t other"><title id="t">T</title><style>#m-1 .node{fill:#fff}#m-12{x:y}</style><defs><marker id="m-1_end"></marker></defs>` +
      `<g id="A" style="filter:url(#A)"><path marker-end="url(#m-1_end)"/><use href="#A"/><a href="#section">s</a></g></svg></div>`,
  );
  const svg = box(noteCopy(note(0))).querySelector("svg")!;
  expect(duplicates()).toEqual([]);
  expect(svg.id).toBe("m-1-note");
  expect(svg.getAttribute("aria-labelledby")).toBe("t-note other");
  expect(svg.querySelector("style")!.textContent).toBe("#m-1-note .node{fill:#fff}#m-12{x:y}");
  expect(svg.querySelector("path")!.getAttribute("marker-end")).toBe("url(#m-1_end-note)");
  expect(svg.querySelector("use")!.getAttribute("href")).toBe("#A-note");
  expect(svg.querySelector("g")!.getAttribute("style")).toBe("filter:url(#A-note)");
  expect(svg.querySelector("a")!.getAttribute("href")).toBe("#section");
});

test("an empty note says so", async () => {
  const note = await show("A[^x].\n\n[^x]:\n");
  expect(box(noteCopy(note(0))).textContent).toBe("This footnote is empty.");
});

test("a note comes out of rendered HTML by its place, cleaned like the document", async () => {
  const rendered = await html('A[^x] b[^y].\n\n[^x]: X\n\n[^y]: Y <img src="a.png" onerror="alert(1)"><script>alert(1)</script>\n');
  const copy = box(noteFromHtml(rendered, 1)!);
  expect(copy.textContent!.trim()).toBe("Y");
  expect(copy.innerHTML).not.toMatch(/onerror|script/);
  expect(noteFromHtml(rendered, 5)).toBeUndefined();
});
