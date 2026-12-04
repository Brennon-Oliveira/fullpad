import { describe, expect, it } from "vitest";
import reference from "./reference.md?raw";
import { stripDbmlx } from "./dbmlx";
import { parseDbml } from "./model";
import { interpret } from "./test-util";

// A referência vai para agentes de IA: o que ela ensina tem de passar no parser do app.
const blocks = (lang: string) => [...reference.matchAll(new RegExp("^```" + lang + "\\n([\\s\\S]*?)^```$", "gm"))].map((m) => m[1]);

const error = (src: string) => parseDbml(interpret, stripDbmlx(src)).error;

describe("referência dbmlx", () => {
  it("os exemplos de DBML são aceitos", () => {
    const all = blocks("dbml");
    expect(all.length).toBeGreaterThan(4);
    for (const b of all) expect(error(b), b).toBeUndefined();
  });

  it("os exemplos com extensões são aceitos depois de limpos", () => {
    const [include, view, migration] = blocks("dbmlx");
    // o de `!include` depende de arquivos que não existem aqui: só a diretiva precisa sumir
    expect(stripDbmlx(include)).not.toContain("!include");
    expect(stripDbmlx(view).trim()).toBe("");
    expect(error(migration), migration).toBeUndefined();
  });
});
