// Visão de um SVG ao lado do código. O desenho entra só como `<img src="data:image/svg+xml,…">`: ali o
// navegador não executa scripts nem carrega nada de fora. Nunca inline, nunca em iframe, nunca `blob:`.

import { api } from "../api";
import { type Size, createPictureStage } from "../picture";

const DEBOUNCE_MS = 300;
const STEP = 1.2;

export const svgDataUrl = (text: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;

/** Tamanho em pixels de um comprimento absoluto do SVG (`%` e unidades relativas não servem). */
function length(v: string | null): number | null {
  const m = /^\s*([0-9]*\.?[0-9]+)\s*(px|pt|pc|mm|cm|in)?\s*$/.exec(v ?? "");
  if (!m) return null;
  const unit = { px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[(m[2] ?? "px") as "px"];
  const n = Number(m[1]) * unit;
  return n > 0 ? n : null;
}

/** Confere o XML (para dizer o erro) e acha o tamanho: `width`/`height` e, sem eles, o `viewBox`. */
export function svgInfo(text: string): { error: string } | { size: Size | null } {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const failure = doc.getElementsByTagName("parsererror")[0];
  if (failure) return { error: `SVG com erro de XML: ${(failure.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200)}` };
  const root = doc.documentElement;
  if (root.localName !== "svg") return { error: "O arquivo não tem um elemento <svg> na raiz." };
  if (root.namespaceURI !== "http://www.w3.org/2000/svg") return { error: 'Falta xmlns="http://www.w3.org/2000/svg" no elemento <svg>.' };
  const w = length(root.getAttribute("width"));
  const h = length(root.getAttribute("height"));
  const vb = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const box = vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0 && vb[3]! > 0 ? { w: vb[2]!, h: vb[3]! } : null;
  if (w && h) return { size: { w, h } };
  if (box && w) return { size: { w, h: (w * box.h) / box.w } };
  if (box && h) return { size: { w: (h * box.w) / box.h, h } };
  return { size: box };
}

export function createSvgPanel(host: HTMLElement) {
  host.replaceChildren();
  const stage = createPictureStage(host);
  const message = document.createElement("div");
  message.className = "dbml-error";
  message.hidden = true;
  const tools = document.createElement("div");
  tools.className = "dbml-tools";
  for (const [label, title, run] of [
    ["−", "Diminuir", () => stage.zoomBy(1 / STEP)],
    ["+", "Aumentar", () => stage.zoomBy(STEP)],
    ["Ajustar", "Ajustar à área", () => stage.setZoom(null)],
    ["100%", "Tamanho real", () => stage.setZoom(1)],
  ] as const) {
    const b = document.createElement("button");
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", run);
    tools.append(b);
  }
  host.append(message, tools);

  let lastText: string | null = null;
  let seq = 0;
  let timer: number | undefined;

  const fail = (text: string) => {
    message.textContent = text;
    message.hidden = false;
  };

  async function render(text: string) {
    const my = ++seq;
    if (!text.trim()) {
      stage.clear();
      return fail("Nenhum desenho. Escreva um <svg>.");
    }
    try {
      await api.svgCheck(text); // antes de qualquer leitura do XML: recusa o que travaria a janela
      if (my !== seq) return;
      const info = svgInfo(text);
      if ("error" in info) return fail(info.error); // mantém o último desenho válido
      await stage.show(svgDataUrl(text), info.size);
      if (my === seq) message.hidden = true;
    } catch (e) {
      if (my === seq) fail(e instanceof Error ? e.message : String(e));
    }
  }

  return {
    show(text: string, resetView: boolean, _rev = 0) {
      host.classList.add("on", "web");
      if (resetView) {
        stage.clear();
        stage.setZoom(null);
      } else if (text === lastText) return;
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
    setCursor(_offset: number | null, _rev: number) {},
    hide() {
      window.clearTimeout(timer);
      seq++;
      lastText = null;
      stage.clear();
      host.classList.remove("on", "web");
    },
  };
}
