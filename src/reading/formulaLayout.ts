// Lays out a document's formulas after its first paint, so a document with many of them shows at once.

import { afterPaint } from "@/lib/paint";

/** How many blocks each step lays out; the window takes input between steps. */
const STEP = 48;

/** True when the rendered document has formulas. */
export const hasFormulas = (html: string) => html.includes('class="katex');

/**
 * Lays out the blocks of `root` that formulaLayout.css leaves out while they are out of view, from the top and a few
 * per frame, then removes the mark that rule goes by.
 */
export async function layOutFormulas(root: HTMLElement) {
  const blocks = [...root.querySelectorAll<HTMLElement>(":scope > p, :scope > .katex-display")];
  for (let i = 0; i < blocks.length && root.isConnected; i += STEP) {
    await afterPaint();
    for (const block of blocks.slice(i, i + STEP)) block.style.setProperty("content-visibility", "visible");
  }
  root.removeAttribute("data-formulas-later");
  for (const block of blocks) block.removeAttribute("style");
}
