// Lays out a document's formulas after its first paint, so a document with many of them shows at once.

import { afterPaint } from "@/lib/paint";

/** How many blocks each step lays out; the window takes input between steps. */
const STEP = 48;

/** True when the rendered document has formulas. */
export const hasFormulas = (html: string) => html.includes('class="katex');

const MARK = "data-formulas-later";
const BLOCKS = "p, .katex-display";
const layOut = (block: HTMLElement) => block.style.setProperty("content-visibility", "visible");

/** True until the formulas of `root` are laid out; the heights above and below what shows are estimates until then. */
export const formulasPending = (root: Element | null) => !!root?.hasAttribute(MARK);

/** Lays out all formulas of `root` at the next layout. */
export const layOutAll = (root: Element) => root.removeAttribute(MARK);

/** The block of `root` that `el` is in, or is. */
function blockOf(root: Element, el: Element) {
  let block: Element | null = el;
  while (block && block.parentElement !== root) block = block.parentElement;
  return block;
}

/** Lays out everything from `heading` to `el`, further down in `root`, so that the distance between them is exact. */
export function layOutBetween(root: Element, heading: Element, el: Element) {
  const last = blockOf(root, el);
  for (let block = blockOf(root, heading); block; block = block.nextElementSibling) {
    if (block instanceof HTMLElement && block.matches(BLOCKS)) layOut(block);
    if (block === last) return;
  }
}

/** Lays out what `root` shows from `heading` to `depth` px below it, so that a place given from the heading is exact. */
export function layOutBelow(root: Element, heading: Element, depth: number) {
  const top = heading.getBoundingClientRect().top;
  let block = blockOf(root, heading);
  for (let i = 1; (block = block?.nextElementSibling ?? null); i++) {
    if (block instanceof HTMLElement && block.matches(BLOCKS)) layOut(block);
    if (i % 8 === 0 && block.getBoundingClientRect().top - top > depth) return;
  }
}

/**
 * Lays out the blocks of `root` that formulaLayout.css leaves out while they are out of view, from the top and a few
 * per frame, then removes the mark that rule goes by. The browser's scroll anchoring keeps what shows in place.
 */
export async function layOutFormulas(root: HTMLElement) {
  const blocks = [...root.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el.matches(BLOCKS));
  for (let i = 0; i < blocks.length && root.isConnected && formulasPending(root); i += STEP) {
    await afterPaint();
    blocks.slice(i, i + STEP).forEach(layOut);
  }
  layOutAll(root);
  for (const block of blocks) block.removeAttribute("style");
}
