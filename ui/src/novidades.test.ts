// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ABERTURAS_ATE_VOLTAR, answered, type Destaque, type Escolha, type Novidade, type Pergunta, settle, showNovidades } from "./novidades";

const card = () => document.querySelector(".wiz-card");
const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, cancelable: true }));

function novidade(id: string, out: boolean[]): Pergunta {
  return { id, title: `T ${id}`, text: ["a", "b"], opcao: "Ativar", padrao: false, onChoice: (v) => void out.push(v) };
}

function escolha(id: string, out: string[]): Escolha {
  return {
    id,
    title: `E ${id}`,
    text: ["c"],
    opcoes: [
      { valor: "um", rotulo: "Um" },
      { valor: "dois", rotulo: "Dois", detalhe: "o padrão" },
      { valor: "tres", rotulo: "Três" },
    ],
    padrao: "dois",
    preview: (v) => document.createTextNode(`prévia ${v}`),
    onChoice: (v) => void out.push(v),
  };
}

const click = (sel: string) => document.querySelector<HTMLElement>(sel)!.click();
const box = () => document.querySelector<HTMLInputElement>(".wiz-check input")!;
const title = () => card()?.querySelector(".wiz-title")?.textContent;
const checked = () => document.querySelector<HTMLElement>('.wiz-opt[aria-checked="true"]')?.dataset.valor;
const preview = () => document.querySelector(".wiz-preview")?.textContent;

describe("aviso de novidade", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => document.body.replaceChildren());

  it("pergunta uma vez: caixa desmarcada, marcar e Salvar", async () => {
    const out: boolean[] = [];
    const run = showNovidades([novidade("x", out)]);
    expect(title()).toBe("T x");
    expect(card()?.querySelectorAll("p")).toHaveLength(2);
    expect(box().checked).toBe(false);
    expect(document.activeElement).toBe(box());
    expect(document.querySelector(".wiz-no")?.textContent).toBe("Agora não");
    expect(document.querySelector(".wiz-yes")?.textContent).toBe("Salvar");
    box().click();
    click(".wiz-yes");
    await run;
    expect(out).toEqual([true]);
    expect(card()).toBeNull();
    expect(answered("x")).toBe(true);
    await showNovidades([novidade("x", out)]);
    expect(card()).toBeNull();
    expect(out).toEqual([true]);
  });

  it("Agora não não aplica nada e a novidade volta na 3ª abertura seguinte", async () => {
    const out: boolean[] = [];
    const n = { ...novidade("w", out), padrao: true };
    const run = showNovidades([n]);
    click(".wiz-no");
    await run;
    expect(out).toEqual([]);
    expect(answered("w")).toBe(false);
    for (let i = 1; i < ABERTURAS_ATE_VOLTAR; i++) {
      await showNovidades([n]);
      expect(card()).toBeNull();
    }
    const again = showNovidades([n]);
    expect(card()).not.toBeNull();
    click(".wiz-yes");
    await again;
    expect(out).toEqual([true]);
  });

  it("decidir pelo menu encerra a pergunta, mesmo adiada", async () => {
    const out: boolean[] = [];
    const run = showNovidades([novidade("m", out)]);
    click(".wiz-no");
    await run;
    settle("m", true);
    for (let i = 0; i <= ABERTURAS_ATE_VOLTAR; i++) await showNovidades([novidade("m", out)]);
    expect(card()).toBeNull();
    expect(out).toEqual([]);
  });

  it("Esc adia, mesmo com a caixa mexida; clicar fora não fecha", async () => {
    const out: boolean[] = [];
    const run = showNovidades([novidade("y", out)]);
    box().click();
    document.querySelector<HTMLElement>(".wiz-layer")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(card()).not.toBeNull();
    key("Escape");
    await run;
    expect(out).toEqual([]);
    expect(answered("y")).toBe(false);
    expect(localStorage.getItem("fullpad.novidade.y.adiada")).toBe("3");
  });

  it("Espaço marca, Enter salva, Tab anda, e a digitação não passa para trás", async () => {
    const out: boolean[] = [];
    let typed = 0;
    window.addEventListener("keydown", () => typed++);
    const run = showNovidades([novidade("z", out)]);
    expect(key("a")).toBe(false); // bloqueada
    key(" ");
    expect(box().checked).toBe(true);
    key("Tab");
    expect(document.activeElement?.className).toBe("wiz-no");
    key("Tab");
    expect(document.activeElement?.className).toBe("wiz-yes");
    key("Tab");
    expect(document.activeElement).toBe(box());
    key("Enter");
    await run;
    expect(out).toEqual([true]);
    expect(typed).toBe(0);
  });

  it("várias pendentes ficam empilhadas na mesma janela, com o passo atual", async () => {
    const out: boolean[] = [];
    localStorage.setItem("fullpad.novidade.b", "sim");
    const run = showNovidades([novidade("a", out), novidade("b", out), novidade("c", out)]);
    expect(document.querySelectorAll(".wiz-card")).toHaveLength(1);
    expect(card()?.classList.contains("wiz-many")).toBe(true);
    expect(card()?.querySelector(".wiz-count")?.textContent).toBe("1 de 2");
    expect(card()?.querySelectorAll(".wiz-dots span")).toHaveLength(2);
    expect(document.querySelector(".wiz-back")).toBeNull();
    expect(title()).toBe("T a");
    expect(document.querySelector(".wiz-yes")?.textContent).toBe("Próximo");
    box().click();
    click(".wiz-yes");
    expect(document.querySelectorAll(".wiz-card")).toHaveLength(1);
    expect(title()).toBe("T c");
    expect(card()?.querySelector(".wiz-count")?.textContent).toBe("2 de 2");
    expect(card()?.querySelector(".wiz-dots .done")).not.toBeNull();
    expect(document.querySelector(".wiz-skipall")).toBeNull(); // no último não há o que pular
    expect(out).toEqual([]); // as escolhas valem só no fim
    click(".wiz-yes");
    await run;
    expect(out).toEqual([true, false]);
    expect(answered("a") && answered("c")).toBe(true);
  });

  it("Voltar mostra a anterior como foi deixada e deixa mudar", async () => {
    const out: boolean[] = [];
    const run = showNovidades([novidade("a", out), novidade("b", out)]);
    box().click();
    click(".wiz-yes");
    click(".wiz-back");
    expect(title()).toBe("T a");
    expect(box().checked).toBe(true);
    box().click();
    click(".wiz-yes");
    box().click();
    click(".wiz-yes");
    await run;
    expect(out).toEqual([false, true]);
  });

  it("Pular tudo e Esc adiam as que faltam e aplicam as respondidas", async () => {
    const out: (boolean | string)[] = [];
    const onByDefault = { ...novidade("b", out as boolean[]), padrao: true };
    let run = showNovidades([novidade("a", out as boolean[]), onByDefault, escolha("c", out as string[])]);
    box().click();
    click(".wiz-yes");
    click(".wiz-skipall");
    await run;
    expect(out).toEqual([true]);
    expect(answered("b") || answered("c")).toBe(false);
    out.length = 0;
    run = showNovidades([novidade("d", out as boolean[]), escolha("e", out as string[])]);
    key("Escape");
    await run;
    expect(out).toEqual([]);
  });

  it("escolha: vem no padrão, as setas trocam a opção e a prévia, Próximo grava", async () => {
    const out: string[] = [];
    const flags: boolean[] = [];
    const run = showNovidades([escolha("x", out), novidade("y", flags)]);
    expect(checked()).toBe("dois");
    expect(preview()).toBe("prévia dois");
    expect(document.querySelector(".wiz-badge")?.closest<HTMLElement>(".wiz-opt")?.dataset.valor).toBe("dois");
    expect((document.activeElement as HTMLElement).dataset.valor).toBe("dois");
    key("ArrowDown");
    expect(checked()).toBe("tres");
    expect(preview()).toBe("prévia tres");
    key("ArrowDown");
    expect(checked()).toBe("um");
    document.querySelector(".wiz-opt")!.dispatchEvent(new MouseEvent("mouseenter"));
    expect(preview()).toBe("prévia um");
    expect(document.querySelector(".wiz-yes")?.textContent).toBe("Próximo");
    key("Enter"); // na opção, Enter confirma
    expect(title()).toBe("T y");
    click(".wiz-back");
    expect(checked()).toBe("um");
    click(".wiz-actions .wiz-yes");
    box().click();
    click(".wiz-yes");
    await run;
    expect(out).toEqual(["um"]);
    expect(flags).toEqual([true]);
  });

  it("escolha sozinha: Agora não adia, Salvar grava", async () => {
    const out: string[] = [];
    let run = showNovidades([escolha("p", out)]);
    expect(card()?.querySelector(".wiz-dots")).toBeNull();
    expect(document.querySelector(".wiz-skipall")).toBeNull();
    click('.wiz-opt[data-valor="um"]');
    click(".wiz-no");
    await run;
    expect(out).toEqual([]);
    run = showNovidades([escolha("q", out)]);
    expect(document.querySelector(".wiz-yes")?.textContent).toBe("Salvar");
    click('.wiz-opt[data-valor="tres"]');
    click(".wiz-yes");
    await run;
    expect(out).toEqual(["tres"]);
  });

  it("um erro ao aplicar a escolha não trava as próximas", async () => {
    const out: boolean[] = [];
    const bad: Novidade = { ...novidade("e", out), onChoice: () => Promise.reject(new Error("falhou")) };
    const err = console.error;
    console.error = () => {};
    try {
      const run = showNovidades([bad, novidade("f", out)]);
      box().click();
      click(".wiz-yes");
      box().click();
      click(".wiz-yes");
      await run;
    } finally {
      console.error = err;
    }
    expect(out).toEqual([true]);
    expect(answered("e") && answered("f")).toBe(true);
  });
});

describe("destaque", () => {
  let target: HTMLButtonElement;
  let clicks: number;
  const destaque = (id = "d"): Destaque => ({ id, title: `D ${id}`, text: ["veja"], target: () => (target.isConnected ? target : null), onTarget: (el) => el.click() });

  beforeEach(() => {
    localStorage.clear();
    clicks = 0;
    target = document.createElement("button");
    target.addEventListener("click", () => clicks++);
    document.body.append(target);
  });
  afterEach(() => document.body.replaceChildren());

  it("aponta o alvo, aparece uma vez e Entendi não clica nele", async () => {
    const run = showNovidades([destaque()]);
    expect(document.querySelector(".tip-spot")).not.toBeNull();
    expect(document.querySelector(".wiz-yes")?.textContent).toBe("Entendi");
    expect(document.querySelector(".wiz-no")).toBeNull();
    click(".wiz-yes");
    await run;
    expect(clicks).toBe(0);
    await showNovidades([destaque()]);
    expect(card()).toBeNull();
  });

  it("clicar na área destacada no último passo encerra e aciona o alvo", async () => {
    const run = showNovidades([destaque()]);
    click(".tip-spot");
    await run;
    expect(clicks).toBe(1);
    expect(answered("d")).toBe(true);
  });

  it("empilha com as perguntas; no meio da fila, clicar no alvo só avança", async () => {
    const out: boolean[] = [];
    const run = showNovidades([destaque(), novidade("p", out)]);
    expect(card()?.querySelector(".wiz-count")?.textContent).toBe("1 de 2");
    click(".tip-spot");
    expect(title()).toBe("T p");
    expect(document.querySelector(".tip-spot")).toBeNull();
    click(".wiz-back");
    expect(document.querySelector(".tip-spot")).not.toBeNull();
    click(".wiz-yes");
    click(".wiz-yes");
    await run;
    expect(clicks).toBe(0);
    expect(out).toEqual([false]);
  });

  it("Esc adia; sem alvo, fica para depois sem marcar nada", async () => {
    let run = showNovidades([destaque()]);
    key("Escape");
    await run;
    expect(answered("d")).toBe(false);
    target.remove();
    await showNovidades([destaque("e")]);
    expect(card()).toBeNull();
    expect(answered("e")).toBe(false);
    document.body.append(target);
    run = showNovidades([destaque("e")]);
    expect(card()).not.toBeNull();
    click(".wiz-yes");
    await run;
  });

  it("quem já viu pela chave antiga não vê de novo", async () => {
    localStorage.setItem("fullpad.feedbackTip", "1");
    await showNovidades([{ ...destaque("feedback"), legacyKey: "fullpad.feedbackTip" }]);
    expect(card()).toBeNull();
  });
});
