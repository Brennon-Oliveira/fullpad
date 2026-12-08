// O documento que vai no <iframe> da visão de HTML. Sem o iframe em si: só funções testáveis.

import type { HtmlAttrs, HtmlView } from "../api";

/**
 * Política do documento: nada de rede nem de scripts; imagens só `data:` (as que o Rust leu da pasta do
 * arquivo) e estilo embutido. Vale além do `sandbox` do iframe, que já impede scripts.
 */
export const CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function attrs(a: HtmlAttrs): string {
  return (["class", "id", "lang", "dir", "style"] as const).map((k) => (a[k] ? ` ${k}="${esc(a[k]!)}"` : "")).join("");
}

/**
 * Sem CSS do app: como num navegador, o fundo do `<body>` cobre a página toda (um fundo no `<html>`
 * impediria isso). O branco de quem não define fundo é o do próprio iframe (`.web-frame`).
 */
export function buildPage(v: HtmlView): string {
  return `<!doctype html><html${attrs(v.root)}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${esc(CSP)}"><style>${v.css}</style></head><body${attrs(v.body)}>${v.html}</body></html>`;
}

/** O aviso acima da página: o que a visão deixou de fora. */
export function noticeText(v: Pick<HtmlView, "scripts" | "blocked">): string {
  const parts = ["Visão sem scripts e sem rede"];
  if (v.scripts > 0) parts.push(`${v.scripts} ${v.scripts === 1 ? "script não executado" : "scripts não executados"}`);
  if (v.blocked > 0) parts.push(`${v.blocked} ${v.blocked === 1 ? "recurso não carregado" : "recursos não carregados"}`);
  return parts.join(" · ");
}
