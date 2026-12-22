import { invoke } from "@tauri-apps/api/core";
import type { Analysis, JsonError } from "./json/tree";

export type ViewMode = "rendered" | "source" | "split" | "only";
export type Language = "auto" | "plain" | "markdown" | "dbml" | "mermaid" | "latex" | "html" | "svg" | "json" | "csv" | "yaml" | "toml";
export type Eol = "lf" | "crlf";
/** O que a aba mostra: o editor ("text") ou um leitor só de leitura. "unknown": tipo de uma versão mais nova. */
/** Atributos de `<html>`/`<body>` que o CSS da página costuma usar. */
export interface HtmlAttrs {
  class: string | null;
  id: string | null;
  lang: string | null;
  dir: string | null;
  style: string | null;
}

/** A página limpa pelo Rust (`core::htmlview`). */
export interface HtmlView {
  html: string;
  css: string;
  root: HtmlAttrs;
  body: HtmlAttrs;
  scripts: number;
  blocked: number;
}

export type TabKind = "text" | "pdf" | "epub" | "docx" | "image" | "sheet" | "unknown";
/** Uma imagem guardada (ou que seria guardada) para o markdown. */
export interface ImageSaved {
  /** O destino para `![](…)`: relativo à pasta da nota ou `file:///…` (nota solta). */
  target: string;
  /** Nome do arquivo (o hash do conteúdo). */
  name: string;
  /** A pasta onde está ou ficará. */
  folder: string;
  /** Já havia um arquivo igual: nada foi (ou será) gravado. */
  reused: boolean;
  size: number;
}
/** Resultado da verificação de um PDF: um trecho comprimido que expande demais é suspeito. */
export type PdfScan = { verdict: "ok" } | { verdict: "suspicious"; packed: number; unpacked: number; at_least: boolean };
/** Entrada do sumário de um EPUB: `spine` é o capítulo (posição na ordem de leitura) para onde aponta. */
export interface TocEntry {
  label: string;
  spine: number | null;
  fragment: string | null;
  depth: number;
}
export interface EpubInfo {
  title: string;
  author: string | null;
  /** Título de cada capítulo, na ordem de leitura. */
  chapters: string[];
  toc: TocEntry[];
}
/** Um capítulo já limpo pelo Rust: HTML sem scripts (imagens como `data:`) e CSS filtrado. */
export interface EpubChapter {
  html: string;
  css: string;
}
/** Identidade do arquivo (do conteúdo, não do caminho) e a última posição de leitura lembrada para ele. */
export interface ReaderMemo {
  key: string;
  pos: unknown | null;
}
/** Situação do arquivo de uma aba de leitura. `mtime` em milissegundos desde 1970. */
export type FileStatus = { status: "ok"; size: number; mtime: number } | { status: "missing" };
export type Encoding = "utf8" | "utf8-bom" | "utf16le" | "utf16be" | "windows1252";

/** Uma célula do CSV: `from`/`to` são o trecho no texto (UTF-16, aspas incluídas). */
export interface CsvCellOut {
  from: number;
  to: number;
  value: string;
  cut?: boolean;
  quoted: boolean;
}
export interface CsvRowOut {
  /** Linha do arquivo (a posição na tabela pode ser outra, se ordenada ou filtrada). */
  index: number;
  /** Linha do texto (a partir de 0) em que o registro começa (com quebra de linha dentro de uma célula, não é `index`). */
  line: number;
  from: number;
  to: number;
  cells: CsvCellOut[];
}
export type CsvColType = "empty" | "number" | "date" | "text";
/** Uma aba de dados de uma planilha (xlsx, xls, ods). */
export interface SheetInfo {
  name: string;
  /** Oculta no arquivo de origem. */
  hidden: boolean;
}

/** Uma aba da planilha convertida em CSV. */
export interface SheetText {
  text: string;
  rows: number;
  cols: number;
  /** Passou de um limite (células ou tamanho do texto) e o texto não tem tudo. */
  truncated: boolean;
}

export interface CsvInfo {
  /** Linhas na visão (depois do filtro). */
  rows: number;
  /** Linhas de dados do arquivo, antes do filtro. */
  total: number;
  cols: number;
  delimiter: string;
  unterminated: boolean;
  types: CsvColType[];
  header: CsvRowOut | null;
}
export interface CsvStats {
  count: number;
  numeric: number;
  skipped: number;
  sum: number;
  avg: number | null;
  min: number | null;
  max: number | null;
}
export interface CsvLocated {
  row: number;
  col: number;
  view: number | null;
}
/** Mudança de estrutura da tabela: posições de linha são da visão (as da tela), as de coluna do arquivo. */
export type CsvOp =
  | { op: "insertRows"; pos: number | null; after: boolean; count: number }
  | { op: "deleteRows"; from: number; to: number }
  | { op: "insertCol"; at: number }
  | { op: "deleteCols"; cols: number[] }
  | { op: "moveCol"; from: number; to: number }
  | { op: "sortFile"; col: number; desc: boolean; header: boolean; decimal: string };

/** Uma troca no texto do CSV (UTF-16, do texto que foi indexado): sai de `csvEdit`. */
export interface CsvEditOut {
  from: number;
  to: number;
  insert: string;
}
export interface CsvSort {
  col: number;
  desc: boolean;
}
export interface CsvFilter {
  col: number | null;
  text: string;
}

export interface SearchOptions {
  case_sensitive: boolean;
  whole_word: boolean;
  regex: boolean;
}

export interface SearchMatch {
  /** Intervalo no texto (UTF-16, como o CodeMirror). */
  start: number;
  end: number;
  line: number;
  col: number;
  preview: string;
  preview_start: number;
  preview_end: number;
  replacement: string | null;
}

export interface TabHits {
  id: string;
  hits: { matches: SearchMatch[]; total: number };
}

/** Data, tamanho e hash do arquivo na última vez que o Fullpad o leu ou gravou (opaco para a UI). */
export interface DiskStamp {
  mtime: number;
  size: number;
  hash: number;
}

export type DiskState = "unchanged" | "changed" | "missing";

export interface Reloaded {
  text: string;
  encoding: Encoding;
  eol: Eol;
  stamp: DiskStamp;
}

export interface TabState {
  id: string;
  title: string;
  path: string | null;
  /** Carimbo do arquivo real (do Rust; a UI só o repassa e o atualiza ao salvar e recarregar). */
  disk?: DiskStamp;
  cursor: number;
  scroll: number;
  /**
   * Visão do arquivo: "source" = só código; "rendered" = markdown renderizado no próprio texto (no DBML,
   * o diagrama ao lado); "split" = código e visão renderizada lado a lado.
   */
  mode: ViewMode;
  language: Language;
  eol: Eol;
  encoding: Encoding;
  dirty: boolean;
  /** Janela onde a aba está ("main" é a principal). */
  window: string;
  /** A visão renderizada está numa janela própria. */
  detached: boolean;
  /** Painel (grupo de abas) da janela em que a aba aparece. */
  group: number;
  /** Nota de versão: fechar apaga de vez, sem ir para o histórico de abas fechadas. */
  release_notes?: boolean;
  /** Ausente nas abas de texto. PDF/EPUB são só de leitura: o arquivo nunca é gravado. */
  kind?: TabKind;
  /** Posição de leitura (`ReaderPos`, validada em `reader/pos.ts`); o Rust a guarda sem interpretar. */
  reader?: unknown;
  /** Escolhas da visão de CSV (`CsvSettings`, validadas em `csv/settings.ts`); o Rust as guarda sem interpretar. */
  csv?: unknown;
  /** Aba fixada: alfinete no lugar do ×, à esquerda, imune a "Fechar todas/outras/salvos". */
  pinned?: boolean;
  /** Linguagem de código escolhida à mão (só destaque de sintaxe); ausente = a da extensão. */
  code_lang?: string;
  /**
   * Arquivo de texto grande em modo de lotes: o texto não está em `notes/`, fica no disco e o editor só
   * tem os lotes perto da tela. `cursor` guarda a **linha** (a partir de 0), não um deslocamento.
   */
  large?: boolean;
}

export interface Session {
  version: number;
  tabs: TabState[];
  active: string | null;
}

export interface Startup {
  session: Session;
  active_text: string;
  /** Grade de painéis gravada para esta janela (a UI a valida). */
  layout: unknown;
  /** A janela está com "Manter no topo". */
  on_top: boolean;
  /** A janela é um post-it (captura rápida). */
  postit: boolean;
  /** Build de desenvolvimento (convive com o app instalado: outra pasta de dados, sem atualização). */
  dev?: boolean;
}

export interface ClosedTab {
  tab: TabState;
  closed_at: number;
}

export interface WindowInfo {
  label: string;
  name: string;
}

/** Arquivo grande aberto (`large_*`): o que o índice já sabe dele. */
/** `safe`: temporário + renomear (reescreve o arquivo todo); `direct`: no próprio arquivo, só a cauda. */
export type SaveMode = "safe" | "direct";
/** O que salvar custaria (`large_save_plan`). */
export interface SavePlan {
  edited: number;
  /** Dos editados, os que mudaram de tamanho em bytes. */
  resized: number;
  size: number;
  /** Bytes que a escrita direta regravaria (`0` se nenhum lote mudou de tamanho). */
  direct_bytes: number;
}
export interface LargeInfo {
  size: number;
  encoding: Encoding;
  eol: Eol;
  /** Lotes já indexados. */
  batches: number;
  /** Linhas contadas até agora (definitivo quando `done`). */
  lines: number;
  done: boolean;
  /** Bytes que o índice já percorreu. */
  indexed: number;
  edited_batches: number;
  /** Há alterações guardadas de outra versão do arquivo: não se aplicam. */
  orphaned: boolean;
  error: string | null;
  path: string;
  /** Salvando: bytes gravados e total (`0` sem salvar em andamento). */
  save_done: number;
  save_total: number;
}
/** Um lote para o editor. `breaks` são os `\n` virtuais (cortes de linha gigante), em UTF-16 dentro de `text`. */
export interface LargeBatch {
  index: number;
  /** Linha (a partir de 0) em que o lote começa. */
  start_line: number;
  lines: number;
  text: string;
  breaks: number[];
  /** Bytes inválidos para a codificação: o lote só pode ser lido. */
  lossy: boolean;
  edited: boolean;
  count: number;
  done: boolean;
}
export interface LargeEdit {
  edited: boolean;
  lines: number;
  total_lines: number;
  dirty: boolean;
}
export interface LargeHit {
  /** Linha e coluna (UTF-16), a partir de 0. */
  line: number;
  col: number;
  len: number;
  preview: string;
  preview_start: number;
  preview_end: number;
}
export type LargeProbe = { kind: "normal" } | { kind: "large" } | { kind: "utf16"; size: number };
export interface LargeSaved {
  stamp: DiskStamp;
  info: LargeInfo;
  path: string;
  title: string;
}
export interface LargeSearchEnd {
  total: number;
  truncated: boolean;
  cancelled: boolean;
}

export const api = {
  /** Sessão da janela que pergunta: só as abas dela. */
  loadStartup: () => invoke<Startup>("load_startup"),
  readNote: (id: string) => invoke<string>("read_note", { id }),
  saveNote: (id: string, text: string) => invoke<void>("save_note", { id, text }),
  /** Histórico do desfazer gravado para a aba (`null`: não há); conferido por `undopersist.ts` antes de usar. */
  undoLoad: (id: string) => invoke<string | null>("undo_load", { id }),
  undoSave: (id: string, json: string) => invoke<void>("undo_save", { id, json }),
  undoDiscard: (id: string) => invoke<void>("undo_discard", { id }),
  /** Apaga todo histórico do desfazer guardado (opção desligada). */
  undoClear: () => invoke<void>("undo_clear"),
  /** Envia as abas desta janela (na ordem dela) e a ativa. */
  saveWindow: (tabs: TabState[], active: string | null, layout: unknown) => invoke<void>("save_window", { tabs, active, layout }),
  listWindows: () => invoke<WindowInfo[]>("list_windows"),
  /** `to`: rótulo de uma janela aberta ou "new". Devolve o rótulo de destino. */
  moveTab: (tab: TabState, to: string) => invoke<string>("move_tab", { tab, to }),
  /** Cria em segundo plano a janela reserva: arrastar uma aba para fora fica instantâneo. */
  /** "Manter no topo" da janela que chama (gravado na sessão). */
  setOnTop: (onTop: boolean) => invoke<void>("set_on_top", { onTop }),
  /** Nota rápida (post-it) em janela própria, ao lado das que já estão abertas. */
  newPostit: () => invoke<string>("new_postit"),
  /** Manda uma aba de texto desta janela para um post-it novo. Devolve o rótulo dele. */
  tabToPostit: (tab: TabState) => invoke<string>("tab_to_postit", { tab }),
  /** Traz todos os post-its para a frente (mostra os minimizados). Devolve quantos são. */
  postitsToFront: () => invoke<number>("postits_to_front"),
  prewarm: () => invoke<void>("prewarm"),
  /** Começou a arrastar uma aba para fora da barra: mostra a sombra no ponteiro (tela, px físicos). */
  dragStart: (title: string, x: number, y: number, gx: number, gy: number, selfDrag: boolean) =>
    invoke<void>("drag_start", { title, x, y, gx, gy, selfDrag }),
  dragMove: (title: string, x: number, y: number) => invoke<void>("drag_move", { title, x, y }),
  dragCancel: () => invoke<void>("drag_cancel"),
  /** Soltou a aba na tela: vai para a barra de outra janela ou vira uma janela nova ali. Devolve o destino. */
  dropTab: (tab: TabState, x: number, y: number, gx: number, gy: number) => invoke<string>("drop_tab", { tab, x, y, gx, gy }),
  /** A janela sob o ponteiro aceita (ou não) a aba arrastada de outra janela onde ele está. */
  dragAccept: (accept: boolean) => invoke<void>("drag_accept", { accept }),
  /** Esta janela terminou de carregar e pode aparecer. */
  windowReady: () => invoke<void>("window_ready"),
  newWindow: () => invoke<string>("new_window"),
  /** Abre a janela com a visão renderizada da aba (`lang`: "markdown", "dbml" ou "json"). */
  openPreview: (tab: string, lang: string) => invoke<void>("open_preview", { tab, lang }),
  previewInfo: () => invoke<{ owner: string; tab: string; lang: string }>("preview_info"),
  closePreview: (tab: string) => invoke<void>("close_preview", { tab }),
  /** Arquivos pedidos na linha de comando que ainda não foram abertos (só a janela principal usa). */
  takeOpenPaths: () => invoke<string[]>("take_open_paths"),
  /** Versão nova disponível (ou `null`). */
  checkUpdate: () => invoke<{ version: string; current: string; notes: string | null } | null>("check_update"),
  downloadUpdate: () => invoke<void>("download_update"),
  /** Instala a versão baixada: o app encerra. Grave tudo antes. */
  installUpdate: () => invoke<void>("install_update"),
  /** Nota nova com a nota de versão do app em execução. */
  releaseNotes: () => invoke<{ tab: TabState; text: string }>("release_notes"),
  /** A nota de versão, só na primeira abertura depois de uma atualização. */
  /** Nota só de leitura com o histórico completo de versões. */
  openChangelog: () => invoke<{ tab: TabState; text: string }>("open_changelog"),
  startupReleaseNotes: () => invoke<{ tab: TabState; text: string } | null>("startup_release_notes"),
  exitApp: () => invoke<void>("exit_app"),
  newNote: () => invoke<TabState>("new_note"),
  closeNote: (id: string) => invoke<void>("close_note", { id }),
  /** Abas fechadas recentemente (a mais nova primeiro). */
  listClosed: (limit?: number) => invoke<ClosedTab[]>("list_closed", { limit }),
  /** Reabre uma aba fechada nesta janela. */
  restoreTab: (id: string) => invoke<{ tab: TabState; text: string }>("restore_tab", { id }),
  /** Abre um PDF/EPUB como aba de leitura. Não lê o arquivo: isso é `readerRead`, depois do clique em "Carregar". */
  openReader: (path: string) => invoke<TabState>("open_reader", { path }),
  /** Existe? Tamanho e data (só metadados). */
  readerInfo: (id: string) => invoke<FileStatus>("reader_info", { id }),
  /** Identidade do arquivo e a posição de leitura lembrada para ele (lê só o começo e o fim). */
  readerMemo: (id: string) => invoke<ReaderMemo>("reader_memo", { id }),
  /** Lembra a posição de leitura do arquivo (`key` vem de `readerMemo`). */
  readerRemember: (key: string, pos: unknown) => invoke<void>("reader_remember", { key, pos }),
  /** Abre o EPUB da aba: título, capítulos e sumário (não lê os capítulos). */
  epubOpen: (id: string) => invoke<EpubInfo>("epub_open", { id }),
  /** O texto puro de um capítulo do EPUB aberto (para a busca no livro). */
  epubText: (id: string, index: number) => invoke<string>("epub_text", { id, index }),
  /** Um capítulo do EPUB aberto, limpo pelo Rust (`index` é a posição na ordem de leitura). */
  epubChapter: (id: string, index: number) => invoke<EpubChapter>("epub_chapter", { id, index }),
  /** Procura bomba de compressão no PDF (no Rust, antes de o pdf.js tocar nele). */
  readerCheck: (id: string) => invoke<PdfScan>("reader_check", { id }),
  /** A imagem de uma aba de imagem, inteira (o Rust recusa o que não é imagem ou é grande demais). */
  imageView: (id: string) => invoke<ArrayBuffer>("image_view", { id }),
  /** Falha com o motivo se o SVG não deve ser desenhado (grande demais, entidades, `<use>` demais). */
  svgCheck: (text: string) => invoke<void>("svg_check", { text }),
  /** A página limpa para a visão de HTML; `base` é a pasta do arquivo da aba. */
  htmlPreview: (text: string, base: string | null) => invoke<HtmlView>("html_preview", { text, base }),
  /** Faixa de bytes do arquivo da aba, em binário cru (o Rust limita o tamanho de cada chamada). */
  readerRead: (id: string, offset: number, len: number) => invoke<ArrayBuffer>("reader_read", { id, offset, len }),
  /** O arquivo mudou de lugar: aponta a aba para o novo caminho (mesmo tipo). Devolve a aba atualizada. */
  readerRelocate: (id: string, path: string) => invoke<TabState>("reader_relocate", { id, path }),
  openFile: (path: string) => invoke<{ tab: TabState; text: string }>("open_file", { path }),
  /** Analisa o JSON (nós com posições UTF-16, dicas de valor). Em erro, `doc` é nulo. */
  jsonAnalyze: (text: string, lenient = true) => invoke<Analysis>("json_analyze", { text, lenient }),
  /** Busca global: resultados nas abas pedidas (só as que têm). Rejeita com a mensagem se a expressão for inválida. */
  searchTabs: (ids: string[], query: string, options: SearchOptions, replace: string | null) =>
    invoke<TabHits[]>("search_tabs", { ids, query, options, replace }),
  /** YAML ou TOML: a mesma análise do JSON (`format`: "yaml" | "toml"). */
  dataAnalyze: (format: string, text: string) => invoke<Analysis>("data_analyze", { format, text }),
  /** YAML ou TOML: só valida. */
  dataCheck: (format: string, text: string) => invoke<JsonError | null>("data_check", { format, text }),
  /** Só valida: o erro (com posição) ou `null`. */
  jsonCheck: (text: string) => invoke<JsonError | null>("json_check", { text }),
  /** Formata (`indent`: "2", "4", "tab" ou "min"). Rejeita com o `JsonError` se o texto for inválido. */
  jsonFormat: (text: string, indent: string, sortKeys: boolean) =>
    invoke<{ Ok: string } | { Err: JsonError }>("json_format", { text, indent, sortKeys }),
  /** Separador do CSV pela estrutura do texto (`ext`: extensão do arquivo; `tsv` manda no tab). */
  csvDetect: (text: string, ext: string | null) => invoke<string>("csv_detect", { text, ext }),
  /** Indexa o CSV da aba no Rust e monta a visão (ordem e filtro). */
  csvLoad: (tab: string, text: string, delimiter: string, header: boolean, decimal: string, sort: CsvSort | null, filter: CsvFilter | null) =>
    invoke<CsvInfo>("csv_load", { tab, text, delimiter, header, decimal, sort, filter }),
  /** Solta o índice de uma tabela que saiu da tela (aba de planilha trocada ou fechada). */
  csvForget: (tab: string) => invoke<void>("csv_forget", { tab }),
  /** As abas de dados da planilha da aba, na ordem do arquivo. */
  sheetOpen: (id: string) => invoke<SheetInfo[]>("sheet_open", { id }),
  /** Uma aba da planilha como CSV (vírgula, aspas do RFC 4180), alinhada ao A1. */
  sheetRead: (id: string, index: number) => invoke<SheetText>("sheet_read", { id, index }),
  /** Grava a aba como CSV (UTF-8 com BOM) direto no Rust; o texto não vem para a janela (`text` vazio). */
  sheetExport: (id: string, index: number, path: string) => invoke<SheetText>("sheet_export", { id, index, path }),
  /** Refaz a visão do CSV já carregado, sem reenviar o texto. */
  csvView: (tab: string, header: boolean, decimal: string, sort: CsvSort | null, filter: CsvFilter | null) =>
    invoke<CsvInfo>("csv_view", { tab, header, decimal, sort, filter }),
  /** Linhas `[from, from + count)` da visão (até 500 por chamada). */
  csvRows: (tab: string, from: number, count: number) => invoke<CsvRowOut[]>("csv_rows", { tab, from, count }),
  /** Estatísticas das linhas `[from, to)` da visão nas colunas `[colFrom, colTo)`. */
  csvStats: (tab: string, from: number, to: number, colFrom: number, colTo: number, decimal: string) =>
    invoke<CsvStats>("csv_stats", { tab, from, to, colFrom, colTo, decimal }),
  /** A célula sob uma posição do código e onde ela está na tabela. */
  /** A linha da tabela do registro que cobre a linha `line` do texto (a partir de 0); liga a rolagem do código à da tabela. */
  csvRowForLine: (tab: string, line: number) => invoke<number | null>("csv_row_for_line", { tab, line }),
  csvLocate: (tab: string, pos: number) => invoke<CsvLocated | null>("csv_locate", { tab, pos }),
  /** O que trocar no texto para gravar estes valores (`row` é a linha do arquivo, `RowOut.index`). */
  csvStructure: (tab: string, op: CsvOp) => invoke<CsvEditOut[]>("csv_structure", { tab, op }),
  csvEdit: (tab: string, edits: { row: number; col: number; value: string }[]) => invoke<CsvEditOut[]>("csv_edit", { tab, edits }),
  /** Uma célula do arquivo, para levar o cursor do código até ela. */
  csvCell: (tab: string, row: number, col: number) => invoke<CsvCellOut | null>("csv_cell", { tab, row, col }),
  /** Bytes de uma imagem local citada no JSON (só extensões de imagem, até 8 MB). */
  jsonPreviewImage: (value: string, base: string | null) => invoke<ArrayBuffer>("json_preview_image", { value, base }),
  /** Os bytes de uma imagem local do markdown (mesmas regras do JSON: só extensões de imagem, até 8 MB). */
  imageRead: (src: string, base: string | null) => invoke<ArrayBuffer>("json_preview_image", { value: src, base }),
  /** Guarda a imagem colada na pasta da aba (reaproveita uma igual) e devolve o destino para `![](…)`. */
  imageSave: (tab: string, bytes: Uint8Array) => invoke<ImageSaved>("image_save", bytes, { headers: { "x-tab": tab } }),
  /** Copia um arquivo de imagem solto para a pasta da aba. `dryRun`: só diz onde ficaria e se já existe igual. */
  imageImport: (tab: string, path: string, dryRun: boolean) => invoke<ImageSaved>("image_import", { id: tab, path, dryRun }),
  /** Lê os arquivos que o texto inclui com `!include` (e os que eles incluem). `base`: pasta do arquivo da aba. */
  dbmlIncludes: (text: string, base: string | null, root: string | null = null, rootText: string | null = null, own: string | null = null) =>
    invoke<{ parts: { file: string; line: number; text: string; path: string; context?: boolean }[]; issues: { line: number; message: string }[] }>("dbml_includes", { text, base, root, rootText, own }),
  /** O caminho completo do arquivo de um `!include "x"` (relativo à pasta `base`), ou erro se não existe ou é recusado. */
  dbmlIncludePath: (written: string, base: string) => invoke<string>("dbml_include_path", { written, base }),
  /** Abre um link (http, https ou mailto) no navegador do sistema. */
  openUrl: (url: string) => invoke<void>("open_url", { url }),
  /** Põe o arquivo da aba na área de transferência como arquivo (colar no Explorer). Só no Windows. */
  copyFile: (id: string) => invoke<void>("copy_file", { id }),
  /** Abre a pasta do arquivo da aba no gerenciador de arquivos, com ele selecionado. */
  revealFile: (id: string) => invoke<void>("reveal_file", { id }),
  renameFile: (id: string, name: string) => invoke<TabState>("rename_file", { id, name }),
  /** Grava uma imagem ao lado do markdown exportado e devolve o destino a escrever nele. */
  exportImage: (markdown: string, bytes: number[]) => invoke<string>("export_image", { markdown, bytes }),
  exportFile: (path: string, bytes: number[]) => invoke<void>("export_file", { path, bytes }),
  /**
   * Grava o arquivo da aba. Sem `force`, o erro que começa por `conflito:` diz que o arquivo mudou
   * fora do Fullpad depois de aberto; devolve o carimbo do arquivo gravado.
   */
  saveFile: (id: string, path: string, text: string, encoding: Encoding, eol: Eol, force = false) =>
    invoke<DiskStamp>("save_file", { id, path, text, encoding, eol, force }),
  /** O arquivo da aba mudou fora do Fullpad? (só confere; não altera nada) */
  fileCheck: (id: string) => invoke<DiskState>("file_check", { id }),
  /** Relê o arquivo da aba do disco (texto, codificação, quebras de linha e carimbo). */
  fileReload: (id: string) => invoke<Reloaded>("file_reload", { id }),
  /** Ficar com o texto da aba: o arquivo de agora vira a referência e o próximo Salvar não pergunta. */
  fileKeep: (id: string) => invoke<DiskStamp | null>("file_keep", { id }),
  // ---- arquivos grandes (modo de lotes) ----
  /** O arquivo abre em modo grande? Só metadados quando é pequeno. */
  largeProbe: (path: string) => invoke<LargeProbe>("large_probe", { path }),
  largeOpen: (path: string) => invoke<{ tab: TabState; info: LargeInfo }>("large_open", { path }),
  /** Liga o arquivo de uma aba grande que já está na sessão (reinício, lixeira). */
  largeAttach: (id: string) => invoke<LargeInfo>("large_attach", { id }),
  largeInfo: (id: string) => invoke<LargeInfo>("large_info", { id }),
  largeStart: (id: string) => invoke<LargeInfo>("large_start", { id }),
  largeBatch: (id: string, index: number) => invoke<LargeBatch>("large_batch", { id, index }),
  /** Em que lote está a linha (a partir de 0): só soma as linhas dos lotes. */
  largeLocate: (id: string, line: number) => invoke<{ batch: number; start_line: number }>("large_locate", { id, line }),
  largeEdit: (id: string, index: number, text: string) => invoke<LargeEdit>("large_edit", { id, index, text }),
  /** Só data e tamanho do arquivo no disco; nunca o lê. */
  largeCheck: (id: string) => invoke<DiskState>("large_check", { id }),
  /** Salva (copia o original em fluxo trocando só os lotes editados). `path` diferente: "Salvar como". */
  largeSave: (id: string, path: string | null, mode: SaveMode = "safe") => invoke<LargeSaved>("large_save", { id, path, mode }),
  largeSavePlan: (id: string) => invoke<SavePlan>("large_save_plan", { id }),
  largeSaveProgress: (id: string) => invoke<{ done: number; total: number }>("large_save_progress", { id }),
  /** Descarta as alterações e relê o arquivo do disco. */
  largeReload: (id: string) => invoke<LargeInfo>("large_reload", { id }),
  largeDiscard: (id: string) => invoke<LargeInfo>("large_discard", { id }),
  /** Busca em fluxo: os resultados chegam pelo evento `large-hits`; devolve o fim. */
  largeSearch: (id: string, search: string, query: string, opts: SearchOptions) =>
    invoke<LargeSearchEnd>("large_search", { id, search, query, opts }),
  largeSaveCancel: (id: string) => invoke<void>("large_save_cancel", { id }),
  largeCancel: (search: string) => invoke<void>("large_cancel", { search }),
  /** Layout do diagrama (`.dbmlx`): a cópia de trabalho (alterações não salvas) ou o arquivo ao lado. */
  layoutLoad: (id: string) => invoke<LayoutState>("layout_load", { id }),
  /** Entende um texto de layout sem tocar no disco. */
  layoutParse: (text: string) => invoke<LayoutState>("layout_parse", { text }),
  /** Aplica uma edição a um texto de layout sem gravar (o JSON acompanha o arrasto). */
  layoutApply: (text: string, edit: LayoutEdit) => invoke<string>("layout_apply", { text, edit }),
  /** Grava o texto do layout como está, na cópia de trabalho (o Salvar consolida). */
  layoutWrite: (id: string, text: string) => invoke<void>("layout_write", { id, text }),
  /** Aplica tabelas arrastadas, vista e renomes ao layout e grava na cópia de trabalho. */
  layoutEdit: (id: string, edit: LayoutEdit) => invoke<LayoutState>("layout_edit", { id, edit }),
  /** Salvar: a cópia de trabalho passa para o arquivo ao lado de `path`; sem `force`, recusa com `conflito:` se ele mudou fora. */
  layoutCommit: (id: string, path: string, base: DiskStamp | null, force: boolean) =>
    invoke<DiskStamp | null>("layout_commit", { id, path, base, force }),
  /** Joga fora as alterações do layout (volta o arquivo ao lado). */
  layoutDiscard: (id: string) => invoke<void>("layout_discard", { id }),
};

export interface LayoutViewport {
  x: number;
  y: number;
  zoom: number;
}
export interface LayoutPos {
  x: number;
  y: number;
}
export interface LayoutGroupRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface LayoutState {
  text: string | null;
  /** Carimbo do arquivo de layout ao lado (para o Salvar conferir mudança externa). */
  base: DiskStamp | null;
  /** O texto é a cópia de trabalho: há alterações não salvas. */
  draft: boolean;
  viewport: LayoutViewport | null;
  tables: Record<string, LayoutPos>;
  /** Molduras de grupo guardadas (por nome do grupo). */
  groups: Record<string, LayoutGroupRect>;
  /** Layout que não se entende (JSON inválido etc.): o diagrama usa o posicionamento automático. */
  error: string | null;
}
export interface LayoutEdit {
  viewport?: LayoutViewport;
  tables?: Record<string, LayoutPos>;
  groups?: Record<string, LayoutGroupRect>;
  /** Tabelas renomeadas no DBML (id antigo → novo): a posição acompanha. */
  rename_tables?: Record<string, string>;
  rename_groups?: Record<string, string>;
}
