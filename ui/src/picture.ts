// Uma imagem com zoom e arrastar, usada pela aba de imagem e pela visão do SVG. A imagem entra sempre
// por `<img>`: dentro dele o navegador não roda scripts nem busca recursos de fora (é o que torna o SVG
// seguro de mostrar).

export const MIN_PICTURE_ZOOM = 0.05;
export const MAX_PICTURE_ZOOM = 32;

export interface Size {
  w: number;
  h: number;
}

/** Escala que faz a imagem caber na área (sem ampliar as pequenas). */
export function fitScale(img: Size, area: Size, margin = 32): number {
  if (img.w <= 0 || img.h <= 0 || area.w <= margin || area.h <= margin) return 1;
  return Math.min(1, (area.w - margin) / img.w, (area.h - margin) / img.h);
}

export const clampZoom = (z: number) => Math.min(MAX_PICTURE_ZOOM, Math.max(MIN_PICTURE_ZOOM, z));

export function createPictureStage(host: HTMLElement, onScale: (scale: number, fit: boolean) => void = () => {}) {
  const scroll = document.createElement("div");
  scroll.className = "pic-scroll";
  scroll.tabIndex = 0;
  const canvas = document.createElement("div");
  canvas.className = "pic-canvas";
  scroll.append(canvas);
  host.append(scroll);

  let img: HTMLImageElement | null = null;
  let size: Size = { w: 0, h: 0 };
  let zoom: number | null = null; // `null`: ajustar à área
  let token = 0;

  const scale = () => zoom ?? fitScale(size, { w: scroll.clientWidth, h: scroll.clientHeight });

  function apply() {
    if (!img) return;
    const s = scale();
    img.style.width = `${Math.max(1, Math.round(size.w * s))}px`;
    img.style.height = `${Math.max(1, Math.round(size.h * s))}px`;
    img.classList.toggle("pixelated", s >= 4);
    onScale(s, zoom === null);
  }

  // arrastar move a rolagem
  scroll.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const from = { x: e.clientX, y: e.clientY, left: scroll.scrollLeft, top: scroll.scrollTop };
    scroll.setPointerCapture?.(e.pointerId);
    scroll.classList.add("panning");
    const move = (m: PointerEvent) => {
      scroll.scrollLeft = from.left - (m.clientX - from.x);
      scroll.scrollTop = from.top - (m.clientY - from.y);
    };
    const up = () => {
      scroll.classList.remove("panning");
      scroll.removeEventListener("pointermove", move);
      scroll.removeEventListener("pointerup", up);
      scroll.removeEventListener("pointercancel", up);
    };
    scroll.addEventListener("pointermove", move);
    scroll.addEventListener("pointerup", up);
    scroll.addEventListener("pointercancel", up);
  });
  // sem o arrastar nativo nem o menu do navegador, que abriria a imagem como documento
  scroll.addEventListener("dragstart", (e) => e.preventDefault());
  scroll.addEventListener("contextmenu", (e) => e.preventDefault());

  const resizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => zoom === null && apply());
  resizes?.observe(scroll);

  return {
    /** Troca a imagem só quando a nova carregou. `known` vale para o SVG, que pode não ter tamanho próprio. */
    show(src: string, known?: Size | null): Promise<Size> {
      const my = ++token;
      return new Promise((resolve, reject) => {
        const next = new Image();
        next.alt = "";
        next.draggable = false;
        next.onload = () => {
          if (my !== token) return resolve(size);
          size = known ?? { w: next.naturalWidth || 300, h: next.naturalHeight || 150 };
          img = next;
          canvas.replaceChildren(next);
          apply();
          resolve(size);
        };
        next.onerror = () => reject(new Error("não foi possível mostrar a imagem"));
        next.src = src;
      });
    },
    clear() {
      token++;
      img = null;
      canvas.replaceChildren();
    },
    image: () => img,
    size: () => size,
    zoom: () => zoom,
    scale,
    setZoom(z: number | null) {
      zoom = z === null ? null : clampZoom(z);
      apply();
    },
    zoomBy(factor: number) {
      zoom = clampZoom(scale() * factor);
      apply();
    },
    refresh: apply,
    dispose() {
      token++;
      resizes?.disconnect();
      scroll.remove();
    },
  };
}

export type PictureStage = ReturnType<typeof createPictureStage>;
