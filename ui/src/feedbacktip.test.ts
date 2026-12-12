// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { showFeedbackTip } from "./feedbacktip";

const layer = () => document.querySelector(".tip-layer");
const click = (sel: string) => document.querySelector<HTMLElement>(sel)!.click();

describe("destaque do botão de feedback", () => {
  let target: HTMLButtonElement;
  let clicks: number;

  beforeEach(() => {
    localStorage.clear();
    clicks = 0;
    target = document.createElement("button");
    target.addEventListener("click", () => clicks++);
    document.body.append(target);
  });
  afterEach(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    document.body.replaceChildren();
  });

  it("aparece uma única vez", () => {
    showFeedbackTip(target);
    expect(layer()).not.toBeNull();
    click(".tip-ok");
    expect(layer()).toBeNull();
    showFeedbackTip(target);
    expect(layer()).toBeNull();
  });

  it("clicar no texto do cartão não fecha; Esc fecha", () => {
    showFeedbackTip(target);
    click(".tip-card p");
    expect(layer()).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(layer()).toBeNull();
    expect(clicks).toBe(0);
  });

  it("clicar na área destacada aciona o botão", () => {
    showFeedbackTip(target);
    click(".tip-spot");
    expect(layer()).toBeNull();
    expect(clicks).toBe(1);
  });
});

describe("destaque do botão de feedback, ordem com outros avisos", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => document.body.replaceChildren());

  it("só termina quando o destaque fecha, e na hora se já foi visto", async () => {
    const target = document.createElement("button");
    document.body.append(target);
    let closed = false;
    const p = showFeedbackTip(target).then(() => (closed = true));
    await Promise.resolve();
    expect(closed).toBe(false);
    document.querySelector<HTMLElement>(".tip-ok")!.click();
    await p;
    expect(closed).toBe(true);
    await showFeedbackTip(target); // já visto: resolve sem mostrar nada
    expect(document.querySelector(".tip-layer")).toBeNull();
  });
});
