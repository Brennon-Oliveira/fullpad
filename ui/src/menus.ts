import { type ThemePref, setThemePref, themePref } from "./theme";
import type { Language, ViewMode } from "./api";
import { type CsvSettings, DELIMITERS, delimiterName } from "./csv/settings";
import { NO_CODE_LANG, pickableLanguages } from "./codelangs";
import type { Lang } from "./language";
import { type MenuItem, closeMenu, showMenu } from "./popup";
import { BLOCK_LABELS } from "./mdformat";
import type { FeedbackType } from "./feedback";
import { ZOOM_PRESETS } from "./zoom";

export interface MenuActions {
  newNote(): void;
  newWindow(): void;
  /** Nota rápida: janela pequena, sempre no topo (o atalho global abre a mesma). */
  newPostit(): void;
  /** Manda a aba atual para uma nota adesiva (post-it) nova. */
  tabToPostit(): void;
  /** Traz todas as notas adesivas para a frente. */
  postitsToFront(): void;
  tabToNewWindow(): void;
  openFile(): void;
  save(): void;
  saveAs(): void;
  saveAll(): void;
  /** Relê o arquivo da aba do disco (F5 / Ctrl+R). */
  reloadFromDisk(): void;
  globalSearch(): void;
  /** `undefined` volta ao automático (extensão); `NO_CODE_LANG` desliga o destaque. */
  setCodeLang(v: string | undefined): void;
  closeTab(): void;
  reopenTab(): void;
  history(): void;
  exportHtml(): void;
  exportPdf(): void;
  copyHtml(): void;
  /** Converte o documento ou o markdown atual e salva no formato escolhido. */
  convertTo(format: ConvertFormat): void;
  exit(): void;
  undo(): void;
  redo(): void;
  /** Editar > "Lembrar o desfazer ao fechar": liga ou desliga guardar o histórico do desfazer. */
  togglePersistUndo(): void;
  selectAll(): void;
  find(): void;
  replace(): void;
  gotoLine(): void;
  /** Formata o markdown pela seleção (`bold`, `italic`, `strike`, `code`, `link`, `clear` ou um tipo de bloco). */
  formatMd(id: string): void;
  openPalette(): void;
  gotoSymbol(): void;
  commandPalette(): void;
  togglePreview(): void;
  toggleSplit(): void;
  setView(m: ViewMode): void;
  toggleDetached(): void;
  /** F2 no DBML: renomeia o símbolo sob o cursor (tabela, coluna, enum, valor, grupo) com as referências. */
  renameSymbol(): void;
  /** DBML > "Referência DBMLX (para IA)": abre o guia da linguagem numa nota nova. */
  dbmlxReference(): void;
  /** "Ver layout" / "Ver diagrama" do `.dbmlx`. */
  toggleLayoutView(): void;
  toggleWrap(): void;
  toggleLineNumbers(): void;
  toggleOnTop(): void;
  toggleOutline(): void;
  toggleOutlinePinned(): void;
  setOutlineSide(side: "left" | "right"): void;
  splitRight(): void;
  splitDown(): void;
  setLanguage(l: Language): void;
  checkUpdates(): void;
  releaseNotes(): void;
  changelog(): void;
  /** A versão instalada (vazia até o app responder). */
  version(): string;
  openRepo(): void;
  openReleases(): void;
  /** Abre o formulário de bugs e sugestões no navegador. */
  feedback(type: FeedbackType): void;
  formatJson(): void;
  formatJsonSelection(): void;
  minifyJson(): void;
  sortJson(): void;
  setJsonIndent(v: string): void;
  setCsvDelimiter(v: string): void;
  setCsvHeader(v: boolean): void;
  setCsvDecimal(v: string): void;
  expandJson(): void;
  collapseJson(): void;
  copyJsonPath(): void;
  readerLoad(): void;
  readerLocate(): void;
  readerQuote(): void;
  zoomIn(): void;
  zoomOut(): void;
  setZoom(percent: number): void;
  /** Estado atual para marcar checks e desabilitar itens. */
  current(): {
    language: Language;
    lang: Lang;
    view: ViewMode;
    detached: boolean;
    previewAvailable: boolean;
    /** Layout do diagrama (`.dbmlx` e DBML avulso): `null` se a aba não guarda layout; senão se o JSON está à vista. */
    layout: "open" | "closed" | null;
    /** Falso na nota de versão e nas abas de leitura: Salvar e Salvar como ficam desabilitados. */
    canSave: boolean;
    /** A aba está ligada a um arquivo de texto: dá para recarregá-lo do disco. */
    canReload: boolean;
    wrap: boolean;
    lineNumbers: boolean;
    /** "Lembrar o desfazer ao fechar" está ligado. */
    persistUndo: boolean;
    /** A janela está com "Manter no topo". */
    onTop: boolean;
    /** A aba atual pode virar nota adesiva (texto editável, fora de um post-it). */
    canPostit: boolean;
    outline: { on: boolean; pinned: boolean; side: "left" | "right" };
    jsonIndent: string;
    /** Escolhas do CSV da aba e o separador que a detecção achou (vale quando a escolha é automática). */
    csv: CsvSettings;
    csvDetected: string;
    hasSelection: boolean;
    /** Destaque de sintaxe do texto: o escolhido à mão (`undefined` = automático) e o que vale agora (`null` = nenhum). */
    codeLang: { chosen: string | undefined; effective: string | null };
    treeOn: boolean;
    zoom: number;
  };
}

/** Linguagens cuja visão renderizada fica sempre ao lado do código (diagrama, árvore). */
/** Formatos que mostram uma árvore ao lado do código (JSON, YAML e TOML). */
export const isTree = (l: Lang) => l === "json" || l === "yaml" || l === "toml";
export const sideOnly = (l: Lang) => l === "dbml" || l === "mermaid" || l === "latex" || isWeb(l) || isTree(l);
/** HTML e SVG: a visão segura ao lado do código (sem janela separada). */
export const isWeb = (l: Lang) => l === "html" || l === "svg";

/** Opções de visão do arquivo (menu Visualizar e botão da barra de status). */
/** `withLayout`: inclui "Ver layout"/"Ver diagrama" (só o menu Visualizar; o botão da barra de status já o tem ao lado). */
export function viewItems(a: MenuActions, withLayout = false): MenuItem[] {
  const c = a.current();
  const off = !c.previewAvailable;
  const item = (label: string, mode: ViewMode, shortcut?: string): MenuItem => ({
    label,
    shortcut,
    checked: !c.detached && (c.view === mode || (sideOnly(c.lang) && mode === "split" && c.view === "rendered")),
    disabled: off,
    action: () => a.setView(mode),
  });
  const layout: MenuItem[] = withLayout && c.layout ? [{ label: c.layout === "open" ? "Ver diagrama" : "Ver layout", action: a.toggleLayoutView }, "sep"] : [];
  const detach: MenuItem[] = [
    "sep",
    { label: c.lang === "dbml" || c.lang === "mermaid" ? "Diagrama em janela separada" : c.lang === "latex" ? "Equações em janela separada" : isTree(c.lang) ? "Árvore em janela separada" : "Preview em janela separada", checked: c.detached, disabled: off, action: a.toggleDetached },
  ];
  if (c.lang === "dbml" || c.lang === "mermaid") return [...layout, item("Somente diagrama", "only"), item("Somente código", "source"), item("Código e diagrama lado a lado", "split", "Ctrl+E"), ...detach];
  if (c.lang === "latex") return [item("Somente código", "source"), item("Código e equações lado a lado", "split", "Ctrl+E"), ...detach];
  if (isWeb(c.lang)) return [item("Somente visualização", "only"), item("Somente código", "source"), item("Código e visualização lado a lado", "split", "Ctrl+E")];
  if (c.lang === "json") return [item("Somente código", "source"), item("Código e árvore lado a lado", "split", "Ctrl+E"), ...detach];
  if (isTree(c.lang)) return [item("Somente código", "source"), item("Código e árvore lado a lado", "split", "Ctrl+E")];
  if (c.lang === "csv") return [item("Somente tabela", "rendered", "Ctrl+E"), item("Somente código", "source"), item("Tabela e código lado a lado", "split", "Ctrl+Shift+E")];
  return [
    item("Somente código", "source"),
    item("Preview no próprio texto", "rendered", "Ctrl+E"),
    item("Código e preview lado a lado", "split", "Ctrl+Shift+E"),
    ...detach,
  ];
}

/** Submenu "Exportar" do markdown (Arquivo, menu da aba e menu do conteúdo). */
export type ConvertFormat = "md" | "docx" | "odt" | "ott";

const CONVERT_LABEL: Record<ConvertFormat, string> = { md: "Markdown…", docx: "DOCX (Word)…", odt: "ODT…", ott: "OTT (modelo)…" };

const convertItems = (a: Pick<MenuActions, "convertTo">, formats: ConvertFormat[]): MenuItem[] => formats.map((f) => ({ label: CONVERT_LABEL[f], action: () => a.convertTo(f) }));

/** "Exportar" de um documento (DOCX, ODT, OTT): os formatos para os quais ele se converte. */
export function documentExportItem(a: Pick<MenuActions, "convertTo">): MenuItem {
  return { label: "Exportar", submenu: convertItems(a, ["md", "docx", "odt", "ott"]) };
}

export function exportItem(a: Pick<MenuActions, "exportHtml" | "exportPdf" | "copyHtml" | "convertTo">, enabled: boolean): MenuItem {
  return {
    label: "Exportar",
    disabled: !enabled,
    submenu: [
      { label: "HTML…", action: a.exportHtml },
      { label: "PDF…", action: a.exportPdf },
      ...convertItems(a, ["docx", "odt", "ott"]),
      "sep",
      { label: "Copiar como HTML", action: a.copyHtml },
    ],
  };
}

/** Itens do menu "JSON" (também usados no botão direito sobre o código). */
export function jsonItems(a: MenuActions): MenuItem[] {
  const c = a.current();
  const off = c.lang !== "json";
  const indent = (label: string, v: string): MenuItem => ({ label, checked: c.jsonIndent === v, disabled: off, action: () => a.setJsonIndent(v) });
  return [
    { label: "Formatar documento", shortcut: "Alt+Shift+F", disabled: off, action: a.formatJson },
    { label: "Formatar seleção", disabled: off || !c.hasSelection, action: a.formatJsonSelection },
    { label: "Minificar", disabled: off, action: a.minifyJson },
    { label: "Ordenar chaves e formatar", disabled: off, action: a.sortJson },
    "sep",
    { label: "Indentação", disabled: off, submenu: [indent("2 espaços", "2"), indent("4 espaços", "4"), indent("Tab", "tab")] },
    "sep",
    { label: "Expandir tudo", disabled: off || !c.treeOn, action: a.expandJson },
    { label: "Recolher tudo", disabled: off || !c.treeOn, action: a.collapseJson },
    { label: "Copiar caminho do cursor", disabled: off || !c.treeOn, action: a.copyJsonPath },
  ];
}

/** Itens do menu "CSV": separador (automático ou escolhido), cabeçalho e separador decimal. */
export function csvItems(a: MenuActions): MenuItem[] {
  const c = a.current();
  const s = c.csv;
  return [
    {
      label: "Separador",
      submenu: [
        { label: `Automático (${delimiterName(c.csvDetected)})`, checked: s.delimiter === "auto", action: () => a.setCsvDelimiter("auto") },
        "sep",
        ...DELIMITERS.map((d): MenuItem => ({ label: d.label, checked: s.delimiter === d.value, action: () => a.setCsvDelimiter(d.value) })),
      ],
    },
    { label: "Primeira linha é o cabeçalho", checked: s.header, action: () => a.setCsvHeader(!s.header) },
    {
      label: "Separador decimal",
      submenu: [
        { label: "Ponto ( . )", checked: s.decimal === ".", action: () => a.setCsvDecimal(".") },
        { label: "Vírgula ( , )", checked: s.decimal === ",", action: () => a.setCsvDecimal(",") },
      ],
    },
    "sep",
    ...viewItems(a),
    "sep",
    ...textItems(a),
  ];
}

/** Itens de um texto qualquer (também o fim do menu do CSV). */
/** Lista de linguagens de destaque (Lang) de um arquivo de texto: automático, texto puro e as demais. */
export function codeLangItems(a: MenuActions): MenuItem[] {
  const { chosen, effective } = a.current().codeLang;
  const names = pickableLanguages.map((l) => l.name).sort((x, y) => x.localeCompare(y, "pt-BR"));
  return [
    { label: `Automático${chosen === undefined && effective ? ` (${effective})` : ""}`, checked: chosen === undefined, action: () => a.setCodeLang(undefined) },
    { label: "Texto puro", checked: chosen === NO_CODE_LANG, action: () => a.setCodeLang(NO_CODE_LANG) },
    "sep",
    ...names.map((n): MenuItem => ({ label: n, checked: chosen === n, action: () => a.setCodeLang(n) })),
  ];
}

function textItems(a: MenuActions): MenuItem[] {
  return [
    ...(a.current().lang === "plain" ? [{ label: `Lang: ${a.current().codeLang.effective ?? "Texto"}`, submenu: codeLangItems(a) } as MenuItem, "sep" as const] : []),
    { label: "Quebra de linha", checked: a.current().wrap, action: a.toggleWrap },
    { label: "Números de linha", checked: a.current().lineNumbers, action: a.toggleLineNumbers },
    "sep",
    { label: "Localizar…", shortcut: "Ctrl+F", action: a.find },
    { label: "Substituir…", action: a.replace },
    { label: "Ir para linha…", shortcut: "Ctrl+G", action: a.gotoLine },
  ];
}

/** Nome do menu de ações do tipo de arquivo da aba ativa (muda com a linguagem). */
export const LANG_MENU: Record<Lang, string> = { plain: "Texto", markdown: "Markdown", dbml: "DBML", mermaid: "Mermaid", latex: "LaTeX", json: "JSON", csv: "CSV", yaml: "YAML", toml: "TOML", pdf: "PDF", epub: "EPUB", docx: "DOCX", html: "HTML", svg: "SVG", image: "Imagem", sheet: "Planilha" };

/** Itens do menu "YAML"/"TOML": só árvore e caminho (não reescrevemos o texto: perderia comentários). */
export function treeItems(a: MenuActions): MenuItem[] {
  const on = a.current().treeOn;
  return [
    ...viewItems(a),
    "sep",
    { label: "Expandir tudo", disabled: !on, action: a.expandJson },
    { label: "Recolher tudo", disabled: !on, action: a.collapseJson },
    { label: "Copiar caminho do cursor", disabled: !on, action: a.copyJsonPath },
    "sep",
    ...textItems(a),
  ];
}

/** Submenu "Formatar" do markdown (os mesmos comandos da barra ao selecionar). */
export function formatItem(a: Pick<MenuActions, "formatMd">): MenuItem {
  return {
    label: "Formatar",
    submenu: [
      { label: "Negrito", shortcut: "Ctrl+B", action: () => a.formatMd("bold") },
      { label: "Itálico", shortcut: "Ctrl+I", action: () => a.formatMd("italic") },
      { label: "Tachado", shortcut: "Ctrl+Shift+X", action: () => a.formatMd("strike") },
      { label: "Código", action: () => a.formatMd("code") },
      { label: "Equação", shortcut: "Ctrl+Shift+M", action: () => a.formatMd("math") },
      { label: "Link", shortcut: "Ctrl+K", action: () => a.formatMd("link") },
      { label: "Limpar formatação", action: () => a.formatMd("clear") },
      "sep",
      ...BLOCK_LABELS.map(([id, label]): MenuItem => ({ label, action: () => a.formatMd(id) })),
      { label: "Tabela", action: () => a.formatMd("table") },
      { label: "Colar CSV como tabela", action: () => a.formatMd("paste-csv") },
    ],
  };
}

/** Submenu "Sumário" de Visualizar: mostrar, manter aberto e o lado. */
export function outlineItem(a: MenuActions): MenuItem {
  const o = a.current().outline;
  return {
    label: "Sumário",
    submenu: [
      { label: "Mostrar sumário", checked: o.on, action: a.toggleOutline },
      { label: "Manter aberto", checked: o.pinned, action: a.toggleOutlinePinned },
      "sep",
      { label: "À esquerda", checked: o.side === "left", action: () => a.setOutlineSide("left") },
      { label: "À direita", checked: o.side === "right", action: () => a.setOutlineSide("right") },
    ],
  };
}

/** Itens do menu do tipo de arquivo: só o que faz sentido para ele. */
export function langMenuItems(a: MenuActions): MenuItem[] {
  const c = a.current();
  switch (c.lang) {
    case "json":
      return jsonItems(a);
    case "csv":
      return csvItems(a);
    case "yaml":
    case "toml":
      return treeItems(a);
    case "markdown":
      return [
        formatItem(a),
        { label: "Inserir tabela", action: () => a.formatMd("table") },
        { label: "Colar CSV/TSV como tabela", action: () => a.formatMd("paste-csv") },
        "sep",
        { label: "Exportar como HTML…", action: a.exportHtml },
        { label: "Exportar como PDF…", action: a.exportPdf },
        { label: "Exportar como DOCX…", action: () => a.convertTo("docx") },
        { label: "Exportar como ODT…", action: () => a.convertTo("odt") },
        { label: "Exportar como OTT…", action: () => a.convertTo("ott") },
        "sep",
        { label: "Copiar como HTML", action: a.copyHtml },
        "sep",
        ...viewItems(a),
      ];
    case "dbml":
      return [{ label: "Renomear símbolo…", shortcut: "F2", action: a.renameSymbol }, "sep", ...viewItems(a), "sep", { label: "Referência DBMLX (para IA)", action: a.dbmlxReference }];
    case "mermaid":
    case "latex":
    case "html":
    case "svg":
      return viewItems(a);
    case "image":
      return [
        { label: "Carregar imagem", action: a.readerLoad },
        { label: "Localizar arquivo…", action: a.readerLocate },
      ];
    case "sheet":
      return [
        { label: "Carregar planilha", action: a.readerLoad },
        { label: "Localizar arquivo…", action: a.readerLocate },
        "sep",
        { label: "Filtrar linhas…", shortcut: "Ctrl+F", action: a.find },
      ];
    case "docx":
      return [
        { label: "Carregar DOCX", action: a.readerLoad },
        documentExportItem(a),
        { label: "Localizar arquivo…", action: a.readerLocate },
        "sep",
        { label: "Buscar no documento…", shortcut: "Ctrl+F", action: a.find },
        { label: "Copiar seleção como citação", shortcut: "Ctrl+Shift+C", action: a.readerQuote },
      ];
    case "epub":
      return [
        { label: "Carregar EPUB", action: a.readerLoad },
        { label: "Localizar arquivo…", action: a.readerLocate },
        "sep",
        { label: "Buscar no livro…", shortcut: "Ctrl+F", action: a.find },
        { label: "Copiar seleção como citação", shortcut: "Ctrl+Shift+C", action: a.readerQuote },
      ];
    case "pdf":
      return [
        { label: "Carregar PDF", action: a.readerLoad },
        { label: "Localizar arquivo…", action: a.readerLocate },
        "sep",
        { label: "Buscar no documento…", shortcut: "Ctrl+F", action: a.find },
        { label: "Copiar seleção como citação", shortcut: "Ctrl+Shift+C", action: a.readerQuote },
      ];
    default:
      return textItems(a);
  }
}

/** Opções de zoom (submenu de Visualizar e lista aberta pela barra de status). */
export function zoomItems(a: MenuActions): MenuItem[] {
  const z = a.current().zoom;
  return [
    { label: "Aumentar", shortcut: "Ctrl++", action: a.zoomIn },
    { label: "Diminuir", shortcut: "Ctrl+-", action: a.zoomOut },
    "sep",
    ...ZOOM_PRESETS.map((p): MenuItem => ({ label: `${p}%`, checked: z === p, action: () => a.setZoom(p) })),
    "sep",
    { label: "Restaurar (100%)", shortcut: "Ctrl+0", action: () => a.setZoom(100) },
  ];
}

/** Submenu "Tema" do menu Visualizar: Claro, Escuro ou o do Sistema (padrão: Escuro). */
export function themeItem(): MenuItem {
  const cur = themePref();
  const opt = (label: string, p: ThemePref): MenuItem => ({ label, checked: cur === p, action: () => setThemePref(p) });
  return { label: "Tema", submenu: [opt("Claro", "light"), opt("Escuro", "dark"), opt("Sistema", "system")] };
}

/** Submenu "Zoom" do menu Visualizar. */
export function zoomItem(a: MenuActions): MenuItem {
  return { label: `Zoom (${a.current().zoom}%)`, submenu: zoomItems(a) };
}

/** Reabrir a última aba fechada e abrir o histórico das anteriores. */
function reopenItems(a: MenuActions): MenuItem[] {
  return [
    { label: "Reabrir aba fechada", shortcut: "Ctrl+Shift+T", action: () => a.reopenTab() },
    { label: "Histórico de abas fechadas…", shortcut: "Ctrl+Shift+H", action: a.history },
  ];
}

export function languageItems(a: MenuActions): MenuItem[] {
  const cur = a.current().language;
  const mk = (label: string, l: Language): MenuItem => ({
    label,
    checked: cur === l,
    action: () => a.setLanguage(l),
  });
  return [mk("Automático", "auto"), "sep", mk("Texto simples", "plain"), mk("Markdown", "markdown"), mk("DBML", "dbml"), mk("Mermaid", "mermaid"), mk("LaTeX", "latex"), mk("HTML", "html"), mk("SVG", "svg"), mk("JSON", "json"), mk("YAML", "yaml"), mk("TOML", "toml"), mk("CSV", "csv")];
}

/** Os menus do topo (título e itens, calculados na hora): a barra e a paleta de comandos leem o mesmo. */
export function topMenus(a: MenuActions): { label: () => string; items: () => MenuItem[] }[] {
  // janela reserva ou ainda carregando: não há aba ativa, então `current()` não pode ser chamado
  const langMenuLabel = () => {
    try {
      return LANG_MENU[a.current().lang];
    } catch {
      return LANG_MENU.plain;
    }
  };
  const md = () => a.current().lang === "markdown";
  const menus: { label: () => string; items: () => MenuItem[] }[] = [
    {
      label: () => "Arquivo",
      items: () => [
        { label: "Novo", shortcut: "Ctrl+N", action: a.newNote },
        { label: "Nova janela", shortcut: "Ctrl+Shift+N", action: a.newWindow },
        { label: "Nova nota rápida (post-it)", shortcut: "Ctrl+Alt+N", action: a.newPostit },
        { label: "Mover aba para uma nova janela", action: a.tabToNewWindow },
        { label: "Abrir…", shortcut: "Ctrl+O", action: a.openFile },
        "sep",
        { label: "Salvar", shortcut: "Ctrl+S", action: a.save, disabled: !a.current().canSave },
        { label: "Salvar como…", shortcut: "Ctrl+Shift+S", action: a.saveAs, disabled: !a.current().canSave },
        { label: "Salvar todos", shortcut: "Ctrl+Alt+S", action: a.saveAll },
        { label: "Recarregar do disco", shortcut: "F5", action: a.reloadFromDisk, disabled: !a.current().canReload },
        "sep",
        { label: "Fechar", shortcut: "Ctrl+W", action: a.closeTab },
        ...reopenItems(a),
        "sep",
        a.current().lang === "docx" ? documentExportItem(a) : exportItem(a, md()),
        "sep",
        { label: "Sair", shortcut: "Alt+F4", action: a.exit },
      ],
    },
    {
      label: () => "Editar",
      items: () => [
        { label: "Desfazer", shortcut: "Ctrl+Z", action: a.undo },
        { label: "Refazer", shortcut: "Ctrl+Y", action: a.redo },
        { label: "Lembrar o desfazer ao fechar", checked: a.current().persistUndo, action: a.togglePersistUndo },
        "sep",
        { label: "Selecionar tudo", shortcut: "Ctrl+A", action: a.selectAll },
        "sep",
        { label: "Localizar…", shortcut: "Ctrl+F", action: a.find },
        { label: "Substituir…", action: a.replace },
        { label: "Buscar em todas as abas…", shortcut: "Ctrl+Shift+F", action: a.globalSearch },
        { label: "Ir para linha…", shortcut: "Ctrl+G", action: a.gotoLine },
        { label: "Ir para arquivo…", shortcut: "Ctrl+P", action: a.openPalette },
        { label: "Ir para título ou símbolo…", shortcut: "Ctrl+Shift+O", action: a.gotoSymbol },
        { label: "Paleta de comandos…", shortcut: "Ctrl+Shift+P", action: a.commandPalette },
      ],
    },
    {
      label: () => "Visualizar",
      items: () => {
        const c = a.current();
        return [
          ...viewItems(a, true),
          "sep",
          { label: "Dividir à direita", shortcut: "Ctrl+\\", action: a.splitRight },
          { label: "Dividir abaixo", shortcut: "Ctrl+Shift+\\", action: a.splitDown },
          "sep",
          { label: "Quebra de linha", checked: c.wrap, action: a.toggleWrap },
          { label: "Números de linha", checked: c.lineNumbers, action: a.toggleLineNumbers },
          outlineItem(a),
          "sep",
          { label: "Manter no topo", checked: c.onTop, action: a.toggleOnTop },
          {
            label: "Notas adesivas",
            submenu: [
              { label: "Nova nota adesiva", shortcut: "Ctrl+Alt+N", action: a.newPostit },
              { label: "Enviar aba atual para nota adesiva", disabled: !c.canPostit, action: a.tabToPostit },
              "sep",
              { label: "Trazer todas para o topo", action: a.postitsToFront },
            ],
          },
          zoomItem(a),
          themeItem(),
        ];
      },
    },
    { label: () => "Linguagem", items: () => languageItems(a) },
    { label: langMenuLabel, items: () => langMenuItems(a) },
    {
      label: () => "Ajuda",
      items: () => [
        { label: "Ver nota de versão", action: a.releaseNotes },
        { label: "Histórico de versões", action: a.changelog },
        { label: "Verificar atualizações…", action: a.checkUpdates },
        "sep",
        { label: "Código-fonte no GitHub", action: a.openRepo },
        { label: "Outras versões", action: a.openReleases },
        "sep",
        { label: a.version() ? `Fullpad ${a.version()}` : "Fullpad", disabled: true }, // só informa: não é clicável
      ],
    },
  ];
  return menus;
}

export function mountMenuBar(root: HTMLElement, a: MenuActions) {
  const menus = topMenus(a);

  let open: HTMLElement | null = null;
  const buttons = menus.map((m) => {
    const b = document.createElement("button");
    b.className = "menubtn";
    b.textContent = m.label();
    const openIt = () => {
      open?.classList.remove("open");
      open = b;
      b.classList.add("open");
      showMenu(b, m.items(), "below", () => {
        b.classList.remove("open");
        if (open === b) open = null;
      });
    };
    b.addEventListener("mousedown", (e) => {
      e.preventDefault(); // não rouba o foco do editor
      if (open === b) closeMenu();
      else openIt();
    });
    b.addEventListener("mouseenter", () => {
      if (open && open !== b) openIt();
    });
    return b;
  });
  // Fica à direita, fora dos menus (e por isso fora da paleta, que lê `topMenus`).
  const feedback = document.createElement("button");
  feedback.className = "menubtn feedbackbtn";
  feedback.textContent = "Bug ou sugestão";
  feedback.title = "Relatar um bug ou sugerir uma melhoria (abre no navegador)";
  feedback.addEventListener("mousedown", (e) => e.preventDefault()); // não rouba o foco do editor
  feedback.addEventListener("click", () => {
    showMenu(feedback, [
      { label: "Relatar um bug", action: () => a.feedback("Bug") },
      { label: "Sugerir uma melhoria", action: () => a.feedback("Sugestão de recurso") },
    ]);
  });
  root.replaceChildren(...buttons, feedback);

  // Aviso discreto de versão nova, antes do "Bug ou sugestão": só abre a confirmação se a pessoa clicar.
  const update = document.createElement("button");
  update.className = "menubtn updatebtn";
  update.title = "Há uma versão nova: clique para ver o que mudou e atualizar";
  update.addEventListener("mousedown", (e) => e.preventDefault());
  update.addEventListener("click", () => a.checkUpdates());
  /** Reescreve os nomes (o menu do tipo de arquivo muda com a aba ativa). */
  return {
    /** Mostra o botão "Atualizar para X" (`null` o tira). */
    setUpdate(version: string | null) {
      if (!version) return update.remove();
      update.textContent = `Atualizar para ${version}`;
      root.insertBefore(update, feedback);
    },
    refresh() {
      menus.forEach((m, i) => {
        const t = m.label();
        if (buttons[i].textContent !== t) buttons[i].textContent = t;
      });
    },
  };
}
