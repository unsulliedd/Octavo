// The footnotes in the editor: the number that is selected, and the note of a number.

import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { NodeSelection, type EditorState } from "@milkdown/kit/prose/state";

const REFERENCE = "footnote_reference";
const DEFINITION = "footnote_definition";

/** The position of the selected footnote number, if any. */
export function footnoteAt({ selection }: EditorState) {
  return selection instanceof NodeSelection && selection.node.type.name === REFERENCE ? selection.from : undefined;
}

/** Labels ignore case, as in Markdown. */
const labelOf = (node: ProseNode) => String(node.attrs.label).toLowerCase();

/**
 * A document that shows the note of footnote `label` with the numbers `doc` gives its footnotes, and the note's place in
 * the list of footnotes: a paragraph with one number per footnote, in order, then their notes, all but the one asked for
 * cut short. Undefined when the footnote has no note.
 */
export function noteDocument(doc: ProseNode, label: string): { doc: ProseNode; index: number } | undefined {
  const notes = new Map<string, ProseNode>();
  doc.descendants((node) => {
    if (node.type.name === DEFINITION && !notes.has(labelOf(node))) notes.set(labelOf(node), node);
  });
  const shown = label.toLowerCase();
  if (!notes.has(shown)) return undefined;

  // Footnotes are numbered as the text comes to them, then as their notes do.
  const order: string[] = [];
  const count = (root: ProseNode) =>
    root.descendants((node) => {
      if (node.type.name === REFERENCE && notes.has(labelOf(node)) && !order.includes(labelOf(node))) order.push(labelOf(node));
      return node.type.name !== DEFINITION;
    });
  count(doc);
  for (let i = 0; i < order.length; i++) count(notes.get(order[i])!);
  // The number may be in a note that nothing refers to.
  if (!order.includes(shown)) order.push(shown);

  const { schema } = doc.type;
  const { nodes } = schema;
  const numbers = nodes.paragraph.create(null, order.map((l) => nodes[REFERENCE].create({ label: l })));
  const list = order.map((l) => (l === shown ? notes.get(l)! : nodes[DEFINITION].create({ label: l }, nodes.paragraph.create(null, schema.text("-")))));
  return { doc: schema.topNodeType.create(null, [numbers, ...list]), index: order.indexOf(shown) };
}
