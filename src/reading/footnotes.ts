// The numbers of a rendered document's footnotes, the notes they link to, and a note's content as the preview shows it.

import { safeDecode } from "@/lib/paths";

/** A footnote's number in the text, a link to its note. */
export const NUMBER = "a[data-footnote-ref]";
/** A link from a note back to one of its numbers. */
export const BACK_LINK = "a[data-footnote-backref]";
/** Where the preview keeps the id an element has in the document. */
const COPIED_ID = "data-copied-id";

/**
 * The element a `#fragment` link goes to. The id of a footnote whose label isn't plain ASCII holds percent signs itself,
 * and its links leave out the prefix that ids get in the reading view.
 */
export function fragmentTarget(href: string) {
  const id = href.slice(1);
  return document.getElementById(id) ?? document.getElementById(safeDecode(id)) ?? document.getElementById(`user-content-${id}`);
}

/** The id a number has in the document, for one in the document and for one in the preview's copy of a note. */
export const numberId = (number: Element) => number.getAttribute(COPIED_ID) ?? number.id;

/** Renames the ids of a drawing, and every reference to them inside it. */
function renameIds(svg: Element, suffix: string) {
  const all = [svg, ...svg.querySelectorAll("*")];
  const ids = new Set(all.map((el) => el.id).filter(Boolean));
  const rename = (id: string) => (ids.has(id) ? `${id}-${suffix}` : id);
  for (const el of all) {
    for (const { name, value } of [...el.attributes]) {
      let next = value.replace(/url\(\s*(["']?)#([^"')]+)\1\s*\)/g, (_, _quote, id) => `url(#${rename(id)})`);
      if (name === "id") next = rename(value);
      else if (/(^|:)href$/.test(name) && value.startsWith("#")) next = `#${rename(value.slice(1))}`;
      else if (/^aria-(labelledby|describedby)$/.test(name)) next = value.split(/\s+/).map(rename).join(" ");
      if (next !== value) el.setAttribute(name, next);
    }
    if (el.localName === "style") el.textContent = el.textContent!.replace(/#([\w-]+)/g, (_, id) => `#${rename(id)}`);
  }
}

/**
 * A copy of the content of the note `li`, to show beside its number: without the links back and what only works in
 * the document, with task boxes that can't be ticked, and without an id the document has too.
 */
export function noteCopy(li: Element): Node[] {
  const copy = li.cloneNode(true) as Element;
  for (const el of copy.querySelectorAll(`${BACK_LINK}, .col-resize, .large-open`)) el.remove();
  for (const box of copy.querySelectorAll<HTMLInputElement>("input")) {
    box.disabled = true;
    box.removeAttribute("data-task-offset");
  }
  for (const svg of copy.querySelectorAll("svg")) if (!svg.parentElement!.closest("svg")) renameIds(svg, "note");
  for (const el of copy.querySelectorAll("[id]")) {
    if (el.closest("svg")) continue;
    el.setAttribute(COPIED_ID, el.id);
    el.removeAttribute("id");
  }
  return copy.textContent!.trim() || copy.querySelector("img, svg, input, hr") ? [...copy.childNodes] : [noteMessage("This footnote is empty.")];
}

/** What the preview says when there is no note to show. */
export function noteMessage(text: string) {
  const p = document.createElement("p");
  p.className = "note-message";
  p.textContent = text;
  return p;
}

/** The content of note `index` in the list of footnotes of the rendered document `html`. */
export function noteFromHtml(html: string, index: number): Node[] | undefined {
  const lists = new DOMParser().parseFromString(html, "text/html").querySelectorAll("section[data-footnotes] > ol");
  const li = lists[lists.length - 1]?.children[index];
  return li && noteCopy(li);
}
