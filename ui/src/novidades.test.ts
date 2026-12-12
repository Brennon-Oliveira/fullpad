// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { answered, type Novidade, showNovidades } from "./novidades";

const card = () => document.querySelector(".wiz-card");
const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, cancelable: true }));
const tick = () => new Promise((r) => setTimeout(r, 0));

function novidade(id: string, out: boolean[]): Novidade {
  return { id, title: `T ${id}`, text: ["a", "b"], yes: "Quero", no: "Não", onChoice: (v) => void out.push(v) };
}

describe("aviso de novidade", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => document.body.replaceChildren());

  it("pergunta uma vez e guarda a resposta", async () => {
    const out: boolean[] = [];
    const run = showNovidades([novidade("x", out)]);
    expect(card()?.querySelector(".wiz-title")?.textContent).toBe("T x");
    expect(card()?.querySelectorAll("p")).toHaveLength(2);
    expect(document.activeElement?.className).toBe("wiz-yes");
    document.querySelector<HTMLElement>(".wiz-yes")!.click();
    await run;
    expect(out).toEqual([true]);
    expect(card()).toBeNull();
    expect(answered("x")).toBe(true);
    await showNovidades([novidade("x", out)]);
    expect(card()).toBeNull();
    expect(out).toEqual([true]);
  });

  it("Esc conta como não; clicar fora não fecha", async () => {
    const out: boolean[] = [];
    const run = showNovidades([novidade("y", out)]);
    document.querySelector<HTMLElement>(".wiz-layer")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(card()).not.toBeNull();
    key("Escape");
    await run;
    expect(out).toEqual([false]);
    expect(localStorage.getItem("fullpad.novidade.y")).toBe("nao");
  });

  it("Tab troca de botão, Enter escolhe, e a digitação não passa para trás", async () => {
    const out: boolean[] = [];
    let typed = 0;
    window.addEventListener("keydown", () => typed++);
    const run = showNovidades([novidade("z", out)]);
    expect(key("a")).toBe(false); // bloqueada
    key("Tab");
    expect(document.activeElement?.className).toBe("wiz-no");
    key("Enter");
    await run;
    expect(out).toEqual([false]);
    expect(typed).toBe(0);
  });

  it("várias pendentes aparecem uma depois da outra", async () => {
    const out: boolean[] = [];
    localStorage.setItem("fullpad.novidade.b", "sim");
    const run = showNovidades([novidade("a", out), novidade("b", out), novidade("c", out)]);
    expect(document.querySelectorAll(".wiz-card")).toHaveLength(1);
    expect(card()?.querySelector(".wiz-title")?.textContent).toBe("T a");
    document.querySelector<HTMLElement>(".wiz-yes")!.click();
    await tick();
    expect(card()?.querySelector(".wiz-title")?.textContent).toBe("T c");
    document.querySelector<HTMLElement>(".wiz-no")!.click();
    await run;
    expect(out).toEqual([true, false]);
  });

  it("um erro ao aplicar a escolha não trava as próximas", async () => {
    const out: boolean[] = [];
    const bad: Novidade = { ...novidade("e", out), onChoice: () => Promise.reject(new Error("falhou")) };
    const err = console.error;
    console.error = () => {};
    try {
      const run = showNovidades([bad, novidade("f", out)]);
      document.querySelector<HTMLElement>(".wiz-yes")!.click();
      await tick();
      document.querySelector<HTMLElement>(".wiz-yes")!.click();
      await run;
    } finally {
      console.error = err;
    }
    expect(out).toEqual([true]);
    expect(answered("e")).toBe(true);
  });
});
