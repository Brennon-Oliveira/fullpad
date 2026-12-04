// @vitest-environment jsdom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { fromDocument, fromMarkdown } from "./source";
import { toBlocks } from "./model";
import { toDocx } from "./todocx";
import { toMarkdown } from "./tomarkdown";
import { toOdt } from "./toodt";

const MD = `# Título

Texto com **negrito**, *itálico*, ~~riscado~~, \`código\` e [link](https://example.com).

- um
- dois
  - dentro

1. primeiro
2. segundo

| a | b |
| --- | --- |
| 1 | 2 |
`;

const back = async (root: HTMLElement) => toMarkdown(root, async () => null);

describe("conversões", () => {
  it("markdown → DOCX → markdown mantém a estrutura", async () => {
    const md = await back(await fromDocument(await toDocx(toBlocks(await fromMarkdown(MD)))));
    for (const piece of ["# Título", "**negrito**", "*itálico*", "~~riscado~~", "[link](https://example.com)", "- um", "1. primeiro", "| 1 | 2 |"]) expect(md).toContain(piece);
  });

  it("markdown → ODT → markdown mantém a estrutura", async () => {
    const md = await back(await fromDocument(await toOdt(toBlocks(await fromMarkdown(MD)))));
    for (const piece of ["# Título", "**negrito**", "*itálico*", "~~riscado~~", "[link](https://example.com)", "- um", "  - dentro", "1. primeiro", "| 1 | 2 |"]) expect(md).toContain(piece);
  });

  it("OTT sai como modelo e link perigoso não passa", async () => {
    const bytes = await toOdt(toBlocks(await fromMarkdown("[x](javascript:alert(1)) <script>1</script>")), true);
    const zip = await JSZip.loadAsync(bytes);
    expect(await zip.file("mimetype")!.async("string")).toBe("application/vnd.oasis.opendocument.text-template");
    expect(await zip.file("content.xml")!.async("string")).not.toMatch(/javascript:|<script/);
  });
});
