// Paginação do que transborda. A biblioteca só separa páginas nas quebras que o arquivo traz; o
// texto corrido viraria uma folha sem fim. Aqui, já no iframe (com layout), os blocos que passam
// da altura do papel descem para uma página nova. O corte é por parágrafo e por linha de tabela:
// um parágrafo nunca é partido ao meio, então a divisão pode não bater com a do editor de origem.

const MAX_PAGES = 2000;

/** Até onde (em coordenadas da tela) vai o corpo da página, ou `null` se ela não tem altura de papel. */
function bodyLimit(page: HTMLElement): number | null {
  const win = page.ownerDocument.defaultView!;
  const cs = win.getComputedStyle(page);
  const height = parseFloat(cs.minHeight);
  if (!(height > 0)) return null;
  const footer = page.querySelector<HTMLElement>(":scope>footer");
  const used = footer ? Math.max(0, footer.offsetHeight + (parseFloat(win.getComputedStyle(footer).marginBottom) || 0)) : 0;
  return page.getBoundingClientRect().top + height - (parseFloat(cs.paddingBottom) || 0) - used;
}

const bottom = (e: Element) => e.getBoundingClientRect().bottom;

/** Divide a tabela na primeira linha que não cabe; devolve o resto (ou `null` se não dá para dividir). */
function splitTable(table: HTMLTableElement, limit: number): HTMLTableElement | null {
  const rows = Array.from(table.rows);
  const at = rows.findIndex((r) => bottom(r) > limit);
  if (at <= 0) return null;
  const rest = table.cloneNode(false) as HTMLTableElement;
  const cols = table.querySelector(":scope>colgroup");
  if (cols) rest.append(cols.cloneNode(true));
  const body = rest.appendChild(table.ownerDocument.createElement("tbody"));
  body.append(...rows.slice(at));
  return rest;
}

export function paginate(doc: Document): void {
  const queue = Array.from(doc.querySelectorAll<HTMLElement>("section.docx"));
  let total = queue.length;
  while (queue.length && total < MAX_PAGES) {
    const page = queue.shift()!;
    const article = page.querySelector<HTMLElement>(":scope>article");
    const limit = article && bodyLimit(page);
    if (!article || limit === null) continue;
    const blocks = Array.from(article.children) as HTMLElement[];
    const at = blocks.findIndex((b) => bottom(b) > limit + 1);
    if (at < 0) continue;
    let moving = blocks.slice(at);
    const rest = blocks[at].tagName === "TABLE" ? splitTable(blocks[at] as HTMLTableElement, limit) : null;
    if (rest) moving = [rest, ...blocks.slice(at + 1)];
    else if (at === 0) moving = blocks.slice(1); // um bloco maior que a página fica onde está
    if (moving.length === 0) continue;

    const next = page.cloneNode(false) as HTMLElement;
    for (const child of Array.from(page.children)) {
      if (child === article) {
        const a = next.appendChild(article.cloneNode(false)) as HTMLElement;
        a.append(...moving);
      } else if (child.tagName === "HEADER" || child.tagName === "FOOTER") next.append(child.cloneNode(true));
      else next.append(child); // notas de rodapé vão com a última página
    }
    page.after(next);
    queue.unshift(next);
    total++;
  }
}
