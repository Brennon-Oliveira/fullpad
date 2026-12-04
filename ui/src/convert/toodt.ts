// ODT e OTT (modelo). Escritor próprio: um ZIP com `content.xml`, `styles.xml` e as imagens.

import JSZip from "jszip";
import type { Block, Run } from "./model";

const NS = [
  ["office", "office"],
  ["text", "text"],
  ["style", "style"],
  ["table", "table"],
  ["draw", "drawing"],
  ["fo", "xsl-fo-compatible"],
  ["svg", "svg-compatible"],
]
  .map(([n, v]) => `xmlns:${n}="urn:oasis:names:tc:opendocument:xmlns:${v}:1.0"`)
  .join(" ") + ' xmlns:xlink="http://www.w3.org/1999/xlink"';

// controles que o XML não aceita
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** No ODF, espaços repetidos e tabulação têm elementos próprios. */
const text = (s: string) => xml(s).replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`).replace(/\t/g, "<text:tab/>");

export async function toOdt(blocks: Block[], template = false): Promise<Uint8Array> {
  const mime = `application/vnd.oasis.opendocument.text${template ? "-template" : ""}`;
  const zip = new JSZip();
  zip.file("mimetype", mime, { compression: "STORE" });
  const pictures: [string, string][] = [];
  const textStyles = new Set<string>();

  function inline(runs: Run[]): string {
    return runs
      .map((r) => {
        if (r.br) return "<text:line-break/>";
        if (r.image) {
          const name = `Pictures/image${pictures.length + 1}.${r.image.type}`;
          zip.file(name, r.image.data);
          pictures.push([name, `image/${r.image.type === "jpg" ? "jpeg" : r.image.type}`]);
          const cm = (px: number) => `${((px * 2.54) / 96).toFixed(2)}cm`;
          return `<draw:frame text:anchor-type="as-char" svg:width="${cm(r.image.width)}" svg:height="${cm(r.image.height)}"><draw:image xlink:href="${name}" xlink:type="simple"/></draw:frame>`;
        }
        const key = `${r.bold ? "b" : ""}${r.italic ? "i" : ""}${r.strike ? "s" : ""}${r.code ? "c" : ""}`;
        let out = text(r.text ?? "");
        if (key) {
          textStyles.add(key);
          out = `<text:span text:style-name="S${key}">${out}</text:span>`;
        }
        return r.link ? `<text:a xlink:type="simple" xlink:href="${xml(r.link)}">${out}</text:a>` : out;
      })
      .join("");
  }

  let body = "";
  const open: boolean[] = []; // listas abertas (true: numerada)
  const closeTo = (depth: number) => {
    while (open.length > depth) {
      open.pop();
      body += "</text:list-item></text:list>";
    }
  };
  for (const b of blocks) {
    if (b.type === "paragraph" && b.list) {
      const { depth, ordered } = b.list;
      closeTo(depth + 1);
      if (open.length === depth + 1 && open[depth] !== ordered) closeTo(depth);
      if (open.length === depth + 1) body += "</text:list-item><text:list-item>";
      while (open.length < depth + 1) {
        open.push(ordered);
        body += `<text:list text:style-name="${ordered ? "LN" : "LB"}"><text:list-item>`;
      }
      body += `<text:p>${inline(b.runs)}</text:p>`;
      continue;
    }
    closeTo(0);
    if (b.type === "table") {
      const width = Math.max(1, ...b.rows.map((r) => r.length));
      const rows = b.rows.map((r) => `<table:table-row>${Array.from({ length: width }, (_, i) => `<table:table-cell table:style-name="Cell"><text:p>${inline(r[i] ?? [])}</text:p></table:table-cell>`).join("")}</table:table-row>`);
      body += `<table:table><table:table-column table:number-columns-repeated="${width}"/>${rows.join("")}</table:table>`;
    } else if (b.heading) body += `<text:h text:style-name="H${b.heading}" text:outline-level="${b.heading}">${inline(b.runs)}</text:h>`;
    else body += `<text:p text:style-name="${b.code ? "Code" : b.quote ? "Quote" : "Body"}">${inline(b.runs)}</text:p>`;
  }
  closeTo(0);

  const props: Record<string, string> = { b: 'fo:font-weight="bold"', i: 'fo:font-style="italic"', s: 'style:text-line-through-style="solid"', c: 'fo:font-family="Consolas"' };
  const spans = [...textStyles].map((k) => `<style:style style:name="S${k}" style:family="text"><style:text-properties ${[...k].map((c) => props[c]).join(" ")}/></style:style>`).join("");
  const paragraph = (name: string, para: string, txt = "") => `<style:style style:name="${name}" style:family="paragraph"><style:paragraph-properties ${para}/>${txt ? `<style:text-properties ${txt}/>` : ""}</style:style>`;
  const listStyle = (name: string, level: (i: number) => string) => `<text:list-style style:name="${name}">${Array.from({ length: 9 }, (_, i) => level(i + 1)).join("")}</text:list-style>`;
  const indent = (i: number) => `<style:list-level-properties text:space-before="${(i * 0.6).toFixed(1)}cm" text:min-label-width="0.6cm"/>`;
  const automatic = [
    paragraph("Body", 'fo:margin-bottom="0.25cm"'),
    paragraph("Quote", 'fo:margin-left="1.2cm" fo:margin-bottom="0.25cm"'),
    paragraph("Code", 'fo:margin-bottom="0.25cm" fo:background-color="#f2f2f2"', 'fo:font-family="Consolas"'),
    ...[18, 15, 13, 12, 12, 12].map((size, i) => paragraph(`H${i + 1}`, 'fo:margin-top="0.4cm" fo:margin-bottom="0.2cm"', `fo:font-size="${size}pt" fo:font-weight="bold"`)),
    '<style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:border="0.5pt solid #000000" fo:padding="0.1cm"/></style:style>',
    listStyle("LB", (i) => `<text:list-level-style-bullet text:level="${i}" text:bullet-char="•">${indent(i)}</text:list-level-style-bullet>`),
    listStyle("LN", (i) => `<text:list-level-style-number text:level="${i}" style:num-format="1" style:num-suffix=".">${indent(i)}</text:list-level-style-number>`),
    spans,
  ].join("");

  zip.file("content.xml", `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS} office:version="1.2"><office:automatic-styles>${automatic}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`);
  zip.file(
    "styles.xml",
    `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS} office:version="1.2"><office:automatic-styles><style:page-layout style:name="A4"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" fo:margin="2cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="A4"/></office:master-styles></office:document-styles>`,
  );
  const entry = (path: string, type: string) => `<manifest:file-entry manifest:full-path="${path}" manifest:media-type="${type}"/>`;
  zip.file(
    "META-INF/manifest.xml",
    `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">${entry("/", mime)}${entry("content.xml", "text/xml")}${entry("styles.xml", "text/xml")}${pictures.map(([p, t]) => entry(p, t)).join("")}</manifest:manifest>`,
  );
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
