// ODT e OTT (OpenDocument): leitor próprio, que gera a mesma estrutura do DOCX (`section.docx` com
// cabeçalho, corpo e rodapé) para o resto do leitor servir aos dois. Não há biblioteca permissiva
// madura para isso. Cobre texto, estilos, listas, tabelas, imagens, notas e cabeçalhos.
//
// O XML é entrada não confiável: os nós são criados um a um (texto nunca vira marcação), valores de
// CSS passam por uma lista de caracteres e o resultado ainda é limpo por `sanitize`.

import JSZip from "jszip";
import type { DocxDoc, Heading } from "./docxdoc";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp", svg: "image/svg+xml" };

const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
const all = (node: Document | Element, name: string) => Array.from(node.getElementsByTagName(name));
const kids = (node: Element, name?: string) => Array.from(node.children).filter((c) => !name || c.tagName === name);

const safe = (v: string | null) => (v && /^[\w .#%,'-]+$/.test(v) ? v : null);

const TEXT_PROPS = ["fo:font-size", "fo:font-weight", "fo:font-style", "fo:color", "fo:background-color", "fo:text-transform", "fo:font-variant"];
const PARA_PROPS = ["fo:text-align", "fo:text-indent", "fo:margin-top", "fo:margin-bottom", "fo:margin-left", "fo:margin-right", "fo:line-height", "fo:background-color"];

/** Declarações CSS de um `style:style` (sem a herança). */
function ownCss(style: Element): Record<string, string> {
  const css: Record<string, string> = {};
  const take = (el: Element, names: string[]) => {
    for (const n of names) {
      const v = safe(el.getAttribute(n));
      if (v) css[n.slice(3)] = v;
    }
  };
  for (const el of kids(style)) {
    if (el.tagName === "style:paragraph-properties") take(el, PARA_PROPS);
    if (el.tagName === "style:text-properties") {
      take(el, TEXT_PROPS);
      const font = safe(el.getAttribute("style:font-name") ?? el.getAttribute("fo:font-family"));
      if (font) css["font-family"] = `"${font.replace(/['"]/g, "").replace(/\d+$/, "")}"`;
      const lines: string[] = [];
      if ((el.getAttribute("style:text-underline-style") ?? "none") !== "none") lines.push("underline");
      if ((el.getAttribute("style:text-line-through-style") ?? "none") !== "none") lines.push("line-through");
      if (lines.length) css["text-decoration"] = lines.join(" ");
    }
    if (el.tagName === "style:table-column-properties") {
      const w = safe(el.getAttribute("style:column-width"));
      if (w) css.width = w;
    }
    if (el.tagName === "style:table-cell-properties") take(el, ["fo:background-color", "fo:padding"]);
  }
  return css;
}

export async function renderOdt(zip: JSZip): Promise<DocxDoc> {
  const content = parse(await zip.file("content.xml")!.async("string"));
  const styles = parse((await zip.file("styles.xml")?.async("string")) ?? "<x/>");

  const defined = new Map<string, Element>();
  for (const s of [...all(styles, "style:style"), ...all(content, "style:style")]) defined.set(s.getAttribute("style:name") ?? "", s);

  function cssOf(name: string | null, depth = 0): Record<string, string> {
    const s = name ? defined.get(name) : undefined;
    if (!s || depth > 20) return {};
    return { ...cssOf(s.getAttribute("style:parent-style-name"), depth + 1), ...ownCss(s) };
  }
  const breaksBefore = (name: string | null) => !!name && kids(defined.get(name) ?? content.documentElement, "style:paragraph-properties").some((p) => p.getAttribute("fo:break-before") === "page");

  const out = document.implementation.createHTMLDocument("");
  const make = (tag: string, styleName?: string | null) => {
    const e = out.createElement(tag);
    for (const [k, v] of Object.entries(cssOf(styleName ?? null))) e.style.setProperty(k, v);
    return e;
  };

  const images = new Map<string, string>();
  for (const path of Object.keys(zip.files)) {
    const mime = MIME[path.split(".").pop()!.toLowerCase()];
    if (mime && !zip.files[path].dir) images.set(path, `data:${mime};base64,${await zip.files[path].async("base64")}`);
  }

  const headings: Heading[] = [];
  const notes: HTMLElement[] = [];
  const ordered = new Set(
    [...all(styles, "text:list-style"), ...all(content, "text:list-style")].filter((l) => l.firstElementChild?.tagName === "text:list-level-style-number").map((l) => l.getAttribute("style:name")),
  );

  function inline(from: Element, into: HTMLElement) {
    for (const node of Array.from(from.childNodes)) {
      if (node.nodeType === 3) into.append(node.nodeValue ?? "");
      if (node.nodeType !== 1) continue;
      const el = node as Element;
      switch (el.tagName) {
        case "text:s":
          into.append(" ".repeat(Math.min(500, Number(el.getAttribute("text:c")) || 1)));
          break;
        case "text:tab":
          into.append("\t");
          break;
        case "text:line-break":
          into.append(out.createElement("br"));
          break;
        case "text:span": {
          const span = make("span", el.getAttribute("text:style-name"));
          inline(el, span);
          into.append(span);
          break;
        }
        case "text:a": {
          const a = out.createElement("a");
          a.setAttribute("href", el.getAttribute("xlink:href") ?? "");
          inline(el, a);
          into.append(a);
          break;
        }
        case "draw:frame": {
          const src = images.get((el.getElementsByTagName("draw:image")[0]?.getAttribute("xlink:href") ?? "").replace(/^\.\//, ""));
          if (src) {
            const img = out.createElement("img");
            img.src = src;
            img.style.width = safe(el.getAttribute("svg:width")) ?? "";
            img.style.height = safe(el.getAttribute("svg:height")) ?? "";
            img.style.maxWidth = "100%";
            into.append(img);
          } else for (const box of all(el, "draw:text-box")) block(box, into);
          break;
        }
        case "text:note": {
          const n = notes.length + 1;
          into.append(Object.assign(out.createElement("sup"), { textContent: String(n) }));
          const li = out.createElement("li");
          const body = el.getElementsByTagName("text:note-body")[0];
          if (body) block(body, li);
          notes.push(li);
          break;
        }
        case "office:annotation": // comentários ficam de fora
          break;
        default:
          inline(el, into);
      }
    }
  }

  function paragraph(el: Element, into: HTMLElement) {
    const p = make("p", el.getAttribute("text:style-name"));
    if (breaksBefore(el.getAttribute("text:style-name"))) p.dataset.fpBreak = "1";
    if (el.tagName === "text:h" && el.textContent?.trim()) {
      const id = `fp-h${headings.length}`;
      p.setAttribute("data-fp-h", id);
      headings.push({ label: el.textContent.trim(), depth: Math.max(0, (Number(el.getAttribute("text:outline-level")) || 1) - 1), id });
    }
    inline(el, p);
    into.append(p);
  }

  function block(from: Element, into: HTMLElement) {
    for (const el of kids(from)) {
      if (el.tagName === "text:p" || el.tagName === "text:h") paragraph(el, into);
      else if (el.tagName === "text:list") {
        const list = out.createElement(ordered.has(el.getAttribute("text:style-name")) ? "ol" : "ul");
        for (const item of kids(el)) block(item, list.appendChild(out.createElement("li")));
        into.append(list);
      } else if (el.tagName === "table:table") {
        const table = out.createElement("table");
        const cols = table.appendChild(out.createElement("colgroup"));
        for (const c of all(el, "table:table-column")) {
          const times = Math.min(200, Number(c.getAttribute("table:number-columns-repeated")) || 1);
          for (let i = 0; i < times; i++) cols.append(make("col", c.getAttribute("table:style-name")));
        }
        const body = table.appendChild(out.createElement("tbody"));
        for (const row of all(el, "table:table-row")) {
          const tr = body.appendChild(out.createElement("tr"));
          for (const cell of kids(row, "table:table-cell")) {
            const td = make("td", cell.getAttribute("table:style-name")) as HTMLTableCellElement;
            td.colSpan = Number(cell.getAttribute("table:number-columns-spanned")) || 1;
            td.rowSpan = Number(cell.getAttribute("table:number-rows-spanned")) || 1;
            block(cell, td);
            tr.append(td);
          }
        }
        into.append(table);
      } else if (el.tagName === "draw:frame") inline({ childNodes: [el] } as unknown as Element, into);
      else if (el.tagName !== "text:sequence-decls") block(el, into); // seções, sumário, etc.
    }
  }

  // a página mestra do primeiro estilo que pede uma; senão, a "Standard"
  const body = content.getElementsByTagName("office:text")[0];
  const wanted = body && kids(body).map((e) => defined.get(e.getAttribute("text:style-name") ?? "")?.getAttribute("style:master-page-name")).find(Boolean);
  const masters = all(styles, "style:master-page");
  const master = masters.find((m) => m.getAttribute("style:name") === wanted) ?? masters.find((m) => m.getAttribute("style:name") === "Standard") ?? masters[0];
  const layout = all(styles, "style:page-layout").find((l) => l.getAttribute("style:name") === master?.getAttribute("style:page-layout-name"));
  const props = layout?.getElementsByTagName("style:page-layout-properties")[0];
  const measure = (name: string, fallback: string) => safe(props?.getAttribute(name) ?? null) ?? fallback;

  function newPage(): HTMLElement {
    const section = out.createElement("section");
    section.className = "docx";
    section.style.width = measure("fo:page-width", "21cm");
    section.style.minHeight = measure("fo:page-height", "29.7cm");
    for (const side of ["top", "bottom", "left", "right"]) section.style.setProperty(`padding-${side}`, measure(`fo:margin-${side}`, measure("fo:margin", "2cm")));
    const header = master?.getElementsByTagName("style:header")[0];
    const footer = master?.getElementsByTagName("style:footer")[0];
    if (header) block(header, section.appendChild(out.createElement("header")));
    section.appendChild(out.createElement("article"));
    if (footer) block(footer, section.appendChild(out.createElement("footer")));
    return section;
  }

  const flow = out.createElement("div");
  if (body) block(body, flow);
  let page = out.body.appendChild(newPage());
  for (const child of Array.from(flow.children) as HTMLElement[]) {
    const article = page.querySelector(":scope>article")!;
    if (child.dataset.fpBreak && article.childElementCount > 0) page = out.body.appendChild(newPage());
    page.querySelector(":scope>article")!.append(child);
  }
  if (notes.length) page.appendChild(out.createElement("ol")).append(...notes);

  const css = `<style>section.docx{color:#000;position:relative;font:12pt "Times New Roman",serif}section.docx p{margin:0;min-height:1em;white-space:pre-wrap;overflow-wrap:break-word}section.docx table{border-collapse:collapse;width:100%}section.docx td{border:1px solid #000;vertical-align:top;padding:2px 4px}</style>`;
  return { head: css, body: out.body.innerHTML, headings };
}
