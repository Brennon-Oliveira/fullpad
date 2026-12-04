// HTML semântico → markdown.

/** Grava uma imagem `data:` e devolve o destino do `![](…)`, ou `null` para ficar só o texto alternativo. */
export type SaveImage = (dataUri: string) => Promise<string | null>;

const escape = (s: string) => s.replace(/([\\`*_[\]<>])/g, "\\$1");
/** Começo de linha que viraria bloco. */
const escapeStart = (s: string) => s.replace(/^(\s*)([#+-]|\d+[.)])(?=\s)/, (_, space, mark) => `${space}${mark.length > 1 ? `${mark.slice(0, -1)}\\${mark.slice(-1)}` : `\\${mark}`}`);

/** Marca em volta do texto, deixando os espaços das pontas de fora (`**a **` não funciona). */
function wrap(text: string, mark: string): string {
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  return core ? `${before}${mark}${core}${mark}${after}` : text;
}

export async function toMarkdown(root: HTMLElement, saveImage: SaveImage): Promise<string> {
  async function inline(node: Node): Promise<string> {
    let out = "";
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) out += escape((child.nodeValue ?? "").replace(/\s+/g, " "));
      if (child.nodeType !== 1) continue;
      const e = child as HTMLElement;
      const tag = e.tagName;
      if (tag === "BR") out += "\\\n";
      else if (tag === "IMG") {
        const src = e.getAttribute("src");
        const target = src ? await saveImage(src) : null;
        const alt = escape(e.getAttribute("alt") ?? "");
        out += target ? `![${alt}](${target})` : alt;
      } else if (tag === "CODE") {
        const t = e.textContent ?? "";
        const tick = t.includes("`") ? "``" : "`";
        out += `${tick}${t}${tick}`;
      } else {
        let text = await inline(e);
        const style = e.style;
        if (tag === "STRONG" || tag === "B" || style.fontWeight === "bold") text = wrap(text, "**");
        if (tag === "EM" || tag === "I" || style.fontStyle === "italic") text = wrap(text, "*");
        if (tag === "S" || tag === "DEL" || style.textDecoration.includes("line-through")) text = wrap(text, "~~");
        const href = tag === "A" ? e.getAttribute("href") : null;
        out += href && !href.startsWith("#") ? `[${text}](${href.replace(/[ ()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)})` : text;
      }
    }
    return out;
  }

  async function cell(e: Element): Promise<string> {
    const parts = e.querySelector("p") ? await Promise.all(Array.from(e.querySelectorAll("p")).map(inline)) : [await inline(e)];
    return parts.map((p) => p.trim()).join("<br>").replace(/\|/g, "\\|").replace(/\\?\n/g, "<br>");
  }

  async function list(e: Element, indent: string): Promise<string> {
    const lines: string[] = [];
    let n = 1;
    for (const li of Array.from(e.children)) {
      const mark = e.tagName === "OL" ? `${n++}. ` : "- ";
      const own = li.cloneNode(true) as HTMLElement;
      own.querySelectorAll(":scope>ul,:scope>ol").forEach((l) => l.remove());
      const paragraphs = own.querySelector(":scope>p") ? Array.from(own.children) : [own];
      const text = (await Promise.all(paragraphs.map(inline))).join(" ").trim();
      lines.push(`${indent}${mark}${text}`);
      for (const sub of li.querySelectorAll(":scope>ul,:scope>ol")) lines.push(await list(sub, indent + " ".repeat(mark.length)));
    }
    return lines.join("\n");
  }

  async function blocks(node: Element): Promise<string[]> {
    const out: string[] = [];
    for (const e of Array.from(node.children) as HTMLElement[]) {
      const tag = e.tagName;
      const level = /^H([1-6])$/.exec(tag)?.[1];
      if (level) out.push(`${"#".repeat(Number(level))} ${(await inline(e)).trim()}`);
      else if (tag === "P") out.push(escapeStart((await inline(e)).trim()));
      else if (tag === "UL" || tag === "OL") out.push(await list(e, ""));
      else if (tag === "PRE") out.push(`\`\`\`\n${(e.textContent ?? "").replace(/\n$/, "")}\n\`\`\``);
      else if (tag === "BLOCKQUOTE") out.push((await blocks(e)).join("\n\n").replace(/^/gm, "> "));
      else if (tag === "HR") out.push("---");
      else if (tag === "TABLE") {
        const rows = await Promise.all(Array.from(e.querySelectorAll("tr")).map((tr) => Promise.all(Array.from(tr.children).map(cell))));
        const width = Math.max(1, ...rows.map((r) => r.length));
        const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
        if (rows.length) out.push([line(rows[0]), line(Array(width).fill("---")), ...rows.slice(1).map(line)].join("\n"));
      } else if (tag === "IMG" || tag === "A" || tag === "SPAN") {
        const holder = e.ownerDocument.createElement("p");
        holder.append(e.cloneNode(true));
        out.push((await inline(holder)).trim());
      } else out.push(...(await blocks(e)));
    }
    return out.filter(Boolean);
  }

  return `${(await blocks(root)).join("\n\n")}\n`;
}
