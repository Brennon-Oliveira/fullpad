// Visão de um arquivo HTML ao lado do código: o Rust limpa a página e ela aparece num <iframe> SEM
// `allow-scripts` (com `allow-same-origin` só para o app escutar cliques e teclas lá dentro). Mesmo
// contrato dos painéis de diagrama (`show`/`update`/`setCursor`/`hide`).

import { type HtmlView, api } from "../api";
import { showMenuAt } from "../popup";
import { attachFrameHandlers } from "../reader/epubdoc";
import { buildPage, noticeText } from "./doc";

const DEBOUNCE_MS = 400;

export interface HtmlHooks {
  /** Pasta do arquivo da aba mostrada (`null`: nota que nunca foi salva). */
  base(): string | null;
}

export function createHtmlPanel(host: HTMLElement, hooks: HtmlHooks) {
  const bar = document.createElement("div");
  bar.className = "web-notice";
  const frame = document.createElement("iframe");
  frame.className = "web-frame";
  frame.title = "Visão do HTML (sem scripts)";
  frame.setAttribute("sandbox", "allow-same-origin"); // nunca allow-scripts: nada do arquivo executa
  const message = document.createElement("div");
  message.className = "web-message";
  host.replaceChildren(bar, frame, message);

  let lastText: string | null = null;
  let seq = 0;
  let timer: number | undefined;
  let detach: (() => void) | null = null;
  let keepScroll = false;

  /** Teclas dentro da página valem como da janela (atalhos, zoom). */
  function forwardKey(e: KeyboardEvent) {
    const copy = new KeyboardEvent("keydown", { key: e.key, code: e.code, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true });
    window.dispatchEvent(copy);
    if (copy.defaultPrevented) e.preventDefault();
  }

  function wire(doc: Document) {
    // o endereço de verdade fica à vista, qualquer que seja o texto do link
    for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
      const href = a.getAttribute("href")!;
      if (!href.startsWith("#")) a.setAttribute("title", href);
    }
    detach = attachFrameHandlers(doc, {
      link(l) {
        if (l.kind === "anchor") (doc.getElementById(l.id) ?? doc.getElementsByName(l.id)[0])?.scrollIntoView();
        else if (l.kind === "external") void api.openUrl(l.url).catch((e) => console.error("não abriu o link", e));
      },
      zoomWheel: (deltaY) => window.dispatchEvent(new WheelEvent("wheel", { deltaY, ctrlKey: true, bubbles: true, cancelable: true })),
      key: forwardKey,
      focus: () => frame.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })),
      scrolled: () => {},
      context(x, y) {
        const text = doc.getSelection()?.toString() ?? "";
        const r = frame.getBoundingClientRect();
        showMenuAt(r.left + x, r.top + y, [{ label: "Copiar", shortcut: "Ctrl+C", disabled: !text, action: () => void navigator.clipboard.writeText(text) }]);
      },
    });
  }

  function put(view: HtmlView) {
    const top = keepScroll ? (frame.contentDocument?.documentElement.scrollTop ?? 0) : 0;
    keepScroll = true;
    detach?.();
    detach = null;
    frame.onload = () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      detach?.();
      wire(doc);
      doc.documentElement.scrollTop = top;
    };
    frame.srcdoc = buildPage(view);
    bar.textContent = noticeText(view);
  }

  async function render(text: string) {
    const my = ++seq;
    try {
      const view = await api.htmlPreview(text, hooks.base());
      if (my !== seq) return;
      host.classList.remove("failed");
      put(view);
    } catch (e) {
      if (my !== seq) return;
      host.classList.add("failed");
      message.textContent = String(e);
    }
  }

  return {
    show(text: string, resetView: boolean, _rev = 0) {
      host.classList.add("on", "web");
      if (resetView) keepScroll = false;
      else if (text === lastText) return;
      lastText = text;
      window.clearTimeout(timer);
      void render(text);
    },
    update(text: string, _rev = 0) {
      if (text === lastText) return;
      lastText = text;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void render(text), DEBOUNCE_MS);
    },
    /** Sem ligação entre o cursor e os elementos da página. */
    setCursor(_offset: number | null, _rev: number) {},
    hide() {
      window.clearTimeout(timer);
      seq++;
      lastText = null;
      keepScroll = false;
      detach?.();
      detach = null;
      frame.srcdoc = "";
      host.classList.remove("on", "web", "failed");
    },
  };
}
