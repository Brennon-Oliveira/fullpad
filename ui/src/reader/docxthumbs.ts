// Miniaturas das páginas na lateral: um segundo <iframe> sem scripts com uma cópia reduzida de cada
// página já desenhada e limpa. Clicar numa leva o leitor até ela.

import { CSP } from "./epubdoc";

const WIDTH = 132;

const CSS = `html{background:#6b6e75}body{margin:0;padding:8px 0;font:12px system-ui,sans-serif;color:#fff}
button{display:block;margin:0 auto 10px;padding:0;border:0;background:none;color:inherit;cursor:pointer;font:inherit;text-align:center}
.t{width:${WIDTH}px;overflow:hidden;background:#fff;border:2px solid transparent;text-align:left}
button[aria-current=true] .t{border-color:#2563eb;box-shadow:0 0 0 2px #2563eb}
.t section.docx{margin:0;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;pointer-events:none}`;

export function createThumbs(go: (page: number) => void) {
  const frame = document.createElement("iframe");
  frame.className = "rd-thumbs";
  frame.title = "Páginas";
  frame.setAttribute("sandbox", "allow-same-origin");
  let current = 1;

  function mark(page: number) {
    current = page;
    const items = frame.contentDocument?.querySelectorAll("button") ?? [];
    items.forEach((b, i) => b.setAttribute("aria-current", String(i === page - 1)));
    // rola só a lista: `scrollIntoView` rolaria também as telas em volta do iframe
    const item = items[page - 1] as HTMLElement | undefined;
    const box = frame.contentDocument?.documentElement;
    if (!item || !box) return;
    const r = item.getBoundingClientRect();
    if (r.top < 0) box.scrollTop += r.top;
    else if (r.bottom > box.clientHeight) box.scrollTop += r.bottom - box.clientHeight;
  }

  return {
    el: frame,
    mark,
    build(head: string, pages: HTMLElement[]) {
      const items = pages.map((p, i) => {
        // medido antes do zoom do leitor
        const width = p.offsetWidth || 794;
        const height = parseFloat(p.ownerDocument.defaultView!.getComputedStyle(p).minHeight) || p.offsetHeight || 1123;
        const k = WIDTH / width;
        return `<button data-page="${i + 1}"><div class="t" style="height:${Math.round(height * k)}px"><div style="zoom:${k.toFixed(4)}">${p.outerHTML}</div></div>${i + 1}</button>`;
      });
      frame.onload = () => {
        frame.contentDocument?.addEventListener("click", (e) => {
          e.preventDefault(); // um link dentro da miniatura não navega
          const b = (e.target as Element).closest<HTMLElement>("button[data-page]");
          if (b) go(Number(b.dataset.page));
        });
        mark(current);
      };
      frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">${head}<style>${CSS}</style></head><body>${items.join("")}</body></html>`;
    },
    dispose() {
      frame.onload = null;
      frame.srcdoc = "";
    },
  };
}
