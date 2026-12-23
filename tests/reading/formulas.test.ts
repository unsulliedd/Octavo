// @vitest-environment jsdom
// Formulas in the rendered document: how they are drawn, where they can be, and that they let nothing unsafe through.
import { readFileSync } from "node:fs";
import katex from "katex";
import { expect, test } from "vitest";
import { render } from "@/reading/render";

const katexCss = readFileSync("node_modules/katex/dist/katex.css", "utf8");

const html = (md: string) => render(md, "/d", (p) => `asset:${p}`);
const page = async (md: string) => new DOMParser().parseFromString(await html(md), "text/html");

test("formulas are drawn by the KaTeX whose stylesheet the app loads", async () => {
  const formulas: [tex: string, block: boolean][] = [
    [String.raw`\sum_{k=1}^{n} x_{i_j}^{2^n}`, false],
    [String.raw`\int_0^\infty \frac{\sqrt[3]{\pi}}{2}`, true],
    [String.raw`\begin{pmatrix} a & b \\ c & d \end{pmatrix} \boxed{x} \tag{1}`, true],
    [String.raw`\overbrace{a+b}^{n} \cancel{y} \left(\frac{1}{1+\frac{1}{x}}\right)`, true],
  ];
  const styled = new Set([...katexCss.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]));
  for (const [tex, block] of formulas) {
    const drawn = katex.renderToString(tex, { displayMode: block });
    const shown = await html(block ? `$$\n${tex}\n$$` : `$${tex}$`);
    expect(shown).toBe(block ? drawn : `<p>${drawn}</p>`);
    // The boxes that give a formula its height and its small parts their size.
    const doc = new DOMParser().parseFromString(shown, "text/html");
    for (const box of doc.querySelectorAll('.katex-html > span, .katex-html > span > span:first-child, [class*="reset-size"]')) {
      expect(styled, box.className).toContain(box.classList[0]);
    }
  }
});

test("formulas show in headings, lists, quotes, tables, footnotes and math code blocks", async () => {
  const doc = await page(
    ["# H $h$", "- item $a$", "", "  $$\n  b\n  $$", "", "> quote $c$", "", "| $d$ |\n|---|\n| $e$ |", "", "Note[^1]", "", "```math\nf\n```", "", "[^1]: The note $g$."].join("\n"),
  );
  const sources = (selector: string) => [...doc.querySelectorAll(`${selector} annotation`)].map((a) => a.textContent!.trim());
  expect(sources("h1")).toEqual(["h"]);
  expect(sources("ul")).toEqual(["a", "b"]);
  expect(sources("blockquote")).toEqual(["c"]);
  expect(sources("table")).toEqual(["d", "e"]);
  expect(sources(".footnotes")).toEqual(["g"]);
  expect(sources("body > .katex-display")).toEqual(["f"]);
  expect(doc.querySelector("pre, code")).toBeNull();
});

test("a formula KaTeX can't read shows its source and leaves the rest as it is", async () => {
  const doc = await page("One $\\frac{1$ two $x^2$.\n\nEnd.");
  expect(doc.querySelector(".katex-error")!.textContent).toBe("\\frac{1");
  expect(doc.querySelectorAll(".katex")).toHaveLength(1);
  expect(doc.body.lastElementChild!.outerHTML).toBe("<p>End.</p>");
});

test("a formula nested too deeply shows its source as text", async () => {
  const doc = await page(`Deep $${"{".repeat(20_000)}<i>x</i>${"}".repeat(20_000)}$ and $y$.`);
  expect(doc.querySelector(".katex-error")!.textContent).toContain("<i>x</i>");
  expect(doc.querySelector("i")).toBeNull();
  expect(doc.querySelectorAll(".katex")).toHaveLength(1);
});

const BAD = "<img src=x onerror=alert(1)><script>alert(1)</script>";

test.each([
  ["HTML with KaTeX's classes", `$x$ <span class="katex" onclick="alert(1)" style="position:fixed">${BAD}</span>`],
  ["HTML with the math classes", `$x$ <code class="math-inline" onclick="alert(1)">${BAD}</code>`],
  ["an HTML math code block", '$x$\n\n<pre><code class="language-math" onclick="alert(1)">\\text{&lt;img src=x onerror=alert(1)&gt;}</code></pre>'],
  ["HTML in a formula", `$x$ $\\text{${BAD}}$`],
  ["HTML in a formula that can't be read", `$x$ $\\frac{${BAD}$`],
  ["a math code block that closes KaTeX's tags", `$x$\n\n\`\`\`math\n</annotation></span>${BAD}\n\`\`\``],
  ["\\href and \\url", String.raw`$x$ $\href{javascript:alert(1)}{y}$ $\url{javascript:alert(1)}$`],
  ["\\includegraphics", String.raw`$x$ $\includegraphics{https://example.com/a.png}$`],
  ["\\html commands", String.raw`$x$ $\htmlData{bad=1}{y}$ $\htmlId{bad}{y}$ $\htmlClass{bad}{y}$ $\htmlStyle{position:fixed}{y}$`],
])("nothing unsafe reaches the page from %s", async (_, md) => {
  const doc = await page(md);
  expect(doc.querySelector(".katex annotation")!.textContent).toBe("x");
  expect(doc.querySelector("script, a, :is(.katex, .katex-error) img, #bad, .bad, [data-bad]")).toBeNull();
  for (const el of doc.querySelectorAll("*")) {
    for (const { name, value } of el.attributes) {
      expect(name).not.toMatch(/^on/);
      if (name === "style") expect(value).not.toContain("fixed");
    }
  }
});
