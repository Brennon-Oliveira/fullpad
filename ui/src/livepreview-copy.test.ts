import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { buildPreview } from "./livepreview";

function widgets(doc: string): { at: number; cls: string; text: string }[] {
  const state = EditorState.create({ doc, selection: { anchor: 0 }, extensions: [markdown({ base: markdownLanguage })] });
  const out: { at: number; cls: string; text: string }[] = [];
  const it = buildPreview(state, [{ from: 0, to: doc.length }], []).all.iter();
  for (; it.value; it.next()) {
    const w = (it.value.spec as { widget?: { kind?: string; text?: string } }).widget;
    if (w?.kind) out.push({ at: it.from, cls: w.kind, text: w.text ?? "" });
  }
  return out;
}

describe("botão de copiar código", () => {
  it("bloco cercado: um botão no fim da primeira linha com o código inteiro", () => {
    const doc = "```js\nconst a = 1;\nconst b = 2;\n```\n";
    expect(widgets(doc)).toEqual([{ at: 5, cls: "block", text: "const a = 1;\nconst b = 2;" }]);
  });
  it("bloco indentado também tem botão", () => {
    const w = widgets("texto\n\n    linha 1\n    linha 2\n");
    expect(w).toHaveLength(1);
    expect(w[0].text).toBe("linha 1\nlinha 2");
  });
  it("código em linha: o botão copia só o trecho, sem as crases", () => {
    const w = widgets("veja `npm run dev` agora");
    expect(w).toEqual([{ at: 17, cls: "inline", text: "npm run dev" }]);
  });
  it("bloco vazio não ganha botão", () => {
    expect(widgets("```\n```\n")).toEqual([]);
  });
});
