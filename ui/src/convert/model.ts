// O HTML semântico como lista de blocos, para os escritores de DOCX e ODT.

export interface Run {
  text?: string;
  /** Quebra de linha. */
  br?: boolean;
  image?: { data: Uint8Array; type: "png" | "jpg" | "gif" | "bmp"; width: number; height: number };
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string;
}

export type Block =
  | { type: "paragraph"; runs: Run[]; heading?: number; list?: { ordered: boolean; depth: number }; quote?: boolean; code?: boolean }
  | { type: "table"; rows: Run[][][] };

const MAX_WIDTH = 600;

/** Dimensões pelo cabeçalho do arquivo (PNG, GIF, BMP, JPEG); sem achar, um tamanho padrão. */
function imageSize(b: Uint8Array, type: string): { width: number; height: number } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let size: [number, number] = [400, 300];
  if (type === "png" && b.length > 24) size = [v.getUint32(16), v.getUint32(20)];
  if (type === "gif" && b.length > 10) size = [v.getUint16(6, true), v.getUint16(8, true)];
  if (type === "bmp" && b.length > 26) size = [v.getInt32(18, true), Math.abs(v.getInt32(22, true))];
  if (type === "jpg") {
    for (let i = 2; i + 9 < b.length; ) {
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        size = [v.getUint16(i + 7), v.getUint16(i + 5)];
        break;
      }
      i += 2 + v.getUint16(i + 2);
    }
  }
  const [w, h] = size[0] > 0 && size[1] > 0 ? size : [400, 300];
  const k = Math.min(1, MAX_WIDTH / w);
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

export function dataBytes(uri: string): { data: Uint8Array; type: "png" | "jpg" | "gif" | "bmp" } | null {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.*)$/is.exec(uri);
  if (!m) return null;
  const data = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  const t = m[1].toLowerCase();
  return { data, type: t === "jpeg" ? "jpg" : (t as "png" | "jpg" | "gif" | "bmp") };
}

type Marks = Omit<Run, "text" | "br" | "image">;

function runs(node: Node, marks: Marks, out: Run[], pre = false): Run[] {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) {
      const text = child.nodeValue ?? "";
      if (!pre) out.push({ ...marks, text: text.replace(/\s+/g, " ") });
      else text.split("\n").forEach((line, i) => out.push(...(i ? [{ br: true }] : []), { ...marks, text: line }));
    }
    if (child.nodeType !== 1) continue;
    const e = child as HTMLElement;
    const tag = e.tagName;
    if (tag === "UL" || tag === "OL") continue; // sublista: vira outros blocos
    if (tag === "BR") out.push({ br: true });
    else if (tag === "IMG") {
      const img = dataBytes(e.getAttribute("src") ?? "");
      if (img) out.push({ image: { ...img, ...imageSize(img.data, img.type) } });
      else out.push({ ...marks, text: e.getAttribute("alt") ?? "" });
    } else {
      const next: Marks = { ...marks };
      if (tag === "STRONG" || tag === "B" || e.style.fontWeight === "bold") next.bold = true;
      if (tag === "EM" || tag === "I" || e.style.fontStyle === "italic") next.italic = true;
      if (tag === "S" || tag === "DEL" || e.style.textDecoration.includes("line-through")) next.strike = true;
      if (tag === "CODE") next.code = true;
      const href = tag === "A" ? e.getAttribute("href") : null;
      if (href && !href.startsWith("#")) next.link = href;
      runs(e, next, out, pre);
      if (tag === "P" && e.nextElementSibling) out.push({ br: true });
    }
  }
  return out;
}

export function toBlocks(root: Element): Block[] {
  const out: Block[] = [];
  function list(e: Element, depth: number) {
    for (const li of Array.from(e.children)) {
      out.push({ type: "paragraph", runs: runs(li, {}, []), list: { ordered: e.tagName === "OL", depth } });
      for (const sub of li.querySelectorAll(":scope>ul,:scope>ol")) list(sub, Math.min(8, depth + 1));
    }
  }
  function walk(node: Element, quote: boolean) {
    for (const e of Array.from(node.children) as HTMLElement[]) {
      const tag = e.tagName;
      const level = /^H([1-6])$/.exec(tag)?.[1];
      if (level) out.push({ type: "paragraph", runs: runs(e, {}, []), heading: Number(level) });
      else if (tag === "P") out.push({ type: "paragraph", runs: runs(e, {}, []), quote });
      else if (tag === "UL" || tag === "OL") list(e, 0);
      else if (tag === "PRE") out.push({ type: "paragraph", runs: runs(e, { code: true }, [], true), code: true });
      else if (tag === "BLOCKQUOTE") walk(e, true);
      else if (tag === "TABLE") out.push({ type: "table", rows: Array.from(e.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((c) => runs(c, {}, []))) });
      else if (tag === "IMG" || tag === "A" || tag === "SPAN") {
        const holder = e.ownerDocument.createElement("p");
        holder.append(e.cloneNode(true));
        out.push({ type: "paragraph", runs: runs(holder, {}, []), quote });
      } else walk(e, quote);
    }
  }
  walk(root, false);
  return out;
}
