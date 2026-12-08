// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { type HtmlView, api } from "../api";
import { detectLanguage } from "../language";
import { CSP, buildPage, noticeText } from "./doc";
import { createHtmlPanel } from "./htmlpanel";
import { svgDataUrl, svgInfo } from "./svgpanel";

const none = { class: null, id: null, lang: null, dir: null, style: null };
const view: HtmlView = { html: "<p>oi</p>", css: "p{color:red;}", root: none, body: none, scripts: 0, blocked: 0 };

afterEach(() => vi.restoreAllMocks());

describe("documento da visão de HTML", () => {
  it("leva a CSP antes de qualquer estilo e escapa os atributos", () => {
    const html = buildPage({ ...view, body: { ...none, class: 'a" onload="x' } });
    expect(CSP).toContain("default-src 'none'");
    expect(CSP).not.toContain("script");
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("<style>"));
    expect(html).toContain('<body class="a&quot; onload=&quot;x">');
  });

  it("avisa o que ficou de fora", () => {
    expect(noticeText({ scripts: 0, blocked: 0 })).toBe("Visão sem scripts e sem rede");
    expect(noticeText({ scripts: 2, blocked: 1 })).toBe("Visão sem scripts e sem rede · 2 scripts não executados · 1 recurso não carregado");
  });

  it("o iframe nunca permite scripts", async () => {
    vi.spyOn(api, "htmlPreview").mockResolvedValue(view);
    const host = document.createElement("div");
    const panel = createHtmlPanel(host, { base: () => "/pasta" });
    panel.show("<p>oi</p>", true);
    await Promise.resolve();
    await Promise.resolve();
    const frame = host.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(frame.srcdoc).toContain("<p>oi</p>");
    expect(api.htmlPreview).toHaveBeenCalledWith("<p>oi</p>", "/pasta");
    panel.hide();
    expect(host.classList.contains("on")).toBe(false);
  });
});

describe("SVG", () => {
  const ns = 'xmlns="http://www.w3.org/2000/svg"';
  it("tira o tamanho de width/height ou do viewBox", () => {
    expect(svgInfo(`<svg ${ns} width="20" height="10"/>`)).toEqual({ size: { w: 20, h: 10 } });
    expect(svgInfo(`<svg ${ns} viewBox="0 0 400 200"/>`)).toEqual({ size: { w: 400, h: 200 } });
    expect(svgInfo(`<svg ${ns} width="100" viewBox="0 0 400 200"/>`)).toEqual({ size: { w: 100, h: 50 } });
    expect(svgInfo(`<svg ${ns} width="100%" height="100%"/>`)).toEqual({ size: null });
  });
  it("diz o que há de errado", () => {
    expect(svgInfo("<svg")).toHaveProperty("error");
    expect(svgInfo("<svg/>")).toHaveProperty("error");
    expect(svgInfo("<p/>")).toHaveProperty("error");
  });
  it("vai sempre como data:", () => {
    expect(svgDataUrl("<svg>#é</svg>")).toBe("data:image/svg+xml;charset=utf-8,%3Csvg%3E%23%C3%A9%3C%2Fsvg%3E");
  });
  it("é detectado pela extensão, como o HTML", () => {
    expect(detectLanguage("", "a.SVG")).toBe("svg");
    expect(detectLanguage("", "a.htm")).toBe("html");
  });
});
