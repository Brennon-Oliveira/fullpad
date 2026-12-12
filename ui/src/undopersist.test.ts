// @vitest-environment jsdom
import { history, historyField, redo, undo, undoDepth } from "@codemirror/commands";
import { EditorState, type Transaction } from "@codemirror/state";
import { beforeEach, describe, expect, it } from "vitest";
import { createState } from "./editor";
import { restoreUndo, serializeUndo, setUndoPref, textHash, undoPref } from "./undopersist";

const run = (st: EditorState, cmd: (t: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean) => {
  let out = st;
  cmd({ state: st, dispatch: (tr) => (out = tr.state) });
  return out;
};

describe("histórico do desfazer guardado", () => {
  beforeEach(() => localStorage.clear());

  it("a escolha começa sem resposta e fica gravada", () => {
    expect(undoPref()).toBeNull();
    setUndoPref(true);
    expect(undoPref()).toBe(true);
    setUndoPref(false);
    expect(undoPref()).toBe(false);
  });

  it("sem passos, não há o que guardar", () => {
    expect(serializeUndo(EditorState.create({ doc: "x", extensions: [history()] }))).toBeNull();
    expect(serializeUndo(EditorState.create({ doc: "x" }))).toBeNull(); // sem o campo de histórico
  });

  it("volta igual numa aba nova e desfaz até o texto original", () => {
    let st = EditorState.create({ doc: "abc", extensions: [history()] });
    st = st.update({ changes: { from: 3, insert: "d" }, userEvent: "input.type" }).state;
    st = st.update({ changes: { from: 0, to: 1 }, userEvent: "delete" }).state;
    const saved = serializeUndo(st)!;
    expect(saved).not.toBeNull();

    const h = restoreUndo(saved, "bcd");
    expect(h).not.toBeNull();
    let back = createState("bcd", 3, () => {}, [], h);
    expect(undoDepth(back)).toBe(undoDepth(st));
    while (undoDepth(back) > 0) back = run(back, undo);
    expect(back.doc.toString()).toBe("abc");
    back = run(back, redo);
    expect(back.doc.toString()).not.toBe("abc");
  });

  it("não usa o histórico de outro texto", () => {
    let st = EditorState.create({ doc: "abc", extensions: [history()] });
    st = st.update({ changes: { from: 3, insert: "d" } }).state;
    const saved = serializeUndo(st)!;
    expect(restoreUndo(saved, "abcd")).not.toBeNull();
    expect(restoreUndo(saved, "abce")).toBeNull(); // mesmo tamanho, outro texto
    expect(restoreUndo(saved, "abc")).toBeNull();
    expect(restoreUndo("{lixo", "abcd")).toBeNull();
    expect(restoreUndo(JSON.stringify({ v: 2, len: 4, hash: textHash("abcd"), h: { done: [], undone: [] } }), "abcd")).toBeNull();
    expect(restoreUndo(null, "abcd")).toBeNull();
  });

  it("histórico estragado abre a aba sem ele", () => {
    const bad = { done: [{ changes: "não é um ChangeSet" }], undone: [] };
    const st = createState("abc", 1, () => {}, [], bad);
    expect(st.doc.toString()).toBe("abc");
    expect(undoDepth(st)).toBe(0);
  });

  it("acima do teto, tira primeiro o refazer e depois os passos mais antigos", () => {
    let st = EditorState.create({ doc: "", extensions: [history({ newGroupDelay: 0 })] });
    for (let i = 0; i < 60; i++) {
      st = st.update({ changes: { from: st.doc.length, insert: `linha ${i} ${"x".repeat(200)}\n` }, userEvent: "input.type" }).state;
    }
    st = run(st, undo);
    const full = serializeUndo(st)!;
    const max = Math.floor(full.length / 2);
    const cut = serializeUndo(st, max)!;
    expect(cut.length).toBeLessThanOrEqual(max);
    const h = JSON.parse(cut).h;
    expect(h.undone).toHaveLength(0);
    const doc = st.doc.toString();
    let back = createState(doc, 0, () => {}, [], restoreUndo(cut, doc));
    const steps = undoDepth(back);
    expect(steps).toBeGreaterThan(0);
    expect(steps).toBeLessThan(undoDepth(st));
    while (undoDepth(back) > 0) back = run(back, undo);
    // os passos que ficaram são os mais recentes: desfazê-los leva a um texto intermediário válido
    expect(doc.startsWith(back.doc.toString())).toBe(true);
    expect(back.doc.toString().length).toBeGreaterThan(0);
    expect(serializeUndo(st, 10)).toBeNull(); // nem um passo cabe
  });

  it("o campo serializado é o do CodeMirror", () => {
    let st = EditorState.create({ doc: "a", extensions: [history()] });
    st = st.update({ changes: { from: 1, insert: "b" } }).state;
    const h = restoreUndo(serializeUndo(st), "ab");
    expect(h).toEqual(st.toJSON({ history: historyField }).history);
  });
});
