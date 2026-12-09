// Aba de planilha (xlsx, xlsm, xls, ods), só para leitura. O Rust converte cada aba da planilha em
// CSV e a mesma tabela dos arquivos `.csv` a mostra, sem edição: ordenar, filtrar, estatísticas e
// copiar continuam valendo. Nada é gravado no arquivo; "Exportar aba como CSV" grava um arquivo novo.

import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { type SheetInfo, api } from "../api";
import { type CsvPanel, createCsvPanel } from "../csv/panel";
import { type ReaderPos, formatBytes } from "./pos";
import type { ReaderView, ViewHooks } from "./view";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** O aviso fixo do topo: o que a tabela não mostra. */
export const READ_ONLY_NOTICE =
  "Planilha aberta só para leitura. Formatação, gráficos, imagens e células mescladas não aparecem. Cada fórmula mostra o último valor salvo no arquivo (nada é recalculado); se o arquivo não guardou o valor, a célula fica vazia.";

/** Nome sugerido ao exportar: "Contas - Resumo.csv" (sem caracteres que o Windows recusa). */
export function exportName(title: string, sheet: string): string {
  const base = title.replace(/\.(xlsx|xlsm|xls|ods)$/i, "") || "planilha";
  return `${base} - ${sheet}.csv`.replace(/[\\/:*?"<>|]/g, "_");
}

export async function openSheetView(body: HTMLElement, id: string, size: number, title: string, start: ReaderPos, hooks: ViewHooks): Promise<ReaderView> {
  const sheets: SheetInfo[] = await api.sheetOpen(id);

  const wrap = el("div", "sh-view");
  const banner = el("div", "sh-banner");
  banner.append(el("span", "sh-banner-text", READ_ONLY_NOTICE));
  const cut = el("div", "sh-cut");
  cut.hidden = true;
  const tableHost = el("div", "csvview sh-table");
  const msg = el("div", "sh-msg");
  msg.hidden = true;
  const strip = el("div", "sh-strip");
  const tabsEl = el("div", "sh-tabs");
  const headerLabel = el("label", "sh-header");
  const headerBox = el("input", "");
  headerBox.type = "checkbox";
  headerLabel.append(headerBox, document.createTextNode(" Primeira linha é cabeçalho"));
  headerLabel.title = "Desmarcado, as colunas têm as letras do Excel (A, B, C…) e as linhas, os números dele";
  const exportBtn = el("button", "rd-btn sh-export", "Exportar aba como CSV");
  exportBtn.title = "Grava esta aba num arquivo .csv novo (a planilha não muda)";
  strip.append(tabsEl, headerLabel, exportBtn);
  wrap.append(banner, cut, tableHost, msg, strip);
  body.append(wrap);

  const panel: CsvPanel = createCsvPanel(tableHost, { readOnly: true });
  // uma chave por aba da planilha: a ordem, o filtro e as larguras de cada uma ficam guardados
  const keys = sheets.map(() => crypto.randomUUID());
  const header = sheets.map(() => false);
  let current = -1; // a aba escolhida (a tela já mostra o botão dela)
  let shown = -1; // a aba cuja tabela está carregada (a chave dela é a que ocupa o Rust)
  let text = ""; // texto da aba na tela (para ligar/desligar o cabeçalho sem reler)
  let rev = 0;
  let disposed = false;
  // uma leitura de cada vez: ler uma aba grande custa segundos e centenas de MB, então trocar de aba
  // rápido não dispara leituras em paralelo; ao terminar uma, lê só a última escolhida
  let pending = -1;
  let reading: Promise<void> | null = null;

  const position = (): ReaderPos => ({ page: Math.max(1, current + 1), frac: 0, zoom: null });

  const buttons = sheets.map((s, i) => {
    const b = el("button", s.hidden ? "sh-tab hidden" : "sh-tab", s.name);
    b.title = s.hidden ? `${s.name} (oculta no arquivo)` : s.name;
    if (s.hidden) b.append(el("span", "sh-tab-note", " (oculta)"));
    b.addEventListener("click", () => void show(i));
    tabsEl.append(b);
    return b;
  });

  function report(rows: number) {
    const s = sheets[current];
    hooks.onView(current + 1, sheets.length, 1, false, `Aba ${current + 1} de ${sheets.length} · ${s.name} · ${rows.toLocaleString("pt-BR")} linhas · ${formatBytes(size)}`);
  }

  function forget(i: number) {
    if (i >= 0) void api.csvForget(keys[i]).catch(() => {});
  }

  function show(i: number): Promise<void> {
    if (disposed || i < 0 || i >= sheets.length) return reading ?? Promise.resolve();
    // a aba que já está sendo lida: nada a fazer
    if (reading && i === current && pending < 0) return reading;
    current = i;
    buttons.forEach((b, k) => b.classList.toggle("on", k === i));
    buttons[i].scrollIntoView?.({ block: "nearest", inline: "nearest" });
    headerBox.checked = header[i];
    msg.hidden = true;
    cut.hidden = true;
    hooks.onPosition(position());
    pending = i;
    reading ??= (async () => {
      try {
        while (pending >= 0 && !disposed) {
          const next = pending;
          pending = -1;
          await load(next);
        }
      } finally {
        reading = null;
      }
    })();
    return reading;
  }

  async function load(i: number) {
    try {
      const out = await api.sheetRead(id, i);
      // outra aba foi escolhida enquanto esta era lida: a próxima volta do laço lê aquela
      if (pending >= 0 || disposed) return;
      text = out.text;
      if (out.truncated) {
        cut.hidden = false;
        cut.textContent = `Esta aba é grande demais e foi cortada: a tabela mostra ${out.rows.toLocaleString("pt-BR")} linhas. O resto continua no arquivo.`;
      }
      tableHost.hidden = false;
      panel.show(keys[i], text, { delimiter: ",", header: header[i], decimal: "." }, ++rev);
      report(out.rows);
      // a tabela da aba anterior saiu da tela: o índice dela no Rust é solto (voltar a ela relê)
      if (shown !== i) forget(shown);
      shown = i;
    } catch (e) {
      if (pending >= 0 || disposed) return;
      text = "";
      tableHost.hidden = true;
      // a tabela que estava na tela some com o erro: o índice dela também
      forget(shown);
      shown = -1;
      msg.hidden = false;
      msg.textContent = `Não foi possível ler a aba "${sheets[i].name}": ${e}`;
      hooks.onView(current + 1, sheets.length, 1, false, `Aba ${current + 1} de ${sheets.length} · ${sheets[i].name}`);
    }
  }

  headerBox.addEventListener("change", () => {
    if (current < 0) return;
    header[current] = headerBox.checked;
    if (!tableHost.hidden) panel.show(keys[current], text, { delimiter: ",", header: header[current], decimal: "." }, ++rev);
  });

  exportBtn.addEventListener("click", () => {
    const i = current;
    if (i < 0) return;
    void (async () => {
      try {
        const path = await saveDialog({ defaultPath: exportName(title, sheets[i].name), filters: [{ name: "CSV", extensions: ["csv"] }] });
        if (!path) return;
        // o Rust relê do arquivo (o que está no disco agora, não o que a tabela guardou) e grava
        const out = await api.sheetExport(id, i, path);
        flash(out.truncated ? "Exportado (a aba foi cortada no limite, como na tabela)" : "Aba exportada");
      } catch (e) {
        flash(`Não foi possível exportar: ${e}`);
      }
    })();
  });

  function flash(message: string) {
    wrap.querySelector(".sh-toast")?.remove();
    const t = el("div", "csv-toast sh-toast", message);
    wrap.append(t);
    window.setTimeout(() => t.remove(), 2400);
  }

  // a aba lembrada; sem ela, a primeira visível (uma oculta só abre se for a única)
  const firstVisible = Math.max(0, sheets.findIndex((s) => !s.hidden));
  const wanted = start.page - 1;
  await show(wanted >= 0 && wanted < sheets.length && start.page > 1 ? wanted : firstVisible);

  return {
    pages: sheets.length,
    setZoom: () => {},
    zoomBy: () => {},
    goTo: (page) => void show(Math.round(page) - 1),
    position,
    resize: () => {},
    filter: () => panel.focusFilter(),
    async dispose() {
      disposed = true;
      pending = -1;
      panel.hide();
      wrap.remove();
      for (const k of keys) void api.csvForget(k).catch(() => {});
    },
  };
}
