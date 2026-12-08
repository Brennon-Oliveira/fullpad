// Aba de imagem: os bytes vêm do Rust, que já conferiu formato, tamanho e pixels. Nada é gravado.

import { api } from "../api";
import { createPictureStage } from "../picture";
import { type ReaderPos, formatBytes } from "./pos";
import type { ReaderView, ViewHooks } from "./view";

export async function openImageView(body: HTMLElement, id: string, size: number, start: ReaderPos, hooks: ViewHooks): Promise<ReaderView> {
  const bytes = await api.imageView(id);
  const url = URL.createObjectURL(new Blob([bytes]));
  const position = (): ReaderPos => ({ page: 1, frac: 0, zoom: stage.zoom() });
  let ready = false;
  const stage = createPictureStage(body, (scale, fit) => {
    if (!ready) return;
    const { w, h } = stage.size();
    hooks.onView(1, 1, scale, fit, `${w} × ${h} px · ${formatBytes(size)}`);
    hooks.onPosition(position());
  });
  try {
    await stage.show(url);
  } catch {
    stage.dispose();
    URL.revokeObjectURL(url);
    throw "O arquivo não pôde ser mostrado como imagem (corrompido ou em um formato que o sistema não abre).";
  }
  ready = true;
  stage.setZoom(start.zoom);
  return {
    pages: 1,
    setZoom: (z) => stage.setZoom(z),
    zoomBy: (f) => stage.zoomBy(f),
    goTo: () => {},
    position,
    resize: () => stage.refresh(),
    image: () => stage.image(),
    async dispose() {
      stage.dispose();
      URL.revokeObjectURL(url);
    },
  };
}
