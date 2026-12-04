// Desenho de um DOCX fora da tela e o documento que vai no <iframe>. Sem o iframe em si (isso é
// `docxview.ts`): só funções que dá para testar. Carregado só ao clicar em "Carregar".
//
// O arquivo é entrada não confiável. Três barreiras: a biblioteca desenha num documento solto, o
// resultado é limpo aqui e o iframe não roda scripts e tem CSP sem rede.

import { parseAsync, renderDocument } from "docx-preview";
import JSZip from "jszip";
import { CSP } from "./epubdoc";

export interface Heading {
  label: string;
  /** 0 para "Título 1". */
  depth: number;
  /** `id` do parágrafo no documento. */
  id: string;
}

export interface DocxDoc {
  /** Estilos e páginas, já limpos. */
  head: string;
  body: string;
  headings: Heading[];
}

const OPTIONS = {
  // as marcas de quebra que o Word grava são o que há de paginação
  ignoreLastRenderedPageBreak: false,
  // altChunk é HTML cru num iframe: um DOCX malicioso rodaria script
  renderAltChunks: false,
  // imagens em `data:` (a CSP do iframe não aceita `blob:`)
  useBase64URL: true,
  // fontes embutidas junto de `useBase64URL` não terminam de carregar: valem as do sistema
  ignoreFonts: true,
};

const DROP = "script,iframe,frame,object,embed,link,meta,base,form,input,button,textarea,select";
const SAFE_LINK = /^(https?:|mailto:|#)/i;

/** Tira tudo que poderia executar, navegar ou buscar algo fora do arquivo. */
export function sanitize(root: Element): void {
  for (const e of root.querySelectorAll(DROP)) e.remove();
  for (const e of root.querySelectorAll("*")) {
    for (const a of [...e.attributes]) {
      const name = a.name.toLowerCase();
      const value = a.value.trim();
      const link = name === "href" || name === "xlink:href";
      if (name.startsWith("on") || name === "srcdoc" || name === "srcset" || name === "target") e.removeAttribute(a.name);
      else if (link && e.localName === "a") {
        if (!SAFE_LINK.test(value)) e.removeAttribute(a.name);
      } else if ((link || name === "src") && !/^data:image\//i.test(value)) e.removeAttribute(a.name);
    }
  }
  // um "</style>" vindo do arquivo fecharia o bloco ao serializar e viraria marcação
  for (const s of root.querySelectorAll("style")) s.textContent = (s.textContent ?? "").replace(/<\//g, "<\\/");
}

/** Mesma regra da biblioteca para o nome da classe de um estilo. */
const styleClass = (id: string) => `docx_${id.replace(/[ .]+/g, "-").replace(/&+/g, "and").toLowerCase()}`;

/** Parágrafos com estilo de título (o nome do estilo é `heading N`, seja qual for o idioma do Word). */
export function findHeadings(root: Element, styles: { id?: string; name?: string | null }[]): Heading[] {
  const levels = new Map<string, number>();
  for (const s of styles) {
    const m = /^heading ?([1-6])$/i.exec(s.name ?? "");
    if (m && s.id) levels.set(styleClass(s.id), Number(m[1]) - 1);
  }
  const out: Heading[] = [];
  for (const p of root.querySelectorAll("p")) {
    const cls = [...p.classList].find((c) => levels.has(c));
    const label = p.textContent?.trim();
    if (!cls || !label) continue;
    const id = `fp-h${out.length}`;
    // âncora própria: o parágrafo pode já ter marcadores com `id` dentro dele
    p.setAttribute("data-fp-h", id);
    out.push({ label, depth: levels.get(cls)!, id });
  }
  return out;
}

export async function renderDocx(bytes: ArrayBuffer | Uint8Array): Promise<DocxDoc> {
  // pelo conteúdo, não pela extensão: `content.xml` é OpenDocument (ODT, OTT)
  const zip = await JSZip.loadAsync(bytes);
  if (zip.file("content.xml")) {
    const { renderOdt } = await import("./odtdoc");
    const odt = await renderOdt(zip);
    const box = document.implementation.createHTMLDocument("").body;
    box.innerHTML = odt.body;
    sanitize(box);
    return { ...odt, body: box.innerHTML };
  }
  const parsed = await parseAsync(bytes, OPTIONS);
  const det = document.implementation.createHTMLDocument("");
  const nodes: Node[] = await renderDocument(parsed, OPTIONS);
  for (const n of nodes) det.body.append(n);
  sanitize(det.body);
  const styles = (parsed as { stylesPart?: { styles?: { id?: string; name?: string }[] } }).stylesPart?.styles ?? [];
  const headings = findHeadings(det.body, styles);
  const head = [...det.body.querySelectorAll("style")].map((s) => (s.remove(), s.outerHTML)).join("");
  return { head, body: det.body.innerHTML, headings };
}

const APP_CSS = `html{background:#80838a}
body{margin:0;padding:16px 0;color:#000}
#fp-pages{display:flex;flex-direction:column;align-items:center;width:max-content;min-width:100%}
#fp-pages .docx-wrapper{background:transparent;padding:0;display:flex;flex-direction:column;align-items:center}
section.docx{background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.35);margin:0 0 16px;box-sizing:border-box;flex:none;display:flex;flex-direction:column}
section.docx>article{margin-bottom:auto}
::highlight(fp-find){background:#ffe066;color:#000}
::highlight(fp-find-current){background:#ff9632;color:#000}`;

export function buildDocxDocument(doc: DocxDoc): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">${doc.head}<style>${APP_CSS}</style></head><body><div id="fp-pages">${doc.body}</div></body></html>`;
}
