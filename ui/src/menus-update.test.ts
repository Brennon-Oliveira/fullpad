// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { mountMenuBar } from "./menus";

describe("aviso de atualização na barra de menus", () => {
  it("aparece antes do botão de feedback, abre a confirmação e some", () => {
    let checks = 0;
    const actions = new Proxy({} as never, {
      get: (_t, name: string) => (name === "version" ? () => "1.0.0" : () => void (name === "checkUpdates" && checks++)),
    });
    const root = document.createElement("div");
    const bar = mountMenuBar(root, actions);
    const button = () => root.querySelector<HTMLButtonElement>(".updatebtn");
    expect(button()).toBeNull();
    bar.setUpdate("2.0.0");
    expect(button()?.textContent).toBe("Atualizar para 2.0.0");
    expect(button()?.nextElementSibling?.classList.contains("feedbackbtn")).toBe(true);
    button()!.click();
    expect(checks).toBe(1);
    bar.setUpdate(null);
    expect(button()).toBeNull();
  });
});
