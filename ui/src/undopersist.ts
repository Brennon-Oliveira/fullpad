/**
 * Histórico do desfazer que sobrevive a fechar o app (opção "Lembrar o desfazer ao fechar").
 *
 * O histórico é o do próprio CodeMirror (`historyField`, até 100 passos), serializado em JSON junto com o
 * tamanho e um hash do texto a que pertence. Ao abrir, ele só é usado se o texto da aba for exatamente
 * aquele: um histórico aplicado sobre outro texto estragaria o documento a cada Ctrl+Z.
 */
import { historyField } from "@codemirror/commands";
import type { EditorState } from "@codemirror/state";

/** Teto do histórico gravado por aba. Passou disso, saem os passos mais antigos. */
export const MAX_UNDO_BYTES = 5 * 1024 * 1024;

const KEY = "fullpad.persistUndo";

/** A escolha da pessoa: ligada, desligada ou ainda não perguntada (`null`, que vale como desligada). */
export function undoPref(): boolean | null {
  const v = localStorage.getItem(KEY);
  return v === "1" ? true : v === "0" ? false : null;
}

export function setUndoPref(on: boolean): void {
  localStorage.setItem(KEY, on ? "1" : "0");
}

/** FNV-1a de 32 bits sobre as unidades UTF-16: só para conferir que o texto é o mesmo. */
export function textHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

interface HistoryJson {
  done: unknown[];
  undone: unknown[];
}

interface Saved {
  v: 1;
  len: number;
  hash: string;
  h: HistoryJson;
}

const isHistory = (x: unknown): x is HistoryJson =>
  !!x && typeof x === "object" && Array.isArray((x as HistoryJson).done) && Array.isArray((x as HistoryJson).undone);

/**
 * O histórico do estado pronto para gravar, ou `null` quando não há nada a guardar (sem histórico ou sem
 * nenhum passo). Acima de `max`, tira primeiro o que dava para refazer e depois os passos mais antigos.
 */
export function serializeUndo(state: EditorState, max = MAX_UNDO_BYTES): string | null {
  const json = state.toJSON({ history: historyField }) as { history?: unknown };
  const h = json.history;
  if (!isHistory(h)) return null;
  const doc = state.doc.toString();
  const pack = (x: HistoryJson) => JSON.stringify({ v: 1, len: doc.length, hash: textHash(doc), h: x } satisfies Saved);
  const hasStep = (x: HistoryJson) => x.done.length > 0 || x.undone.length > 0;
  if (!hasStep(h)) return null;
  let out = pack(h);
  if (out.length <= max) return out;
  const cut: HistoryJson = { done: [...h.done], undone: [] };
  out = pack(cut);
  // corta em blocos de 10% para não reserializar a cada passo
  while (out.length > max && cut.done.length > 0) {
    cut.done.splice(0, Math.max(1, Math.ceil(cut.done.length / 10)));
    out = pack(cut);
  }
  return hasStep(cut) && out.length <= max ? out : null;
}

/** O histórico gravado, se ele pertence a `doc`; senão `null` (a aba abre sem desfazer anterior). */
export function restoreUndo(saved: string | null | undefined, doc: string): HistoryJson | null {
  if (!saved) return null;
  let x: Partial<Saved>;
  try {
    x = JSON.parse(saved) as Partial<Saved>;
  } catch {
    return null;
  }
  if (!x || x.v !== 1 || x.len !== doc.length || x.hash !== textHash(doc) || !isHistory(x.h)) return null;
  return x.h;
}
