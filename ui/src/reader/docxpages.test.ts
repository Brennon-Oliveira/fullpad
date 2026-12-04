// @vitest-environment jsdom
import { expect, it } from "vitest";
import { paginate } from "./docxpages";

/** jsdom não calcula layout: cada bloco finge ter 40 px, empilhados dentro da própria página. */
function fakeLayout() {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const index = this.parentElement?.tagName === "ARTICLE" ? Array.from(this.parentElement.children).indexOf(this) : -1;
    return { top: 0, bottom: index < 0 ? 0 : (index + 1) * 40 } as DOMRect;
  };
}

it("leva o que transborda para páginas novas, com o cabeçalho", () => {
  fakeLayout();
  document.body.innerHTML = `<section class="docx" style="min-height:100px"><header>c</header><article>${"<p>x</p>".repeat(5)}</article></section>`;
  paginate(document);
  const pages = [...document.querySelectorAll("section.docx")];
  expect(pages.map((p) => p.querySelectorAll("article>p").length)).toEqual([2, 2, 1]);
  expect(pages.every((p) => p.querySelector("header")?.textContent === "c")).toBe(true);
});

it("não mexe em quem cabe nem em quem não tem altura de papel", () => {
  fakeLayout();
  document.body.innerHTML = `<section class="docx"><article>${"<p>x</p>".repeat(9)}</article></section>`;
  paginate(document);
  expect(document.querySelectorAll("section.docx")).toHaveLength(1);
});
