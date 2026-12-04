// Gera examples/example.docx. Rode na raiz: node examples/_gerar/docx.mjs (usa o `docx` de ui/).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const d = createRequire(new URL("../../ui/package.json", import.meta.url))("docx");
const P = (text, o = {}) => new d.Paragraph({ text, ...o });
const H = (text, level = 1) => P(text, { heading: d.HeadingLevel[`HEADING_${level}`] });
const quebra = () => new d.Paragraph({ children: [new d.PageBreak()] });
const pasta = new URL("../imagens/example/", import.meta.url);
const imagem = readFileSync(new URL(readdirSync(pasta)[0], pasta));
const celula = (t, o = {}) => new d.TableCell({ children: [P(t)], ...o });
const texto = "A estação registrou a pressão e a temperatura a cada turno, e a equipe comparou as leituras com o histórico do trimestre antes de liberar o relatório. ";

const doc = new d.Document({
  footnotes: { 1: { children: [P("As leituras são fictícias.")] } },
  sections: [
    {
      headers: { default: new d.Header({ children: [P("Estação Norte · relatório trimestral", { alignment: "right" })] }) },
      children: [
        H("Relatório da Estação Norte"),
        new d.Paragraph({ children: [new d.TextRun({ text: "Negrito, ", bold: true }), new d.TextRun({ text: "itálico, ", italics: true }), new d.TextRun({ text: "tachado e ", strike: true }), new d.TextRun({ text: "cor", color: "C00000" }), new d.FootnoteReferenceRun(1)] }),
        new d.Paragraph({ children: [new d.ExternalHyperlink({ link: "https://example.com", children: [new d.TextRun({ text: "Link externo", style: "Hyperlink" })] })] }),
        P(texto.repeat(4), { alignment: d.AlignmentType.JUSTIFIED }),
        H("Rotina", 2),
        ...["Abrir a válvula de amostra", "Anotar a leitura", "Fechar e lacrar"].map((t) => P(t, { bullet: { level: 0 } })),
        quebra(),
        H("Medições"),
        new d.Table({
          width: { size: 100, type: d.WidthType.PERCENTAGE },
          rows: [
            new d.TableRow({ children: [celula("Turno", { shading: { fill: "D9E2F3" } }), celula("Pressão", { shading: { fill: "D9E2F3" } }), celula("Temperatura", { shading: { fill: "D9E2F3" } })] }),
            new d.TableRow({ children: [celula("Manhã"), celula("2,4 bar"), celula("18 °C")] }),
            new d.TableRow({ children: [celula("Tarde"), celula("Sem leitura", { columnSpan: 2 })] }),
          ],
        }),
        new d.Paragraph({ children: [new d.ImageRun({ type: "png", data: imagem, transformation: { width: 320, height: 180 } })] }),
        P(texto.repeat(3)),
        quebra(),
        H("Conclusão"),
        H("Próximos passos", 2),
        P(texto.repeat(5)),
      ],
    },
  ],
});
writeFileSync(new URL("../example.docx", import.meta.url), await d.Packer.toBuffer(doc));
