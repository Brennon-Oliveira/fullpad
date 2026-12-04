// @vitest-environment jsdom
import JSZip from "jszip";
import { expect, it } from "vitest";
import { renderDocx } from "./docxdoc";

const NS = ["office", "text", "style", "fo", "xlink", "table", "draw", "svg"].map((n) => `xmlns:${n}="urn:${n}"`).join(" ");

it("desenha um ODT com estilo, título, quebra de página e link filtrado", async () => {
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text");
  zip.file(
    "content.xml",
    `<office:document-content ${NS}><office:automatic-styles>
      <style:style style:name="N"><style:text-properties fo:font-weight="bold" fo:color="url(x);}"/></style:style>
      <style:style style:name="Q"><style:paragraph-properties fo:break-before="page"/></style:style>
    </office:automatic-styles><office:body><office:text>
      <text:h text:outline-level="1">Título</text:h>
      <text:p><text:span text:style-name="N">&lt;script&gt;</text:span><text:a xlink:href="javascript:alert(1)">armadilha</text:a></text:p>
      <text:p text:style-name="Q">segunda</text:p>
    </office:text></office:body></office:document-content>`,
  );
  const doc = await renderDocx(await zip.generateAsync({ type: "uint8array" }));
  const body = new DOMParser().parseFromString(doc.body, "text/html").body;
  expect(body.querySelectorAll("section.docx")).toHaveLength(2);
  expect(doc.headings.map((h) => h.label)).toEqual(["Título"]);
  expect(body.querySelector("script")).toBeNull();
  expect(body.querySelector("a")!.hasAttribute("href")).toBe(false);
  expect(body.querySelector("span")!.getAttribute("style")).toBe("font-weight: bold;");
});
