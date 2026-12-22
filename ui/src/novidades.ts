/**
 * Painel de novidades: na primeira abertura em que um recurso novo ainda não foi apresentado, ele é mostrado
 * de um de dois jeitos: uma janela no meio da tela, que explica e pergunta se a pessoa quer ativá-lo (ou como
 * quer usá-lo), ou um **destaque**, que escurece a janela em volta do lugar onde o recurso fica e ensina a
 * usá-lo. Responder encerra de vez (`localStorage` `fullpad.novidade.<id>`). "Agora não" (ou Esc) não responde
 * nada: a mesma novidade volta na 3ª abertura seguinte do app (`fullpad.novidade.<id>.adiada` conta quantas
 * faltam). Fechar o app no meio mostra de novo na próxima abertura.
 *
 * Várias pendentes, de qualquer tipo, ficam empilhadas numa sequência só, com o passo atual ("1 de 3"),
 * Voltar e Pular tudo (adia as que faltam). Esc é Pular tudo. As escolhas valem quando a pessoa chega ao fim.
 *
 * Para um recurso novo, é só mais uma entrada na lista que a janela principal passa a `showNovidades`:
 * uma `Pergunta` (liga ou não, numa caixa de marcar), uma `Escolha` (opções, com prévia opcional) ou um
 * `Destaque` (aponta um lugar da janela).
 */

interface Base {
  /** Identificador fixo: é a chave que marca a novidade como respondida. Nunca reaproveite um id. */
  id: string;
  title: string;
  /** Um parágrafo por item. */
  text: string[];
  /** Chave antiga de "já vista" (de antes de a novidade entrar no painel): quem a tem não vê de novo. */
  legacyKey?: string;
}

/** Ligar ou não: uma caixa de marcar. */
export interface Pergunta extends Base {
  /** Rótulo da caixa. */
  opcao: string;
  /** Como a caixa vem ao abrir. */
  padrao: boolean;
  onChoice(yes: boolean): void | Promise<void>;
}

export interface Opcao {
  valor: string;
  rotulo: string;
  /** Uma linha curta embaixo do rótulo. */
  detalhe?: string;
}

/** Uma entre várias opções: um mini assistente de configuração. */
export interface Escolha extends Base {
  opcoes: Opcao[];
  /** O `valor` que vem marcado ao abrir. */
  padrao: string;
  /** Mostra como fica com a opção; atualiza ao passar o mouse ou mudar a seleção. */
  preview?(valor: string): Node;
  onChoice(valor: string): void | Promise<void>;
}

/** Aponta um lugar da janela e ensina o recurso; não pergunta nada. */
export interface Destaque extends Base {
  /** O elemento destacado; `null` quando ele não existe agora (a novidade fica para outra abertura). */
  target(): HTMLElement | null;
  /** Clicar na área destacada no último passo, além de encerrar, faz isto. */
  onTarget?(target: HTMLElement): void;
}

export type Novidade = Pergunta | Escolha | Destaque;

type Valor = boolean | string;

/** Na qual abertura, contando a partir do "Agora não", a novidade volta. */
export const ABERTURAS_ATE_VOLTAR = 3;

const key = (id: string) => `fullpad.novidade.${id}`;
const deferKey = (id: string) => `${key(id)}.adiada`;
const isEscolha = (n: Novidade): n is Escolha => "opcoes" in n;
const isDestaque = (n: Novidade): n is Destaque => "target" in n;

export const answered = (id: string): boolean => localStorage.getItem(key(id)) !== null;
const seen = (n: Novidade) => answered(n.id) || (!!n.legacyKey && localStorage.getItem(n.legacyKey) !== null);

/** Marca como respondida: também quando a pessoa decide pelo menu, sem passar pela janela. */
export function settle(id: string, value: Valor): void {
  localStorage.setItem(key(id), typeof value === "boolean" ? (value ? "sim" : "nao") : value);
  localStorage.removeItem(deferKey(id));
}

/** Conta esta abertura para uma novidade adiada e diz se ela ainda espera. */
function waiting(id: string): boolean {
  const left = Number(localStorage.getItem(deferKey(id)));
  if (left > 1) {
    localStorage.setItem(deferKey(id), String(left - 1));
    return true;
  }
  localStorage.removeItem(deferKey(id));
  return false;
}

/** Mostra as novidades sem resposta e não adiadas, numa janela só. Chamar uma vez por abertura do app. */
export async function showNovidades(list: Novidade[]): Promise<void> {
  const pending = list.filter((n) => !seen(n) && !waiting(n.id) && (!isDestaque(n) || n.target() !== null));
  if (!pending.length) return;
  const { answers, clicked } = await wizard(pending);
  for (const [i, n] of pending.entries()) {
    const v = answers[i];
    if (v === null) {
      localStorage.setItem(deferKey(n.id), String(ABERTURAS_ATE_VOLTAR));
      continue;
    }
    settle(n.id, v);
    try {
      if (isDestaque(n)) continue;
      await (isEscolha(n) ? n.onChoice(String(v)) : n.onChoice(v === true));
    } catch (e) {
      console.error("novidade", n.id, e);
    }
  }
  // por último, para o que o clique abre (um menu) não ficar por baixo de nada
  const target = clicked?.target();
  if (target) clicked!.onTarget?.(target);
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Resultado {
  /** Uma resposta por novidade, na mesma ordem (`null`: ficou para depois). */
  answers: (Valor | null)[];
  /** O destaque cuja área foi clicada no último passo. */
  clicked: Destaque | null;
}

/** A janela (ou o destaque), passo a passo. */
function wizard(list: Novidade[]): Promise<Resultado> {
  return new Promise((resolve) => {
    const many = list.length > 1;
    const answers: (Valor | null | undefined)[] = list.map(() => undefined);
    let step = 0;
    let clicked: Destaque | null = null;

    const layer = el("div", "wiz-layer");
    const card = el("div", many ? "wiz-card wiz-many" : "wiz-card");
    card.role = "dialog";
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "wiz-title");
    const head = el("div", "wiz-head");
    head.append(el("span", "wiz-tag", many ? "Novidades" : "Novidade"));
    const dots = el("div", "wiz-dots");
    const count = el("span", "wiz-count");
    if (many) {
      for (let i = 0; i < list.length; i++) dots.append(el("span"));
      dots.setAttribute("aria-hidden", "true");
      head.append(dots, count);
    }
    const body = el("div", "wiz-body");
    const row = el("div", "wiz-actions");
    card.append(head, body, row);
    const spot = el("div", "tip-spot");
    layer.append(card);
    document.body.append(layer);

    const previous = document.activeElement;
    /** Termina: as que ficaram sem resposta (Esc, Pular tudo) ficam para depois. */
    const finish = () => {
      layer.remove();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", place);
      if (previous instanceof HTMLElement) previous.focus();
      resolve({ answers: list.map((_, i) => answers[i] ?? null), clicked });
    };
    const go = (to: number) => {
      if (to >= list.length) return finish();
      const dir = to < step ? "back" : "next";
      step = to;
      render(dir);
    };
    const answer = (v: Valor | null) => {
      answers[step] = v;
      go(step + 1);
    };

    /** Num destaque, o recorte vai sobre o alvo e o cartão logo abaixo dele; nas demais, tudo no centro. */
    function place() {
      const n = list[step];
      const target = isDestaque(n) ? n.target() : null;
      layer.classList.toggle("wiz-pointing", !!target);
      card.style.left = card.style.top = "";
      if (!target) return spot.remove();
      layer.prepend(spot);
      const r = target.getBoundingClientRect();
      Object.assign(spot.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      const width = card.offsetWidth || 320;
      card.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
      card.style.top = `${r.bottom + 10}px`;
    }

    spot.addEventListener("click", () => {
      const n = list[step];
      if (isDestaque(n) && step === list.length - 1) clicked = n;
      answer(true);
    });

    function render(dir?: "next" | "back") {
      const n = list[step];
      const last = step === list.length - 1;
      if (many) {
        count.textContent = `${step + 1} de ${list.length}`;
        dots.querySelectorAll("span").forEach((d, i) => {
          d.className = i === step ? "on" : answers[i] !== undefined ? "done" : "";
        });
      }
      body.replaceChildren();
      const title = el("strong", "wiz-title", n.title);
      title.id = "wiz-title";
      body.append(title);
      for (const t of n.text) body.append(el("p", undefined, t));
      body.classList.remove("wiz-in-next", "wiz-in-back");
      if (dir && !reduceMotion()) {
        void body.offsetWidth; // reinicia a animação
        body.classList.add(dir === "next" ? "wiz-in-next" : "wiz-in-back");
      }

      row.replaceChildren();
      const left = el("div", "wiz-left");
      if (many && step > 0) {
        const back = el("button", "wiz-link wiz-back", "Voltar");
        back.addEventListener("click", () => go(step - 1));
        left.append(back);
      }
      if (many && !last) {
        const all = el("button", "wiz-link wiz-skipall", "Pular tudo");
        all.title = "As novidades que faltam voltam depois (Esc)";
        all.addEventListener("click", finish);
        left.append(all);
      }
      row.append(left);

      place();
      (isDestaque(n) ? renderDestaque() : isEscolha(n) ? renderEscolha(n, last) : renderPergunta(n, last)).focus();
    }

    /** "Agora não" (a novidade volta depois) e o botão que guarda a resposta do passo. */
    function actions(last: boolean, value: () => Valor) {
      const later = el("button", "wiz-no", "Agora não");
      later.title = "Pergunta de novo daqui a algumas aberturas";
      later.addEventListener("click", () => answer(null));
      row.append(later);
      const ok = el("button", "wiz-yes", last ? "Salvar" : "Próximo");
      ok.addEventListener("click", () => answer(value()));
      row.append(ok);
    }

    function renderDestaque(): HTMLElement {
      const ok = el("button", "wiz-yes", "Entendi");
      ok.addEventListener("click", () => answer(true));
      row.append(ok);
      return ok;
    }

    function renderPergunta(n: Pergunta, last: boolean): HTMLElement {
      const label = el("label", "wiz-check");
      const box = el("input");
      box.type = "checkbox";
      box.checked = typeof answers[step] === "boolean" ? (answers[step] as boolean) : n.padrao;
      label.append(box, el("span", undefined, n.opcao));
      body.append(label);
      actions(last, () => box.checked);
      return box;
    }

    function renderEscolha(n: Escolha, last: boolean): HTMLElement {
      let chosen = typeof answers[step] === "string" ? (answers[step] as string) : n.padrao;
      if (!n.opcoes.some((o) => o.valor === chosen)) chosen = n.opcoes[0].valor;
      const group = el("div", "wiz-opts");
      group.role = "radiogroup";
      group.setAttribute("aria-labelledby", "wiz-title");
      const box = n.preview ? el("div", "wiz-preview") : null;
      const show = (v: string) => {
        if (!box || !n.preview) return;
        try {
          box.replaceChildren(n.preview(v));
        } catch (e) {
          console.error("novidade", n.id, e);
          box.replaceChildren();
        }
      };
      const cards: HTMLButtonElement[] = [];
      const select = (v: string, focus = false) => {
        chosen = v;
        for (const c of cards) {
          const on = c.dataset.valor === v;
          c.setAttribute("aria-checked", String(on));
          c.tabIndex = on ? 0 : -1;
          if (on && focus) c.focus();
        }
        show(v);
      };
      for (const o of n.opcoes) {
        const c = el("button", "wiz-opt");
        c.role = "radio";
        c.dataset.valor = o.valor;
        const txt = el("span", "wiz-opt-text");
        const name = el("span", "wiz-opt-name", o.rotulo);
        if (o.valor === n.padrao) name.append(el("span", "wiz-badge", "padrão"));
        txt.append(name);
        if (o.detalhe) txt.append(el("span", "wiz-opt-detail", o.detalhe));
        c.append(el("span", "wiz-radio"), txt);
        c.addEventListener("click", () => select(o.valor, true));
        c.addEventListener("dblclick", () => answer(o.valor)); // escolhe e já segue
        c.addEventListener("mouseenter", () => show(o.valor));
        c.addEventListener("mouseleave", () => show(chosen));
        cards.push(c);
        group.append(c);
      }
      body.append(group);
      if (box) body.append(box);

      actions(last, () => chosen);
      select(chosen);
      return cards.find((c) => c.dataset.valor === chosen)!;
    }

    // Enquanto a janela está na tela, o teclado é dela: nada é digitado na nota por baixo.
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      const focused = document.activeElement;
      const inside = focused instanceof HTMLElement && card.contains(focused) ? focused : null;
      const radio = inside?.role === "radio" ? inside : null;
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
      } else if (radio && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const opts = [...card.querySelectorAll<HTMLElement>(".wiz-opt")];
        const d = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1;
        opts[(opts.indexOf(radio) + d + opts.length) % opts.length].click();
      } else if (e.key === "Tab" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        // o foco fica preso na janela; as setas andam pelos botões como o Tab
        const stops = [...card.querySelectorAll<HTMLElement>("button, input")].filter((b) => b.tabIndex >= 0);
        const back = e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey);
        const i = inside ? stops.indexOf(inside) : -1;
        stops[(i + (back ? -1 : 1) + stops.length) % stops.length]?.focus();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        // Enter numa opção ou na caixa confirma (Próximo/Salvar); Espaço só marca
        if ((radio || inside instanceof HTMLInputElement) && e.key === "Enter") card.querySelector<HTMLElement>(".wiz-actions .wiz-yes")?.click();
        else inside?.click();
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault(); // atalhos do sistema (Alt+F4) seguem valendo
      }
    };
    layer.addEventListener("mousedown", (e) => {
      if (e.target === layer) e.preventDefault(); // clicar fora não fecha nem tira o foco do botão
    });
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", place);
    render();
  });
}
