/**
 * Assistentes de novidade: na primeira abertura em que um recurso novo ainda não foi apresentado, uma janela
 * no meio da tela explica o que ele faz e pergunta se a pessoa quer usá-lo. Cada novidade aparece uma vez só
 * (`localStorage` `fullpad.novidade.<id>`, gravado quando a pessoa responde; fechar o app sem responder
 * pergunta de novo na próxima abertura). Várias pendentes aparecem uma depois da outra.
 *
 * Para um recurso novo, é só mais uma entrada na lista que a janela principal passa a `showNovidades`.
 */

export interface Novidade {
  /** Identificador fixo: é a chave que marca a novidade como respondida. Nunca reaproveite um id. */
  id: string;
  title: string;
  /** Um parágrafo por item. */
  text: string[];
  yes: string;
  no: string;
  /** A resposta. Esc conta como "não"; clicar fora não fecha (é uma pergunta). */
  onChoice(yes: boolean): void | Promise<void>;
}

const key = (id: string) => `fullpad.novidade.${id}`;

export const answered = (id: string): boolean => localStorage.getItem(key(id)) !== null;

/** Mostra, uma de cada vez, as novidades ainda não respondidas. Termina quando não sobra nenhuma. */
export async function showNovidades(list: Novidade[]): Promise<void> {
  for (const n of list) {
    if (answered(n.id)) continue;
    const yes = await ask(n);
    localStorage.setItem(key(n.id), yes ? "sim" : "nao");
    try {
      await n.onChoice(yes);
    } catch (e) {
      console.error("novidade", n.id, e);
    }
  }
}

function ask(n: Novidade): Promise<boolean> {
  return new Promise((resolve) => {
    const layer = document.createElement("div");
    layer.className = "wiz-layer";
    const card = document.createElement("div");
    card.className = "wiz-card";
    card.role = "dialog";
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "wiz-title");
    const tag = document.createElement("span");
    tag.className = "wiz-tag";
    tag.textContent = "Novidade";
    const title = document.createElement("strong");
    title.id = "wiz-title";
    title.className = "wiz-title";
    title.textContent = n.title;
    card.append(tag, title);
    for (const t of n.text) {
      const p = document.createElement("p");
      p.textContent = t;
      card.append(p);
    }
    const row = document.createElement("div");
    row.className = "wiz-actions";
    const no = document.createElement("button");
    no.className = "wiz-no";
    no.textContent = n.no;
    const yes = document.createElement("button");
    yes.className = "wiz-yes";
    yes.textContent = n.yes;
    row.append(no, yes);
    card.append(row);
    layer.append(card);
    document.body.append(layer);

    const previous = document.activeElement;
    const done = (v: boolean) => {
      layer.remove();
      window.removeEventListener("keydown", onKey, true);
      if (previous instanceof HTMLElement) previous.focus();
      resolve(v);
    };
    // Enquanto a janela está na tela, o teclado é dela: nada é digitado na nota por baixo.
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        done(false);
      } else if (e.key === "Tab" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        (document.activeElement === yes ? no : yes).focus();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        done(document.activeElement === yes);
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault(); // atalhos do sistema (Alt+F4) seguem valendo
      }
    };
    layer.addEventListener("mousedown", (e) => {
      if (e.target === layer) e.preventDefault(); // clicar fora não fecha nem tira o foco do botão
    });
    yes.addEventListener("click", () => done(true));
    no.addEventListener("click", () => done(false));
    window.addEventListener("keydown", onKey, true);
    yes.focus();
  });
}
