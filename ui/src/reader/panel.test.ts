// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TabState } from "../api";

const api = vi.hoisted(() => ({ readerMemo: vi.fn(), readerRemember: vi.fn(), readerCheck: vi.fn(), readerInfo: vi.fn(), readerRead: vi.fn(), readerRelocate: vi.fn(), openUrl: vi.fn() }));
vi.mock("../api", () => ({ api }));
const dialog = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: dialog.open }));

const view = vi.hoisted(() => ({
  open: vi.fn(),
  dispose: vi.fn(async () => {}),
  position: vi.fn(() => ({ page: 7, frac: 0.5, zoom: null })),
  zoomBy: vi.fn(),
  setZoom: vi.fn(),
}));
vi.mock("./pdfview", () => ({
  openPdfView: view.open,
}));
const epub = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("./epubview", () => ({ openEpubView: epub.open }));

const picture = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("./imageview", () => ({ openImageView: picture.open }));

import { createReaderPanel } from "./panel";

const tab = (id: string, extra: Partial<TabState> = {}): TabState =>
  ({ id, title: "livro.pdf", path: "C:/livros/livro.pdf", kind: "pdf", cursor: 0, scroll: 0, mode: "source", language: "auto", eol: "lf", encoding: "utf8", dirty: false, window: "main", detached: false, group: 0, ...extra }) as TabState;

const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

let root: HTMLElement;
const host = { onPosition: vi.fn(), onRelocated: vi.fn(), onInfo: vi.fn() };
const buttons = () => [...root.querySelectorAll("button")].map((b) => b.textContent);
const click = (label: string) => [...root.querySelectorAll("button")].find((b) => b.textContent === label)!.click();

beforeEach(() => {
  root = document.createElement("div");
  document.body.replaceChildren(root);
  for (const m of [epub.open, api.readerMemo, api.readerRemember, api.readerCheck, view.zoomBy, view.setZoom, api.readerInfo, api.readerRead, api.readerRelocate, dialog.open, view.open, view.dispose, host.onPosition, host.onRelocated, host.onInfo]) m.mockClear();
  api.readerInfo.mockResolvedValue({ status: "ok", size: 2_500_000, mtime: 111 });
  api.readerCheck.mockResolvedValue({ verdict: "ok" });
  api.readerMemo.mockResolvedValue({ key: "9c40-00aa00bb00cc00dd", pos: null });
  api.readerRemember.mockResolvedValue(undefined);
  epub.open.mockImplementation(async () => ({ pages: 9, position: view.position, dispose: view.dispose, zoomBy: view.zoomBy, setZoom: view.setZoom, goTo() {}, resize() {} }));
  view.open.mockImplementation(async () => ({ pages: 10, position: view.position, dispose: view.dispose, zoomBy: view.zoomBy, setZoom: view.setZoom, goTo() {}, resize() {} }));
});

describe("painel do leitor", () => {
  it("a falha de uma imagem fala em 'a imagem' e mostra o motivo", async () => {
    picture.open.mockRejectedValueOnce("imagem grande demais para mostrar");
    const p = createReaderPanel(root, host);
    p.show(tab("img2", { kind: "image", title: "g.png", path: "C:/f/g.png" }));
    await settle();
    expect(root.textContent).toContain("Não foi possível abrir a imagem");
    expect(root.textContent).toContain("imagem grande demais para mostrar");
    p.hide();
  });

  it("a imagem abre direto, sem o cartão e sem controle de páginas", async () => {
    picture.open.mockResolvedValue({ pages: 1, position: view.position, dispose: view.dispose, zoomBy: view.zoomBy, setZoom: view.setZoom, goTo() {}, resize() {} });
    const p = createReaderPanel(root, host);
    p.show(tab("img1", { kind: "image", title: "foto.png", path: "C:/f/foto.png" }));
    await settle();
    expect(picture.open).toHaveBeenCalledTimes(1);
    expect(api.readerCheck).not.toHaveBeenCalled();
    expect(root.querySelector(".rd-page-input")).toBeNull();
    expect(buttons()).toContain("100%");
    expect(p.gotoPage()).toBe(false);
    p.hide();
  });

  it("abrir a aba só mostra o botão: nada do arquivo é lido nem processado", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("a1"));
    await settle();
    expect(buttons()).toContain("Carregar PDF");
    expect(root.textContent).toContain("livro.pdf");
    expect(root.textContent).toContain("2,4 MB"); // tamanho, só dos metadados
    expect(api.readerInfo).toHaveBeenCalledTimes(1);
    expect(api.readerRead).not.toHaveBeenCalled();
    expect(view.open).not.toHaveBeenCalled(); // o pdf.js nem foi importado
  });

  it("Carregar abre o documento na posição de leitura guardada", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("b1", { reader: { page: 12, frac: 0.25, zoom: 1.5 } }));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(view.open).toHaveBeenCalledTimes(1);
    const [, id, size, pos] = view.open.mock.calls[0];
    expect([id, size, pos]).toEqual(["b1", 2_500_000, { page: 12, frac: 0.25, zoom: 1.5 }]);
  });

  it("posição de leitura inválida na sessão não quebra: abre na página 1", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("b2", { reader: "lixo" }));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(view.open.mock.calls[0][3]).toEqual({ page: 1, frac: 0, zoom: null });
  });

  it("voltar a uma aba já carregada carrega sozinho; ao sair, grava a posição e solta o documento", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("c1"));
    await settle();
    click("Carregar PDF");
    await settle();
    p.show(tab("c2")); // outra aba de leitura no mesmo painel
    await settle();
    expect(host.onPosition).toHaveBeenCalledWith("c1", { page: 7, frac: 0.5, zoom: null });
    expect(view.dispose).toHaveBeenCalled();
    expect(buttons()).toContain("Carregar PDF"); // a nova ainda não foi carregada
    p.show(tab("c1"));
    await settle();
    expect(view.open).toHaveBeenCalledTimes(2); // c1 carregou de novo sem pedir
  });

  it("show da mesma aba é idempotente", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("d1"));
    await settle();
    p.show(tab("d1"));
    p.show(tab("d1"));
    await settle();
    expect(api.readerInfo).toHaveBeenCalledTimes(1);
  });

  it("arquivo ausente: o aviso abre o seletor e a aba aponta para o novo arquivo", async () => {
    api.readerInfo.mockResolvedValueOnce({ status: "missing" });
    const p = createReaderPanel(root, host);
    p.show(tab("e1"));
    await settle();
    expect(root.textContent).toContain("Arquivo não encontrado");
    expect(buttons()).toContain("Localizar arquivo…");
    expect(buttons()).not.toContain("Carregar PDF");

    dialog.open.mockResolvedValue("D:/novo/livro.pdf");
    api.readerRelocate.mockResolvedValue(tab("e1", { title: "livro.pdf", path: "D:/novo/livro.pdf" }));
    click("Localizar arquivo…");
    await settle();
    expect(dialog.open.mock.calls[0][0].filters[0].extensions).toEqual(["pdf"]);
    expect(api.readerRelocate).toHaveBeenCalledWith("e1", "D:/novo/livro.pdf");
    expect(host.onRelocated).toHaveBeenCalledWith(expect.objectContaining({ path: "D:/novo/livro.pdf" }));
    expect(view.open).toHaveBeenCalledTimes(1); // achou o arquivo: carrega
  });

  it("cancelar o seletor não muda nada", async () => {
    api.readerInfo.mockResolvedValueOnce({ status: "missing" });
    const p = createReaderPanel(root, host);
    p.show(tab("e2"));
    await settle();
    dialog.open.mockResolvedValue(null);
    click("Localizar arquivo…");
    await settle();
    expect(api.readerRelocate).not.toHaveBeenCalled();
    expect(root.textContent).toContain("Arquivo não encontrado");
  });

  it("falha ao abrir mostra o erro e deixa tentar de novo", async () => {
    view.open.mockRejectedValueOnce(new Error("Invalid PDF structure."));
    const p = createReaderPanel(root, host);
    p.show(tab("f1"));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(root.textContent).toContain("Não foi possível abrir o PDF");
    expect(root.textContent).toContain("está corrompido"); // traduzido
    click("Tentar de novo");
    await settle();
    expect(view.open).toHaveBeenCalledTimes(2);
  });

  it("tipo desconhecido (de uma versão mais nova): não lê nada e não oferece carregar", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("g1", { kind: "unknown" }));
    await settle();
    expect(root.textContent).toContain("não abre nesta versão");
    expect(buttons()).toEqual([]);
    expect(api.readerInfo).not.toHaveBeenCalled();
  });

  it("o zoom do documento só responde com um PDF carregado (senão o atalho cai no zoom do app)", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("z1"));
    await settle();
    expect([p.zoomStep(1), p.zoomFit(), p.zoomWheel(-100)]).toEqual([false, false, false]); // ainda no botão
    expect(view.zoomBy).not.toHaveBeenCalled();

    click("Carregar PDF");
    await settle();
    expect(p.zoomStep(1)).toBe(true);
    expect(view.zoomBy).toHaveBeenLastCalledWith(1.15);
    expect(p.zoomStep(-1)).toBe(true);
    expect(view.zoomBy.mock.calls.at(-1)![0]).toBeCloseTo(1 / 1.15);
    expect(p.zoomWheel(-100)).toBe(true);
    expect(view.zoomBy.mock.calls.at(-1)![0]).toBeCloseTo(1.1);
    expect(p.zoomFit()).toBe(true);
    expect(view.setZoom).toHaveBeenCalledWith(null);
  });

  it("PDF suspeito de bomba de compressão: não carrega, avisa e só abre se o usuário confirmar", async () => {
    api.readerCheck.mockResolvedValueOnce({ verdict: "suspicious", packed: 260_000, unpacked: 268_435_456, at_least: true });
    const p = createReaderPanel(root, host);
    p.show(tab("s1"));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(api.readerCheck).toHaveBeenCalledWith("s1");
    expect(root.textContent).toContain("bomba de compressão");
    expect(root.textContent).toContain("mais de 256 MB");
    expect(view.open).not.toHaveBeenCalled(); // o pdf.js nem foi importado
    expect(buttons()).not.toContain("Carregar PDF");

    click("Carregar mesmo assim");
    await settle();
    expect(view.open).toHaveBeenCalledTimes(1);
    expect(api.readerCheck).toHaveBeenCalledTimes(1); // a confirmação não verifica de novo
  });

  it("verifica uma vez: voltar a uma aba já carregada não repete a verificação", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("v1"));
    await settle();
    click("Carregar PDF");
    await settle();
    p.show(tab("v2"));
    await settle();
    p.show(tab("v1"));
    await settle();
    expect(view.open).toHaveBeenCalledTimes(2);
    expect(api.readerCheck).toHaveBeenCalledTimes(1);
  });

  it("os erros do pdf.js saem em português", async () => {
    view.open.mockRejectedValueOnce(Object.assign(new Error("Invalid PDF structure."), { name: "InvalidPDFException" }));
    const p = createReaderPanel(root, host);
    p.show(tab("t1"));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(root.textContent).toContain("não é um PDF válido ou está corrompido");
    expect(root.textContent).not.toContain("Invalid PDF structure");
  });

  it("abre na posição lembrada para o arquivo quando a aba não tem posição própria", async () => {
    api.readerMemo.mockResolvedValueOnce({ key: "9c40-00aa00bb00cc00dd", pos: { page: 33, frac: 0.1, zoom: 2 } });
    const p = createReaderPanel(root, host);
    p.show(tab("m1"));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(view.open.mock.calls[0][3]).toEqual({ page: 33, frac: 0.1, zoom: 2 });
  });

  it("a posição da sessão vale mais que a lembrada por arquivo", async () => {
    api.readerMemo.mockResolvedValueOnce({ key: "9c40-00aa00bb00cc00dd", pos: { page: 33, frac: 0, zoom: null } });
    const p = createReaderPanel(root, host);
    p.show(tab("m2", { reader: { page: 5, frac: 0.5, zoom: null } }));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(view.open.mock.calls[0][3].page).toBe(5);
  });

  it("sem identidade do arquivo, abre e só não lembra por arquivo", async () => {
    api.readerMemo.mockRejectedValueOnce("erro de I/O");
    const p = createReaderPanel(root, host);
    p.show(tab("m3"));
    await settle();
    click("Carregar PDF");
    await settle();
    expect(view.open).toHaveBeenCalledTimes(1);
    p.show(tab("m4"));
    await settle();
    expect(api.readerRemember).not.toHaveBeenCalled();
  });

  it("lembra a posição por arquivo ao sair da aba (sem esperar) e depois de um tempo parado", async () => {
    vi.useFakeTimers();
    try {
      const p = createReaderPanel(root, host);
      p.show(tab("r1"));
      await vi.advanceTimersByTimeAsync(10);
      click("Carregar PDF");
      await vi.advanceTimersByTimeAsync(10);
      const hooks = view.open.mock.calls[0][4];
      hooks.onPosition({ page: 4, frac: 0.2, zoom: null });
      expect(api.readerRemember).not.toHaveBeenCalled(); // rolando: ainda não grava
      await vi.advanceTimersByTimeAsync(1600);
      expect(api.readerRemember).toHaveBeenCalledWith("9c40-00aa00bb00cc00dd", { page: 4, frac: 0.2, zoom: null });

      api.readerRemember.mockClear();
      hooks.onPosition({ page: 8, frac: 0, zoom: null });
      p.show(tab("r2")); // trocou de aba antes do atraso: grava na hora
      await vi.advanceTimersByTimeAsync(10);
      expect(api.readerRemember).toHaveBeenCalledWith("9c40-00aa00bb00cc00dd", { page: 7, frac: 0.5, zoom: null });
    } finally {
      vi.useRealTimers();
    }
  });

  describe("citação", () => {
    const writeText = vi.fn(async () => {});
    /** Põe uma página falsa com texto no painel e seleciona o trecho. */
    function select(text: string, page = 3) {
      const pageEl = document.createElement("div");
      pageEl.className = "rd-page";
      pageEl.dataset.page = String(page);
      const span = document.createElement("span");
      span.textContent = text;
      pageEl.append(span);
      root.append(pageEl);
      const range = document.createRange();
      range.selectNodeContents(span);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    }
    beforeEach(() => {
      writeText.mockClear();
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      window.getSelection()?.removeAllRanges();
    });

    it("copia a seleção como citação markdown com título e página", async () => {
      const p = createReaderPanel(root, host);
      p.show(tab("q1", { title: "Meu Livro.pdf" }));
      await settle();
      click("Carregar PDF");
      await settle();
      select("Um trecho\nimportante.", 42);
      expect(p.quote()).toBe(true);
      await settle();
      expect(writeText).toHaveBeenCalledWith("> Um trecho importante.\n> — *Meu Livro*, p. 42");
      expect(root.querySelector(".rd-toast")!.textContent).toBe("Citação copiada");
    });

    it("sem seleção, avisa e não copia nada", async () => {
      const p = createReaderPanel(root, host);
      p.show(tab("q2"));
      await settle();
      click("Carregar PDF");
      await settle();
      expect(p.quote()).toBe(false);
      expect(writeText).not.toHaveBeenCalled();
      expect(root.querySelector(".rd-toast")!.textContent).toContain("Selecione um trecho");
    });

    it("o atalho Ctrl+Shift+C copia a citação", async () => {
      const p = createReaderPanel(root, host);
      p.show(tab("q3", { title: "L.pdf" }));
      await settle();
      click("Carregar PDF");
      await settle();
      select("texto", 7);
      root.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyC", ctrlKey: true, shiftKey: true, bubbles: true }));
      await settle();
      expect(writeText).toHaveBeenCalledWith("> texto\n> — *L*, p. 7");
    });

    it("seleção fora do documento não vira citação", async () => {
      const p = createReaderPanel(root, host);
      p.show(tab("q4"));
      await settle();
      click("Carregar PDF");
      await settle();
      const outside = document.createElement("p");
      outside.textContent = "texto de fora";
      document.body.append(outside);
      const range = document.createRange();
      range.selectNodeContents(outside);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
      expect(p.quote()).toBe(false);
      expect(writeText).not.toHaveBeenCalled();
    });
  });

  describe("EPUB", () => {
    const book = (id: string, extra: Partial<TabState> = {}) => tab(id, { kind: "epub", title: "romance.epub", path: "C:/livros/romance.epub", ...extra });

    it("abre com o botão do EPUB e usa o leitor de EPUB, não o do PDF", async () => {
      const p = createReaderPanel(root, host);
      p.show(book("x1", { reader: { page: 4, frac: 0.3, zoom: 1.5 } }));
      await settle();
      expect(buttons()).toContain("Carregar EPUB");
      expect(root.textContent).toContain("EPUB · 2,4 MB");
      expect(api.readerRead).not.toHaveBeenCalled();
      click("Carregar EPUB");
      await settle();
      expect(epub.open).toHaveBeenCalledTimes(1);
      expect(view.open).not.toHaveBeenCalled(); // o pdf.js nem foi importado
      const [, id, pos] = epub.open.mock.calls[0];
      expect([id, pos]).toEqual(["x1", { page: 4, frac: 0.3, zoom: 1.5 }]);
    });

    it("a barra e o status falam em capítulos", async () => {
      const p = createReaderPanel(root, host);
      p.show(book("x2"));
      await settle();
      click("Carregar EPUB");
      await settle();
      expect(root.querySelector(".rd-label")!.textContent).toBe("Capítulo");
      expect(buttons()).toContain("Padrão");
      expect(buttons()).not.toContain("Largura");
      epub.open.mock.calls[0][3].onView(2, 9, 1, false);
      expect(host.onInfo).toHaveBeenLastCalledWith("Capítulo 2 de 9 · 2,4 MB");
    });

    it("lembra a posição por arquivo como no PDF", async () => {
      api.readerMemo.mockResolvedValueOnce({ key: "9c40-00aa00bb00cc00dd", pos: { page: 6, frac: 0, zoom: null } });
      const p = createReaderPanel(root, host);
      p.show(book("x3"));
      await settle();
      click("Carregar EPUB");
      await settle();
      expect(epub.open.mock.calls[0][2].page).toBe(6);
    });

    it("erro do Rust ao abrir aparece como veio, em português", async () => {
      epub.open.mockRejectedValueOnce("Este EPUB tem proteção (DRM) e não pode ser aberto.");
      const p = createReaderPanel(root, host);
      p.show(book("x4"));
      await settle();
      click("Carregar EPUB");
      await settle();
      expect(root.textContent).toContain("Não foi possível abrir o EPUB");
      expect(root.textContent).toContain("proteção (DRM)");
    });

    it("cita a seleção do EPUB com o nome da obra e o capítulo", async () => {
      const writeText = vi.fn(async () => {});
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      epub.open.mockImplementationOnce(async () => ({
        pages: 9, position: view.position, dispose: view.dispose, zoomBy() {}, setZoom() {}, goTo() {}, resize() {},
        selection: () => ({ text: "um trecho\n\noutro", source: "Dom Casmurro", where: "cap. 2 (Capítulo dois)" }),
      }));
      const p = createReaderPanel(root, host);
      p.show(book("x5", { title: "dom.epub" }));
      await settle();
      click("Carregar EPUB");
      await settle();
      expect(p.quote()).toBe(true);
      await settle();
      expect(writeText).toHaveBeenCalledWith("> um trecho\n>\n> outro\n> — *Dom Casmurro*, cap. 2 (Capítulo dois)");
      expect(root.querySelector(".rd-toast")!.textContent).toBe("Citação copiada");
    });

    it("sem seleção no livro, avisa e não copia", async () => {
      const writeText = vi.fn(async () => {});
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      epub.open.mockImplementationOnce(async () => ({ pages: 9, position: view.position, dispose: view.dispose, zoomBy() {}, setZoom() {}, goTo() {}, resize() {}, selection: () => null }));
      const p = createReaderPanel(root, host);
      p.show(book("x6"));
      await settle();
      click("Carregar EPUB");
      await settle();
      expect(p.quote()).toBe(false);
      expect(writeText).not.toHaveBeenCalled();
      expect(root.querySelector(".rd-toast")!.textContent).toContain("Selecione um trecho");
    });

    it("o atalho e o botão direito de dentro do livro chegam ao painel", async () => {
      const writeText = vi.fn(async () => {});
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      epub.open.mockImplementationOnce(async () => ({
        pages: 9, position: view.position, dispose: view.dispose, zoomBy() {}, setZoom() {}, goTo() {}, resize() {},
        selection: () => ({ text: "x", source: "L", where: "cap. 1" }),
      }));
      const p = createReaderPanel(root, host);
      p.show(book("x7"));
      await settle();
      click("Carregar EPUB");
      await settle();
      const hooks = epub.open.mock.calls[0][3];
      hooks.onQuote();
      await settle();
      expect(writeText).toHaveBeenCalledWith("> x\n> — *L*, cap. 1");
      hooks.onContextMenu(120, 80);
      const items = [...document.querySelectorAll(".menu .menu-item, .menu [role=menuitem]")].map((n) => n.textContent ?? "");
      expect(items.join("|")).toContain("Copiar como citação");
    });
  });

  describe("busca no documento", () => {
    const pages = ["Nada aqui.", "O coração bate. Outro CORAÇÃO.", "", "Fim: coração."];
    const finder = () => ({ units: pages.length, textOf: vi.fn(async (u: number) => pages[u]), reveal: vi.fn(), clear: vi.fn() });
    const withFind = (f: ReturnType<typeof finder>) =>
      view.open.mockImplementationOnce(async () => ({ pages: 4, position: view.position, dispose: view.dispose, zoomBy() {}, setZoom() {}, goTo() {}, resize() {}, find: f }));
    const input = () => root.querySelector<HTMLInputElement>(".rd-find-input")!;
    const count = () => root.querySelector(".rd-find-count")!.textContent;
    const type = (q: string) => {
      input().value = q;
    };
    const enter = (shiftKey = false) => input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey, bubbles: true }));
    const load = async (id: string) => {
      const p = createReaderPanel(root, host);
      p.show(tab(id));
      await settle();
      click("Carregar PDF");
      await settle();
      return p;
    };

    it("Ctrl+F abre a barra; Enter procura e vai ao primeiro resultado, sem acento nem maiúscula", async () => {
      const f = finder();
      withFind(f);
      await load("busca-1");
      root.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", ctrlKey: true, bubbles: true }));
      expect(input()).toBeTruthy();
      expect(document.activeElement).toBe(input());
      type("coracao");
      enter();
      await settle();
      expect(f.reveal).toHaveBeenLastCalledWith(expect.objectContaining({ unit: 1, nth: 0 }), "coracao");
      expect(count()).toBe("1 de 3");
    });

    it("Enter e Shift+Enter andam pelos resultados e voltam ao começo/fim", async () => {
      const f = finder();
      withFind(f);
      await load("busca-2");
      const p = createReaderPanel; void p;
      root.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", ctrlKey: true, bubbles: true }));
      type("coração");
      enter();
      await settle();
      const at = () => (f.reveal.mock.calls.at(-1)![0] as { unit: number; nth: number });
      enter();
      expect([at().unit, at().nth, count()]).toEqual([1, 1, "2 de 3"]);
      enter();
      expect([at().unit, at().nth, count()]).toEqual([3, 0, "3 de 3"]);
      enter();
      expect([at().unit, at().nth, count()]).toEqual([1, 0, "1 de 3"]); // deu a volta
      enter(true);
      expect([at().unit, at().nth, count()]).toEqual([3, 0, "3 de 3"]); // e voltou para trás
    });

    it("sem resultado avisa; consulta curta pede mais letras e não varre nada", async () => {
      const f = finder();
      withFind(f);
      await load("busca-3");
      root.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", ctrlKey: true, bubbles: true }));
      type("zzzz");
      enter();
      await settle();
      expect(count()).toBe("Nenhum resultado");
      expect(f.reveal).toHaveBeenLastCalledWith(null, "zzzz");
      f.textOf.mockClear();
      type("a");
      enter();
      await settle();
      expect(count()).toContain("ao menos 2 letras");
      expect(f.textOf).not.toHaveBeenCalled();
    });

    it("Esc fecha a barra e tira todo o realce", async () => {
      const f = finder();
      withFind(f);
      await load("busca-4");
      root.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", ctrlKey: true, bubbles: true }));
      type("coracao");
      enter();
      await settle();
      input().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(root.querySelector(".rd-find")).toBeNull();
      expect(f.clear).toHaveBeenCalled();
    });

    it("trocar de aba fecha a busca; uma nova consulta cancela a varredura anterior", async () => {
      const f = finder();
      let release: () => void = () => {};
      f.textOf.mockImplementation(async (u: number) => {
        if (u === 0) await new Promise<void>((r) => (release = r));
        return pages[u];
      });
      withFind(f);
      const p = await load("busca-5");
      root.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", ctrlKey: true, bubbles: true }));
      type("coracao");
      enter(); // varredura presa na página 0
      await settle();
      expect(count()).toContain("Buscando");
      p.show(tab("busca-6")); // sai da aba no meio da busca
      await settle();
      release();
      await settle();
      expect(root.querySelector(".rd-find")).toBeNull();
      expect(f.reveal).not.toHaveBeenCalledWith(expect.anything(), "coracao");
    });

    it("find() sem documento carregado devolve false", async () => {
      const p = createReaderPanel(root, host);
      p.show(tab("busca-7"));
      await settle();
      expect(p.find()).toBe(false);
    });
  });

  it("hide solta o documento e esvazia o painel", async () => {
    const p = createReaderPanel(root, host);
    p.show(tab("h1"));
    await settle();
    click("Carregar PDF");
    await settle();
    p.hide();
    await settle();
    expect(host.onPosition).toHaveBeenCalledWith("h1", expect.anything());
    expect(view.dispose).toHaveBeenCalled();
    expect(root.childElementCount).toBe(0);
  });
});
