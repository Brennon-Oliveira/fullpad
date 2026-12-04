// A conversão passa sempre por um HTML semântico (títulos, parágrafos, listas, tabelas, imagens em
// `data:` e links): cada formato de origem o produz e cada formato de destino o lê. O que ele não
// descreve (cores, fontes, margens, cabeçalhos, páginas) não é convertido. Carregado só ao exportar.

import JSZip from "jszip";
import { sanitize } from "../reader/docxdoc";

const parse = (html: string): HTMLElement => {
  const body = new DOMParser().parseFromString(html, "text/html").body; // documento inerte: nada executa
  sanitize(body);
  return body;
};

/** DOCX (mammoth) ou ODT/OTT (o leitor próprio), pelo conteúdo. */
export async function fromDocument(bytes: Uint8Array): Promise<HTMLElement> {
  const zip = await JSZip.loadAsync(bytes);
  if (zip.file("content.xml")) {
    const { renderOdt } = await import("../reader/odtdoc");
    const doc = await renderOdt(zip);
    const pages = parse(doc.body);
    const out = parse("");
    for (const article of pages.querySelectorAll("section.docx>article")) out.append(...article.childNodes);
    for (const h of doc.headings) {
      const p = out.querySelector(`[data-fp-h="${h.id}"]`);
      if (!p) continue;
      const title = out.ownerDocument.createElement(`h${Math.min(6, h.depth + 1)}`);
      title.append(...p.childNodes);
      p.replaceWith(title);
    }
    for (const notes of pages.querySelectorAll("section.docx>ol")) out.append(notes);
    return out;
  }
  const mammoth = (await import("mammoth")).default;
  // no navegador o mammoth quer `arrayBuffer`; no Node (testes), `buffer`
  const data = bytes.slice();
  const input = typeof process !== "undefined" && process.versions?.node ? { buffer: data as unknown as Buffer } : { arrayBuffer: data.buffer };
  return parse((await mammoth.convertToHtml(input)).value);
}

export async function fromMarkdown(text: string, images?: import("../mdexport").ExportImages): Promise<HTMLElement> {
  const { Marked } = await import("marked");
  const { embedImages } = await import("../mdexport");
  const md = new Marked({ gfm: true });
  const tokens = md.lexer(text); // sem as extensões: equações e Mermaid seguem como texto e código
  if (images) await embedImages(tokens, md, images);
  return parse(md.parser(tokens) as string);
}
