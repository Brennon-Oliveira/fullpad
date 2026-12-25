import { syntaxTree } from "@codemirror/language";
import { type EditorState, type Extension, type Range, StateField } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { ImageWidget, drawable } from "./imagepreview";
import { makeMathField } from "./mathpreview";
import { makeTableField } from "./tablepreview";
import { cachedMermaid, isMermaidInfo, renderMermaid } from "./mermaid/render";

/** Acima disso o preview desliga para não pesar. */
export const MAX_PREVIEW_CHARS = 2_000_000;

class BulletWidget extends WidgetType {
  eq(other: WidgetType) {
    return other instanceof BulletWidget;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-bullet";
    el.textContent = "•";
    return el;
  }
}

class HrWidget extends WidgetType {
  eq(other: WidgetType) {
    return other instanceof HrWidget;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-hr";
    return el;
  }
}

class CheckWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(other: WidgetType) {
    return other instanceof CheckWidget && other.checked === this.checked;
  }
  toDOM(view: EditorView) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    box.className = "cm-md-check";
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      if (view.state.readOnly) return; // aba só de leitura: a caixa não troca o texto
      const pos = view.posAtDOM(box); // início de `[ ]`
      const inner = view.state.sliceDoc(pos + 1, pos + 2);
      view.dispatch({ changes: { from: pos + 1, to: pos + 2, insert: inner === " " ? "x" : " " } });
    });
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

/** Copia `text` para a área de transferência; com a API recusada, cai no `execCommand`. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

const ICON_COPY =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h.5"/></svg>';
const ICON_OK =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg>';

/** Botão "copiar" do código: `block` no canto de cima à direita do bloco, `inline` logo acima do trecho. */
class CopyWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly kind: "block" | "inline",
  ) {
    super();
  }
  eq(other: WidgetType) {
    return other instanceof CopyWidget && other.text === this.text && other.kind === this.kind;
  }
  toDOM() {
    const wrap = document.createElement("span");
    wrap.className = `cm-md-copywrap ${this.kind}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cm-md-copy";
    btn.innerHTML = ICON_COPY; // constante do app, sem texto de fora
    btn.title = "Copiar o código";
    btn.setAttribute("aria-label", "Copiar o código");
    // não deixa o clique levar o cursor nem tirar o foco do editor
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void copyText(this.text).then((ok) => {
        btn.innerHTML = ok ? ICON_OK : ICON_COPY;
        btn.title = ok ? "Copiado" : "Não foi possível copiar";
        btn.classList.toggle("done", ok);
        setTimeout(() => {
          btn.innerHTML = ICON_COPY;
          btn.title = "Copiar o código";
          btn.classList.remove("done");
        }, 1500);
      });
    });
    wrap.append(btn);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

/** O texto de um bloco de código (cercado ou indentado), sem as cercas. */
export function codeBlockText(state: EditorState, node: SyntaxNode): string {
  if (node.name === "CodeBlock") {
    // indentado: cada linha leva 4 espaços (ou um tab) de recuo, que não fazem parte do código
    return state
      .sliceDoc(node.from, node.to)
      .split("\n")
      .map((l) => l.replace(/^( {4}|\t)/, ""))
      .join("\n");
  }
  return node
    .getChildren("CodeText")
    .map((t) => state.sliceDoc(t.from, t.to))
    .join("\n");
}

type SyntaxNode = ReturnType<typeof syntaxTree>["topNode"];

/** Um bloco ```mermaid fechado: as linhas inteiras dele e o código do diagrama. */
export interface MermaidBlock {
  from: number;
  to: number;
  code: string;
}

/** O bloco de código `node` é um diagrama Mermaid (fechado e com texto)? Bloco ainda aberto fica como código. */
export function mermaidAt(state: EditorState, node: SyntaxNode): MermaidBlock | null {
  if (node.name !== "FencedCode") return null;
  const info = node.getChild("CodeInfo");
  if (!info || !isMermaidInfo(state.sliceDoc(info.from, info.to))) return null;
  if (node.getChildren("CodeMark").length < 2) return null; // sem a cerca de fechar
  const text = node.getChild("CodeText");
  const code = text ? state.sliceDoc(text.from, text.to) : "";
  if (!code.trim()) return null;
  return { from: state.doc.lineAt(node.from).from, to: state.doc.lineAt(node.to).to, code };
}

class MermaidWidget extends WidgetType {
  constructor(
    readonly code: string,
    readonly dark: boolean,
  ) {
    super();
  }
  eq(other: WidgetType) {
    return other instanceof MermaidWidget && other.code === this.code && other.dark === this.dark;
  }
  get estimatedHeight() {
    return 160;
  }
  toDOM(view: EditorView) {
    const el = document.createElement("div");
    el.className = "cm-md-mermaid";
    const paint = (r: ReturnType<typeof cachedMermaid>) => {
      if (!r) return;
      el.classList.remove("loading");
      if (r.ok) {
        el.classList.remove("err");
        el.innerHTML = r.svg; // já passou pelo modo estrito do Mermaid (sem scripts nem HTML solto)
      } else {
        el.classList.add("err");
        el.textContent = `Erro no diagrama: ${r.error}`;
        el.title = "Clique para editar o código";
      }
    };
    const hit = cachedMermaid(this.code, this.dark);
    if (hit) paint(hit);
    else {
      el.classList.add("loading");
      el.textContent = "Desenhando o diagrama…";
      void renderMermaid(this.code, this.dark).then((r) => {
        paint(r);
        view.requestMeasure(); // a altura mudou: o CodeMirror precisa medir de novo
      });
    }
    return el;
  }
  ignoreEvent() {
    return false; // clicar no diagrama põe o cursor ali e mostra o código para editar
  }
}

/**
 * Blocos ```mermaid viram o diagrama (widget de bloco). Com o cursor tocando o bloco, aparece o código,
 * como o resto do live preview. Precisa ser um campo de estado: decoração que troca linhas inteiras não
 * pode vir de um plugin de visão. O documento nunca é alterado.
 */
function makeMermaidField(fixed: boolean) {
  const build = (state: EditorState): DecorationSet => {
    if (state.doc.length > MAX_PREVIEW_CHARS) return Decoration.none;
    const sel = fixed ? [] : state.selection.ranges;
    const dark = state.facet(EditorView.darkTheme);
    const out: Range<Decoration>[] = [];
    syntaxTree(state).iterate({
      enter(node) {
        if (node.name !== "FencedCode") return;
        const b = mermaidAt(state, node.node);
        if (b && !sel.some((r) => r.from <= b.to && r.to >= b.from)) {
          out.push(Decoration.replace({ widget: new MermaidWidget(b.code, dark), block: true }).range(b.from, b.to));
        }
        return false;
      },
    });
    return Decoration.set(out, true);
  };
  const field = StateField.define<DecorationSet>({
    create: build,
    update(value, tr) {
      if (tr.docChanged || (!fixed && tr.selection) || tr.reconfigured || syntaxTree(tr.startState) !== syntaxTree(tr.state)) {
        return build(tr.state);
      }
      return value;
    },
    provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((v) => v.state.field(f))],
  });
  return field;
}

const mermaidField = makeMermaidField(false);
const fixedMermaidField = makeMermaidField(true);
const mathField = makeMathField(false, MAX_PREVIEW_CHARS);
const fixedMathField = makeMathField(true, MAX_PREVIEW_CHARS);
const tableField = makeTableField(false, MAX_PREVIEW_CHARS);
const fixedTableField = makeTableField(true, MAX_PREVIEW_CHARS);

export interface Built {
  all: DecorationSet;
  /** Só os trechos escondidos: o cursor pula por cima deles. */
  atomic: DecorationSet;
}

/**
 * Regra de revelação:
 *  - inline (`**x**`, `` `x` ``, `[a](b)`): sintaxe aparece quando a seleção toca o nó;
 *  - marcadores de bloco (`#`, `>`, `-`, `---`): aparecem quando a seleção toca a linha;
 *  - checkbox: vira widget, exceto se o cursor estiver dentro de `[ ]`.
 * O documento nunca é alterado; tudo aqui é só decoração.
 */
export function buildPreview(
  state: EditorState,
  ranges: readonly { from: number; to: number }[],
  selection: readonly { from: number; to: number }[] = state.selection.ranges,
): Built {
  const all: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  const doc = state.doc;
  const sel = selection;
  const touches = (from: number, to: number) => sel.some((r) => r.from <= to && r.to >= from);
  const inside = (from: number, to: number) => sel.some((r) => r.from < to && r.to > from);
  const lineTouched = (pos: number) => {
    const l = doc.lineAt(pos);
    return touches(l.from, l.to);
  };
  const spaceEnd = (pos: number) => (doc.sliceString(pos, pos + 1) === " " ? pos + 1 : pos);
  const hiddenAt = new Set<number>();
  const hide = (from: number, to: number, widget?: WidgetType) => {
    if (to <= from || hiddenAt.has(from)) return;
    if (doc.lineAt(from).number !== doc.lineAt(to).number) return;
    hiddenAt.add(from);
    const deco = Decoration.replace(widget ? { widget } : {});
    all.push(deco.range(from, to));
    atomic.push(deco.range(from, to));
  };
  const lineDeco = (pos: number, cls: string) => {
    all.push(Decoration.line({ class: cls }).range(doc.lineAt(pos).from));
  };
  const quoteLines = new Set<number>();

  for (const { from, to } of ranges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name;
        const h = /^ATXHeading([1-6])$/.exec(name);
        if (h) {
          lineDeco(node.from, `cm-md-h cm-md-h${h[1]}`);
          return;
        }
        switch (name) {
          case "HeaderMark":
            if (/^ATXHeading/.test(node.node.parent?.name ?? "") && !lineTouched(node.from)) {
              hide(node.from, spaceEnd(node.to));
            }
            return;
          case "InlineCode": {
            all.push(Decoration.mark({ class: "cm-md-code" }).range(node.from, node.to));
            const marks = node.node.getChildren("CodeMark");
            if (marks.length >= 2) {
              const code = doc.sliceString(marks[0].to, marks[marks.length - 1].from).trim();
              if (code) {
                all.push(
                  // no fim do texto, antes da crase de fechar: assim fica dentro do trecho e o hover o alcança
                  Decoration.widget({ widget: new CopyWidget(code, "inline"), side: -1 }).range(marks[marks.length - 1].from),
                );
              }
            }
            if (!touches(node.from, node.to)) {
              for (const m of node.node.getChildren("CodeMark")) hide(m.from, m.to);
            }
            return false;
          }
          case "EmphasisMark":
          case "StrikethroughMark": {
            const p = node.node.parent;
            if (p && !touches(p.from, p.to)) hide(node.from, node.to);
            return;
          }
          case "Link": {
            all.push(Decoration.mark({ class: "cm-md-link" }).range(node.from, node.to));
            if (node.node.getChild("URL") && !touches(node.from, node.to)) {
              const marks = node.node.getChildren("LinkMark");
              if (marks.length >= 2) {
                hide(marks[0].from, marks[0].to);
                hide(marks[1].from, node.to);
              }
            }
            return;
          }
          case "Image": {
            // `![alt](caminho)` local vira a imagem; com o cursor tocando, aparece o código. Remota ou sem caminho: texto.
            const url = node.node.getChild("URL");
            const marks = node.node.getChildren("LinkMark");
            if (!url || marks.length < 2 || touches(node.from, node.to)) return false;
            const src = doc.sliceString(url.from, url.to);
            if (!drawable(src)) return false;
            hide(node.from, node.to, new ImageWidget(src, doc.sliceString(marks[0].to, marks[1].from), node.to - node.from));
            return false;
          }
          case "QuoteMark": {
            const line = doc.lineAt(node.from);
            if (!quoteLines.has(line.from)) {
              quoteLines.add(line.from);
              lineDeco(node.from, "cm-md-quote");
            }
            if (!lineTouched(node.from)) hide(node.from, spaceEnd(node.to));
            return;
          }
          case "ListMark": {
            const item = node.node.parent;
            const kind = item?.parent?.name;
            if (kind === "BulletList") {
              if (!lineTouched(node.from)) {
                if (item?.getChild("Task")) hide(node.from, spaceEnd(node.to));
                else hide(node.from, node.to, new BulletWidget());
              }
            } else {
              all.push(Decoration.mark({ class: "cm-md-olmark" }).range(node.from, node.to));
            }
            return;
          }
          case "TaskMarker": {
            const checked = doc.sliceString(node.from + 1, node.from + 2) !== " ";
            if (checked) lineDeco(node.from, "cm-md-done");
            if (!inside(node.from, node.to)) hide(node.from, node.to, new CheckWidget(checked));
            return;
          }
          case "HorizontalRule":
            if (!lineTouched(node.from)) hide(node.from, node.to, new HrWidget());
            return;
          case "FencedCode":
          case "CodeBlock": {
            const mb = mermaidAt(state, node.node);
            if (mb && !touches(mb.from, mb.to)) return false; // o campo de estado troca o bloco pelo diagrama
            const first = doc.lineAt(node.from).number;
            const last = doc.lineAt(node.to).number;
            for (let n = first; n <= last; n++) {
              const cls =
                "cm-md-codeblock" + (n === first ? " cm-md-codefirst" : "") + (n === last ? " cm-md-codelast" : "");
              all.push(Decoration.line({ class: cls }).range(doc.line(n).from));
            }
            const code = codeBlockText(state, node.node);
            if (code) {
              all.push(
                Decoration.widget({ widget: new CopyWidget(code, "block"), side: 1 }).range(
                  doc.line(first).to,
                ),
              );
            }
            if (name === "FencedCode") {
              for (const m of [...node.node.getChildren("CodeMark"), ...node.node.getChildren("CodeInfo")]) {
                all.push(Decoration.mark({ class: "cm-md-fence" }).range(m.from, m.to));
              }
            }
            return false;
          }
        }
      },
    });
  }
  return { all: Decoration.set(all, true), atomic: Decoration.set(atomic, true) };
}

/**
 * `fixed`: visão só de leitura (painel ao lado do código). Não há cursor para revelar a sintaxe, então
 * tudo fica renderizado o tempo todo.
 */
function makePlugin(fixed: boolean) {
  return ViewPlugin.fromClass(
  class {
    all: DecorationSet = Decoration.none;
    atomic: DecorationSet = Decoration.none;
    constructor(view: EditorView) {
      this.rebuild(view);
    }
    update(u: ViewUpdate) {
      if (
        u.docChanged ||
        u.viewportChanged ||
        (u.selectionSet && !fixed) ||
        syntaxTree(u.startState) !== syntaxTree(u.state)
      ) {
        this.rebuild(u.view);
      }
    }
    rebuild(view: EditorView) {
      if (view.state.doc.length > MAX_PREVIEW_CHARS) {
        this.all = this.atomic = Decoration.none;
        return;
      }
      const b = buildPreview(view.state, view.visibleRanges, fixed ? [] : undefined);
      this.all = b.all;
      this.atomic = b.atomic;
    }
  },
  {
    decorations: (v) => v.all,
    provide: (p) =>
      EditorView.atomicRanges.of((view) => view.plugin(p)?.atomic ?? Decoration.none),
  },
  );
}

const previewPlugin = makePlugin(false);
const fixedPlugin = makePlugin(true);

/**
 * O botão do bloco só aparece com o mouse sobre o bloco. O CSS só enxerga uma linha de cada vez,
 * então aqui se acha a primeira linha do bloco sob o ponteiro e se marca nela `cm-md-hoverblock`.
 */
const hoverBlock = EditorView.domEventHandlers({
  mousemove(e, view) {
    const mark = (first: Element | null) => {
      for (const el of view.dom.querySelectorAll(".cm-md-hoverblock")) if (el !== first) el.classList.remove("cm-md-hoverblock");
      first?.classList.add("cm-md-hoverblock");
    };
    let line = (e.target as Element | null)?.closest?.(".cm-line.cm-md-codeblock") ?? null;
    while (line && !line.classList.contains("cm-md-codefirst")) line = line.previousElementSibling;
    mark(line);
  },
  mouseleave(_e, view) {
    for (const el of view.dom.querySelectorAll(".cm-md-hoverblock")) el.classList.remove("cm-md-hoverblock");
  },
});

export function livePreview(opts: { fixed?: boolean } = {}): Extension {
  return [
    opts.fixed ? fixedPlugin : previewPlugin,
    opts.fixed ? fixedMermaidField : mermaidField,
    opts.fixed ? fixedMathField : mathField,
    opts.fixed ? fixedTableField : tableField,
    hoverBlock,
    EditorView.editorAttributes.of({ class: "cm-preview" }),
  ];
}
