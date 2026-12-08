// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { createSvgPanel } from "./svgpanel";

const HOSTILE = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onload="alert(1)"><script>alert(2)</script><image href="https://e.invalid/x.png"/><foreignObject><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://e.invalid/"/></foreignObject></svg>`;

const settle = () => new Promise((r) => setTimeout(r, 0));

// o jsdom não carrega imagens: avisa que carregou assim que recebe o endereço
const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
beforeEach(() => {
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    configurable: true,
    get: original.get,
    set(this: HTMLImageElement, v: string) {
      original.set!.call(this, v);
      queueMicrotask(() => this.onload?.(new Event("load")));
    },
  });
});
afterEach(() => {
  Object.defineProperty(HTMLImageElement.prototype, "src", original);
  vi.restoreAllMocks();
});

describe("visão de SVG", () => {
  it("um SVG hostil entra só como imagem em data:, nunca na página", async () => {
    vi.spyOn(api, "svgCheck").mockResolvedValue(undefined);
    const host = document.createElement("div");
    const panel = createSvgPanel(host);
    panel.show(HOSTILE, true);
    await settle();
    const img = host.querySelector("img")!;
    expect(img.src.startsWith("data:image/svg+xml")).toBe(true);
    expect(host.querySelector("svg, script, iframe, object, image, foreignObject")).toBeNull();
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    img.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true); // sem "abrir imagem" do navegador
    panel.hide();
  });

  it("o que o Rust recusa não é desenhado", async () => {
    vi.spyOn(api, "svgCheck").mockRejectedValue("SVG com repetições demais (<use>) não é desenhado");
    const host = document.createElement("div");
    createSvgPanel(host).show(HOSTILE, true);
    await settle();
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toContain("repetições demais");
  });
});
