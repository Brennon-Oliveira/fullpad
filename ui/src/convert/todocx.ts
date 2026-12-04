import * as d from "docx";
import type { Block, Run } from "./model";

function children(runs: Run[]): d.ParagraphChild[] {
  return runs.map((r) => {
    if (r.br) return new d.TextRun({ break: 1 });
    if (r.image) return new d.ImageRun({ type: r.image.type, data: r.image.data, transformation: { width: r.image.width, height: r.image.height } });
    const text = new d.TextRun({ text: r.text ?? "", bold: r.bold, italics: r.italic, strike: r.strike, font: r.code ? "Consolas" : undefined, style: r.link ? "Hyperlink" : undefined });
    return r.link ? new d.ExternalHyperlink({ link: r.link, children: [text] }) : text;
  });
}

export async function toDocx(blocks: Block[]): Promise<Uint8Array> {
  let instance = 0; // cada lista numerada recomeça do 1
  let inOrdered = false;
  const body = blocks.map((b) => {
    if (b.type === "table") {
      inOrdered = false;
      const width = Math.max(1, ...b.rows.map((r) => r.length));
      return new d.Table({
        width: { size: 100, type: d.WidthType.PERCENTAGE },
        rows: (b.rows.length ? b.rows : [[]]).map((r) => new d.TableRow({ children: Array.from({ length: width }, (_, i) => new d.TableCell({ children: [new d.Paragraph({ children: children(r[i] ?? []) })] })) })),
      });
    }
    if (b.list?.ordered && !inOrdered) instance++;
    inOrdered = !!b.list && (b.list.ordered || (inOrdered && b.list.depth > 0));
    return new d.Paragraph({
      children: children(b.runs),
      heading: b.heading ? d.HeadingLevel[`HEADING_${b.heading as 1 | 2 | 3 | 4 | 5 | 6}`] : undefined,
      bullet: b.list && !b.list.ordered ? { level: b.list.depth } : undefined,
      numbering: b.list?.ordered ? { reference: "fp", level: b.list.depth, instance } : undefined,
      indent: b.quote ? { left: 720 } : undefined,
    });
  });
  const levels = Array.from({ length: 9 }, (_, level) => ({ level, format: d.LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: d.AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } }));
  const file = new d.Document({ numbering: { config: [{ reference: "fp", levels }] }, sections: [{ children: body }] });
  return new Uint8Array(await d.Packer.toArrayBuffer(file));
}
