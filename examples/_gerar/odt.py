"""Gera examples/example.odt (só Python 3)."""
import pathlib
import zipfile

raiz = pathlib.Path(__file__).resolve().parent.parent
imagem = sorted((raiz / "imagens" / "example").glob("*.png"))[0].read_bytes()
NS = " ".join(
    f'xmlns:{n}="urn:oasis:names:tc:opendocument:xmlns:{v}:1.0"'
    for n, v in [("office", "office"), ("text", "text"), ("style", "style"), ("table", "table"), ("draw", "drawing"), ("fo", "xsl-fo-compatible"), ("svg", "svg-compatible")]
) + ' xmlns:xlink="http://www.w3.org/1999/xlink"'
p = lambda t, s="Corpo": f'<text:p text:style-name="{s}">{t}</text:p>'
h = lambda t, n=1: f'<text:h text:style-name="T{n}" text:outline-level="{n}">{t}</text:h>'
frase = "A estação registrou a pressão e a temperatura a cada turno, e a equipe comparou as leituras com o histórico do trimestre. "
linha = lambda *c: "<table:table-row>" + "".join(f"<table:table-cell>{p(x)}</table:table-cell>" for x in c) + "</table:table-row>"
corpo = "".join([
    h("Diário da Estação Norte"),
    p('<text:span text:style-name="N">Negrito</text:span>, <text:a xlink:href="https://example.com">link</text:a> e nota<text:note text:note-class="footnote"><text:note-body>' + p("Dados fictícios.") + "</text:note-body></text:note>."),
    h("Rotina", 2),
    "<text:list>" + "".join(f"<text:list-item>{p(t)}</text:list-item>" for t in ["Abrir a válvula", "Anotar a leitura", "Lacrar"]) + "</text:list>",
    "<table:table><table:table-column table:number-columns-repeated=\"2\"/>" + linha("Turno", "Pressão") + linha("Manhã", "2,4 bar") + "</table:table>",
    p('<draw:frame svg:width="8cm" svg:height="4.5cm"><draw:image xlink:href="Pictures/figura.png"/></draw:frame>'),
    h("Observações"),
    *[p(f"{i}. {frase * 3}") for i in range(1, 21)],  # texto corrido: o leitor pagina sozinho
    h("Conclusão", 1).replace('"T1"', '"Quebra"'),
    p(frase * 2),
])
content = f"""<?xml version="1.0" encoding="UTF-8"?><office:document-content {NS}><office:automatic-styles>
<style:style style:name="Corpo" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.25cm" fo:text-align="justify"/></style:style>
<style:style style:name="T1" style:family="paragraph"><style:text-properties fo:font-size="18pt" fo:font-weight="bold"/></style:style>
<style:style style:name="T2" style:family="paragraph"><style:text-properties fo:font-size="14pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Quebra" style:family="paragraph" style:parent-style-name="T1"><style:paragraph-properties fo:break-before="page"/></style:style>
<style:style style:name="N" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
</office:automatic-styles><office:body><office:text>{corpo}</office:text></office:body></office:document-content>"""
styles = f"""<?xml version="1.0" encoding="UTF-8"?><office:document-styles {NS}><office:automatic-styles>
<style:page-layout style:name="A4"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" fo:margin="2cm"/></style:page-layout>
</office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="A4">
<style:header>{p("Estação Norte · diário")}</style:header></style:master-page></office:master-styles></office:document-styles>"""
with zipfile.ZipFile(raiz / "example.odt", "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("mimetype", "application/vnd.oasis.opendocument.text", compress_type=zipfile.ZIP_STORED)
    z.writestr("content.xml", content)
    z.writestr("styles.xml", styles)
    z.writestr("Pictures/figura.png", imagem)
