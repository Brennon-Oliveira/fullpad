// Visão de um DOCX: sumário ao lado e as páginas num <iframe> sem scripts. Só entra ao clicar em
// "Carregar". As unidades da posição, da busca e da citação são as páginas desenhadas.

import { api } from "../api";
import { buildDocxDocument, renderDocx } from "./docxdoc";
import { paginate } from "./docxpages";
import { createThumbs } from "./docxthumbs";
import { type EpubLink, attachFrameHandlers, fragmentToText } from "./epubdoc";
import type { Hit } from "./find";
import { applyHighlights, clearHighlights, revealRange, textRanges } from "./highlight";
import { type ReaderPos, clamp, wheelFactor } from "./pos";
import { sourceName } from "./quote";
import type { ReaderView, ViewHooks } from "./view";

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
/** O documento inteiro vai para a memória: acima disto não se abre. */
const MAX_BYTES = 100 * 1024 * 1024;
const CHUNK = 1024 * 1024;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

async function readAll(id: string, size: number): Promise<Uint8Array> {
  if (size > MAX_BYTES) throw "O documento é grande demais para abrir (mais de 100 MB).";
  const out = new Uint8Array(size);
  for (let at = 0; at < size; ) {
    const part = new Uint8Array(await api.readerRead(id, at, Math.min(CHUNK, size - at)));
    if (part.length === 0) throw "O arquivo mudou durante a leitura.";
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export async function openDocxView(host: HTMLElement, id: string, size: number, title: string, pos: ReaderPos, hooks: ViewHooks): Promise<ReaderView> {
  const bytes = await readAll(id, size);
  const content = await renderDocx(bytes).catch((e) => {
    console.error("docx", e);
    throw "O arquivo não é um DOCX válido ou usa algo que o Fullpad não entende.";
  });

  const root = el("div", "rd-epub");
  const toc = el("aside", "rd-toc");
  toc.hidden = true;
  const thumbs = createThumbs((page) => goTo(page));
  thumbs.el.hidden = host.clientWidth > 0 && host.clientWidth < 720;
  const main = el("div", "rd-epub-main");
  const bar = el("div", "rd-epub-bar");
  const side = (label: string, title: string, show: HTMLElement, other: HTMLElement) => {
    const b = el("button", "rd-tool", label);
    b.title = title;
    b.addEventListener("click", () => {
      show.hidden = !show.hidden;
      other.hidden = true;
      if (zoom === null) applyZoom(); // a largura disponível mudou
    });
    return b;
  };
  const toggle = side("☰ Sumário", "Mostrar ou esconder o sumário", toc, thumbs.el);
  toggle.disabled = content.headings.length === 0;
  bar.append(side("▤ Páginas", "Mostrar ou esconder as miniaturas das páginas", thumbs.el, toc), toggle, el("span", "rd-epub-title", "A paginação pode ser diferente da do Word"));
  const frame = el("iframe", "rd-epub-frame");
  frame.setAttribute("sandbox", "allow-same-origin"); // sem allow-scripts: nada do arquivo executa
  frame.title = title;
  main.append(bar, frame);
  root.append(thumbs.el, toc, main);
  host.replaceChildren(root);

  let disposed = false;
  let ready = false;
  let zoom = pos.zoom;
  let scale = zoom ?? 1;
  let posTimer = 0;
  let detach: (() => void) | null = null;
  let findState: { query: string; current: Hit | null } | null = null;
  /** O que pediram antes de o iframe carregar. */
  let wanted = { page: pos.page, frac: pos.frac };

  const doc = () => frame.contentDocument;
  const pages = () => Array.from(doc()?.querySelectorAll<HTMLElement>("section.docx") ?? []);
  let total = 1;

  /** Página que ocupa o terço de cima da tela, e o quanto dela já passou. */
  function place(): { page: number; frac: number } {
    if (!ready) return wanted;
    const limit = (doc()?.documentElement.clientHeight ?? 0) / 3;
    const all = pages();
    let i = 0;
    while (i + 1 < all.length && all[i + 1].getBoundingClientRect().top <= limit) i++;
    const r = all[i]?.getBoundingClientRect();
    return { page: i + 1, frac: r && r.height > 0 ? clamp(-r.top / r.height, 0, 1) : 0 };
  }

  const position = (): ReaderPos => ({ ...place(), zoom });

  function report() {
    if (!ready) return;
    const { page } = place();
    thumbs.mark(page);
    hooks.onView(page, total, scale, zoom === null);
    window.clearTimeout(posTimer);
    posTimer = window.setTimeout(() => !disposed && hooks.onPosition(position()), 300);
  }

  function goTo(page: number, frac = 0) {
    if (!ready) return void (wanted = { page, frac });
    const target = pages()[clamp(Math.floor(page) - 1, 0, total - 1)];
    const html = doc()?.documentElement;
    if (!target || !html) return;
    const r = target.getBoundingClientRect();
    html.scrollTop += r.top + frac * r.height;
    report();
  }

  /** Aplica o zoom (`null`: a página mais larga cabe no painel) sem sair do lugar. */
  function applyZoom() {
    const wrap = doc()?.getElementById("fp-pages");
    if (!ready || !wrap) return;
    const at = place();
    const widest = Math.max(1, ...pages().map((p) => p.offsetWidth));
    scale = clamp(zoom ?? ((frame.clientWidth - 40) / widest || 1), MIN_ZOOM, MAX_ZOOM);
    wrap.style.setProperty("zoom", String(scale));
    goTo(at.page, at.frac);
  }

  function setZoom(z: number | null) {
    zoom = z === null ? null : clamp(z, MIN_ZOOM, MAX_ZOOM);
    applyZoom();
  }
  const zoomBy = (factor: number) => setZoom(scale * factor);

  function applyFind(scroll: boolean) {
    const w = frame.contentWindow;
    const d = doc();
    if (!ready || !w || !d) return;
    if (!findState) return clearHighlights(w);
    const { query, current } = findState;
    const perPage = pages().map((p) => textRanges(p, query, d));
    const here = current ? (perPage[current.unit]?.[current.nth] ?? null) : null;
    applyHighlights(w, perPage.flat(), here);
    if (here && scroll) revealRange(here);
  }

  const anchor = (anchorId: string) => doc()?.getElementById(anchorId)?.scrollIntoView();

  function handle(l: EpubLink) {
    if (l.kind === "anchor") anchor(l.id);
    else if (l.kind === "external") void api.openUrl(l.url).catch((e) => console.error("não abriu o link", e));
  }

  function forwardKey(e: KeyboardEvent) {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === "KeyF") {
      e.preventDefault();
      hooks.onFind?.();
      return;
    }
    if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyC") {
      e.preventDefault();
      hooks.onQuote?.();
      return;
    }
    const copy = new KeyboardEvent("keydown", { key: e.key, code: e.code, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true });
    window.dispatchEvent(copy);
    if (copy.defaultPrevented) e.preventDefault();
  }

  for (const h of content.headings) {
    const b = el("button", "rd-toc-item", h.label);
    b.style.paddingLeft = `${12 + h.depth * 14}px`;
    b.title = h.label;
    b.addEventListener("click", () => doc()?.querySelector(`[data-fp-h="${h.id}"]`)?.scrollIntoView());
    toc.append(b);
  }

  frame.onload = () => {
    const d = doc();
    if (!d || disposed) return;
    paginate(d);
    ready = true;
    thumbs.build(content.head, pages());
    total = Math.max(1, pages().length);
    detach?.();
    detach = attachFrameHandlers(d, {
      link: handle,
      zoomWheel: (dy) => zoomBy(wheelFactor(dy)),
      key: forwardKey,
      focus: () => frame.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })),
      scrolled: report,
      context: (x, y) => {
        const r = frame.getBoundingClientRect();
        hooks.onContextMenu?.(r.left + x, r.top + y);
      },
    });
    const start = wanted;
    applyZoom();
    goTo(start.page, start.frac);
    applyFind(true);
  };
  frame.srcdoc = buildDocxDocument(content);

  return {
    get pages() {
      return total;
    },
    setZoom,
    zoomBy,
    goTo,
    position,
    resize() {
      if (zoom === null) applyZoom();
    },
    find: {
      get units() {
        return total;
      },
      textOf: async (i: number) => pages()[i]?.textContent ?? "",
      reveal(hit: Hit | null, query: string) {
        findState = { query, current: hit };
        applyFind(true);
      },
      clear() {
        findState = null;
        applyFind(false);
      },
    },
    selection() {
      const d = doc();
      const sel = d?.getSelection();
      if (!d || !sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
      const range = sel.getRangeAt(0);
      const text = fragmentToText(range.cloneContents());
      if (!text) return null;
      const all = pages();
      const pageOf = (n: Node) => all.findIndex((p) => p.contains(n)) + 1;
      const first = pageOf(range.startContainer);
      const last = pageOf(range.endContainer);
      const where = !first ? "" : last > first ? `pp. ${first}–${last}` : `p. ${first}`;
      return { text, source: sourceName(title), where };
    },
    copySelection() {
      doc()?.execCommand("copy");
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      window.clearTimeout(posTimer);
      detach?.();
      frame.onload = null;
      frame.srcdoc = "";
      thumbs.dispose();
      host.replaceChildren();
    },
  };
}
