// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  sheetOpen: vi.fn(),
  sheetRead: vi.fn(),
  csvForget: vi.fn(),
  sheetExport: vi.fn(),
}));
vi.mock("../api", () => ({ api }));
const dialog = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => dialog);
const panel = vi.hoisted(() => ({ show: vi.fn(), hide: vi.fn(), focusFilter: vi.fn(), opts: null as unknown }));
vi.mock("../csv/panel", () => ({
  createCsvPanel: (_host: HTMLElement, opts: unknown) => {
    panel.opts = opts;
    return panel;
  },
}));

import { exportName, openSheetView } from "./sheetview";

const hooks = () => ({ onPosition: vi.fn(), onFatal: vi.fn(), onView: vi.fn() });
let body: HTMLElement;
beforeEach(() => {
  body = document.createElement("div");
  document.body.append(body);
  for (const f of [api.sheetOpen, api.sheetRead, api.csvForget, api.sheetExport, dialog.save, panel.show, panel.hide, panel.focusFilter]) f.mockReset();
  api.csvForget.mockResolvedValue(undefined);
  api.sheetOpen.mockResolvedValue([
    { name: "Oculta", hidden: true },
    { name: "Leituras", hidden: false },
    { name: "Resumo", hidden: false },
  ]);
  api.sheetRead.mockImplementation(async (_id: string, i: number) => ({ text: `aba ${i}\n`, rows: 1, cols: 1, truncated: i === 2 }));
});
afterEach(() => body.remove());

describe("visão da planilha", () => {
  it("nome sugerido ao exportar", () => {
    expect(exportName("Contas 2026.xlsx", "Resumo")).toBe("Contas 2026 - Resumo.csv");
    expect(exportName("a.ODS", "Jan/Fev")).toBe("a - Jan_Fev.csv");
    expect(exportName("", "X")).toBe("planilha - X.csv");
  });

  it("abre na primeira aba visível, só leitura, com o aviso no topo e as abas embaixo", async () => {
    const h = hooks();
    const v = await openSheetView(body, "id1", 2048, "Contas.xlsx", { page: 1, frac: 0, zoom: null }, h);
    expect(panel.opts).toEqual({ readOnly: true });
    expect(api.sheetRead).toHaveBeenCalledWith("id1", 1);
    expect(panel.show).toHaveBeenLastCalledWith(expect.any(String), "aba 1\n", { delimiter: ",", header: false, decimal: "." }, 1);
    expect(body.querySelector(".sh-banner")?.textContent).toContain("só para leitura");
    const tabs = [...body.querySelectorAll(".sh-tab")];
    expect(tabs.map((t) => t.textContent)).toEqual(["Oculta (oculta)", "Leituras", "Resumo"]);
    expect(tabs[1].classList.contains("on")).toBe(true);
    expect(v.pages).toBe(3);
    expect(v.position()).toEqual({ page: 2, frac: 0, zoom: null });
    expect(h.onView).toHaveBeenLastCalledWith(2, 3, 1, false, expect.stringContaining("Leituras"));
  });

  it("trocar de aba lê a outra, avisa o corte e solta a tabela anterior", async () => {
    const h = hooks();
    const v = await openSheetView(body, "id1", 2048, "Contas.xlsx", { page: 1, frac: 0, zoom: null }, h);
    const firstKey = panel.show.mock.calls[0][0];
    (body.querySelectorAll(".sh-tab")[2] as HTMLElement).click();
    await vi.waitFor(() => expect(panel.show).toHaveBeenCalledTimes(2));
    expect(panel.show.mock.calls[1][0]).not.toBe(firstKey);
    expect(api.csvForget).toHaveBeenCalledWith(firstKey);
    expect(body.querySelector<HTMLElement>(".sh-cut")!.hidden).toBe(false);
    expect(h.onPosition).toHaveBeenLastCalledWith({ page: 3, frac: 0, zoom: null });
    // cabeçalho por aba
    const box = body.querySelector<HTMLInputElement>(".sh-header input")!;
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    expect(panel.show).toHaveBeenLastCalledWith(panel.show.mock.calls[1][0], "aba 2\n", { delimiter: ",", header: true, decimal: "." }, 3);
    await v.dispose();
    expect(panel.hide).toHaveBeenCalled();
    expect(body.querySelector(".sh-view")).toBeNull();
  });

  it("volta à aba lembrada", async () => {
    await openSheetView(body, "id1", 10, "a.ods", { page: 3, frac: 0, zoom: null }, hooks());
    expect(api.sheetRead).toHaveBeenCalledWith("id1", 2);
  });

  it("uma aba que não abre mostra o erro sem derrubar as outras", async () => {
    api.sheetRead.mockRejectedValueOnce("aba corrompida");
    const h = hooks();
    await openSheetView(body, "id1", 10, "a.xls", { page: 1, frac: 0, zoom: null }, h);
    expect(body.querySelector(".sh-msg")?.textContent).toContain("aba corrompida");
    expect(h.onFatal).not.toHaveBeenCalled();
  });

  it("trocar de aba rápido não lê em paralelo: termina a leitura em curso e lê só a última", async () => {
    await openSheetView(body, "id1", 10, "a.xlsx", { page: 1, frac: 0, zoom: null }, hooks());
    let release!: () => void;
    api.sheetRead.mockImplementationOnce((_id: string, i: number) => new Promise((ok) => (release = () => ok({ text: `aba ${i}\n`, rows: 1, cols: 1, truncated: false }))));
    const tabs = body.querySelectorAll<HTMLElement>(".sh-tab");
    tabs[2].click(); // começa a ler a 2
    tabs[0].click();
    tabs[2].click();
    tabs[0].click(); // a última escolhida
    expect(api.sheetRead).toHaveBeenCalledTimes(2); // a inicial e a 2, nenhuma em paralelo
    release();
    await vi.waitFor(() => expect(api.sheetRead).toHaveBeenCalledTimes(3));
    expect(api.sheetRead).toHaveBeenLastCalledWith("id1", 0);
    await vi.waitFor(() => expect(panel.show).toHaveBeenCalledTimes(2));
    expect(panel.show).toHaveBeenLastCalledWith(expect.any(String), "aba 0\n", expect.anything(), expect.any(Number)); // a 2 não chegou à tela
  });

  it("erro numa aba solta a tabela que estava na tela", async () => {
    await openSheetView(body, "id1", 10, "a.xlsx", { page: 1, frac: 0, zoom: null }, hooks());
    const key = panel.show.mock.calls[0][0];
    api.sheetRead.mockRejectedValueOnce("quebrada");
    body.querySelectorAll<HTMLElement>(".sh-tab")[2].click();
    await vi.waitFor(() => expect(api.csvForget).toHaveBeenCalledWith(key));
    expect(body.querySelector<HTMLElement>(".csvview")!.hidden).toBe(true);
  });

  it("exportar grava pelo Rust, sem o texto passar pela janela", async () => {
    await openSheetView(body, "id1", 10, "Contas.xlsx", { page: 1, frac: 0, zoom: null }, hooks());
    dialog.save.mockResolvedValue("/tmp/Contas - Leituras.csv");
    api.sheetExport.mockResolvedValue({ text: "", rows: 1, cols: 1, truncated: false });
    body.querySelector<HTMLElement>(".sh-export")!.click();
    await vi.waitFor(() => expect(api.sheetExport).toHaveBeenCalledWith("id1", 1, "/tmp/Contas - Leituras.csv"));
    expect(dialog.save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "Contas - Leituras.csv" }));
    await vi.waitFor(() => expect(body.querySelector(".sh-toast")?.textContent).toBe("Aba exportada"));
  });

  it("exportar cancelado não grava; erro e corte aparecem no aviso", async () => {
    await openSheetView(body, "id1", 10, "Contas.xlsx", { page: 1, frac: 0, zoom: null }, hooks());
    const btn = body.querySelector<HTMLElement>(".sh-export")!;
    dialog.save.mockResolvedValueOnce(null);
    btn.click();
    await vi.waitFor(() => expect(dialog.save).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(api.sheetExport).not.toHaveBeenCalled();

    dialog.save.mockResolvedValue("/tmp/x.csv");
    api.sheetExport.mockRejectedValueOnce("disco cheio");
    btn.click();
    await vi.waitFor(() => expect(body.querySelector(".sh-toast")?.textContent).toBe("Não foi possível exportar: disco cheio"));

    api.sheetExport.mockResolvedValueOnce({ text: "", rows: 1, cols: 1, truncated: true });
    btn.click();
    await vi.waitFor(() => expect(body.querySelector(".sh-toast")?.textContent).toContain("cortada no limite"));
    expect(body.querySelectorAll(".sh-toast")).toHaveLength(1);
  });

  it("arquivo que não abre como planilha recusa a visão inteira", async () => {
    api.sheetOpen.mockRejectedValueOnce("Não foi possível ler a planilha");
    await expect(openSheetView(body, "id1", 10, "a.xlsx", { page: 1, frac: 0, zoom: null }, hooks())).rejects.toBe("Não foi possível ler a planilha");
    expect(body.querySelector(".sh-view")).toBeNull();
    expect(api.sheetRead).not.toHaveBeenCalled();
  });

  it("só abas ocultas: abre a primeira", async () => {
    api.sheetOpen.mockResolvedValueOnce([
      { name: "A", hidden: true },
      { name: "B", hidden: true },
    ]);
    await openSheetView(body, "id1", 10, "a.xlsx", { page: 1, frac: 0, zoom: null }, hooks());
    expect(api.sheetRead).toHaveBeenCalledWith("id1", 0);
  });

  it("ir para a página troca de aba e fechar solta todas as tabelas", async () => {
    const v = await openSheetView(body, "id1", 10, "a.xlsx", { page: 1, frac: 0, zoom: null }, hooks());
    v.goTo(3);
    await vi.waitFor(() => expect(api.sheetRead).toHaveBeenLastCalledWith("id1", 2));
    await vi.waitFor(() => expect(panel.show).toHaveBeenCalledTimes(2));
    const shown = new Set(panel.show.mock.calls.map((c) => c[0]));
    api.csvForget.mockClear();
    await v.dispose();
    for (const k of shown) expect(api.csvForget).toHaveBeenCalledWith(k);
  });
});
