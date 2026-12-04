// @vitest-environment jsdom
import { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { describe, expect, it } from "vitest";
import { buildDocxDocument, findHeadings, renderDocx, sanitize } from "./docxdoc";

const dom = (html: string) => {
  const d = document.implementation.createHTMLDocument("");
  d.body.innerHTML = html;
  return d.body;
};

describe("sanitize", () => {
  it("tira scripts, iframes, eventos e links perigosos", () => {
    const root = dom(
      '<iframe srcdoc="x"></iframe><script>1</script><p onclick="x()">a</p>' +
        '<a href="javascript:alert(1)">js</a><a href="https://example.com">ok</a><a href="#m">m</a>' +
        '<img src="https://invalid.example/x.png"><img src="data:image/png;base64,AA==">',
    );
    sanitize(root);
    expect(root.querySelector("iframe,script,[onclick]")).toBeNull();
    expect([...root.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([null, "https://example.com", "#m"]);
    expect([...root.querySelectorAll("img")].map((i) => i.hasAttribute("src"))).toEqual([false, true]);
  });

  it("não deixa o CSS do arquivo fechar o bloco de estilo", () => {
    const root = dom("<style></style>");
    root.querySelector("style")!.textContent = 'a{}</style><meta http-equiv="refresh">';
    sanitize(root);
    expect(root.innerHTML.match(/<\/style>/g)).toHaveLength(1);
  });
});

it("acha os títulos pelo nome do estilo, não pelo id", () => {
  const root = dom('<p class="docx_ttulo2">Dois</p><p class="docx_normal">texto</p>');
  expect(findHeadings(root, [{ id: "Ttulo2", name: "heading 2" }])).toEqual([{ label: "Dois", depth: 1, id: "fp-h0" }]);
});

it("desenha um DOCX de verdade, com sumário e link filtrado", async () => {
  const file = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: "Capítulo um", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new ExternalHyperlink({ link: "javascript:alert(1)", children: [new TextRun("armadilha")] })] }),
        ],
      },
    ],
  });
  const doc = await renderDocx(new Uint8Array(await Packer.toBuffer(file)));
  expect(doc.headings.map((h) => h.label)).toEqual(["Capítulo um"]);
  expect(doc.body).toContain("armadilha");
  const html = buildDocxDocument(doc);
  expect(html).not.toContain("javascript:");
  expect(html).toContain("default-src 'none'");
});
