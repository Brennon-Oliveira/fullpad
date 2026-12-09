"""Gera examples/example.xlsx, example.xlsm, example.ods e example.xls.

O xlsx, o xlsm e o ods saem só com Python 3. O xls (formato binário antigo do Excel) precisa do
`xlwt` (`pip install xlwt`); sem ele, o script avisa e pula o xls.

As planilhas têm as mesmas três abas, para comparar o leitor nos formatos:
"Leituras" (dados diários, com datas, números, texto com vírgula/aspas/quebra de linha, booleanos e
uma fórmula no fim), "Resumo" (título mesclado, tabela que começa em B3, porcentagem, duração,
data com hora e um erro #DIV/0!) e "Equipe" (oculta, com horários). O xlsm é o mesmo xlsx com o
tipo de pasta "com macros" (sem macro nenhuma dentro). No xls, o `xlwt` grava as fórmulas sem o
valor calculado, então essas células aparecem vazias no Fullpad (como em qualquer leitor que não
recalcula): é o caso que o aviso do topo explica.
"""
import random
import zipfile
from datetime import date, datetime, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parent.parent
rnd = random.Random(2026)

# ---------- dados ----------
operadores = ["Ana Torres", "Bruno Sales", "Cecília Rocha", "Davi Nunes"]
notas = [
    "",
    "Válvula 3 com folga, reapertada",
    'Sensor marcou "erro 12" e voltou sozinho',
    "Neblina forte; leitura repetida às 7h",
    "Troca de turno atrasada\nregistro feito pelo turno seguinte",
    "",
    "Pressão estável, sem ocorrência",
]
inicio = date(2026, 3, 1)
leituras = []  # (data, turno, pressão, temperatura, operador, observação, conferido)
for d in range(30):
    for turno, base in (("Manhã", 14.0), ("Tarde", 21.0), ("Noite", 9.0)):
        leituras.append((
            inicio + timedelta(days=d),
            turno,
            round(2.2 + rnd.random() * 0.6, 2),
            round(base + rnd.uniform(-3, 3), 1),
            operadores[(d + len(turno)) % len(operadores)],
            notas[rnd.randrange(len(notas))],
            rnd.random() > 0.15,
        ))
media_pressao = sum(l[2] for l in leituras) / len(leituras)

semanas = []  # (semana, pressão média, maior temperatura, leituras, variação)
for s in range(4):
    bloco = leituras[s * 21:(s + 1) * 21] or leituras[-3:]
    semanas.append((
        f"Semana {s + 1}",
        sum(l[2] for l in bloco) / len(bloco),
        max(l[3] for l in bloco),
        len(bloco),
        rnd.uniform(-0.08, 0.12),
    ))
gerado_em = datetime(2026, 4, 1, 8, 45, 0)
operacao_horas = 36.25  # 36:15:00

equipe = [  # (nome, função, entrada)
    ("Ana Torres", "Operadora", "06:00"),
    ("Bruno Sales", "Operador", "14:00"),
    ("Cecília Rocha", "Técnica de instrumentos", "08:30"),
    ("Davi Nunes", "Operador noturno", "22:00"),
    ("Elisa Prado", "Coordenação", "09:00"),
]

# ---------- xlsx ----------
EPOCA = date(1899, 12, 30)


def serial(d):
    if isinstance(d, datetime):
        delta = d - datetime(1899, 12, 30)
        return delta.days + delta.seconds / 86400
    return (d - EPOCA).days


def horas(hhmm):
    h, m = map(int, hhmm.split(":"))
    return (h * 60 + m) / 1440


def col(n):
    s = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


strings, indice = [], {}


def si(texto):
    if texto not in indice:
        indice[texto] = len(strings)
        strings.append(texto)
    return indice[texto]


# estilos (cellXfs): 0 normal, 1 negrito, 2 data, 3 data e hora, 4 hora, 5 porcentagem, 6 duração, 7 número 0,00
STYLES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="hh:mm"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="[h]:mm:ss"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>"""


def c_str(ref, texto, s=0):
    return f'<c r="{ref}" t="s"{f" s=\"{s}\"" if s else ""}><v>{si(texto)}</v></c>'


def c_num(ref, valor, s=0, f=None):
    formula = f"<f>{escape(f)}</f>" if f else ""
    return f'<c r="{ref}"{f" s=\"{s}\"" if s else ""}>{formula}<v>{valor!r}</v></c>'


def c_bool(ref, b):
    return f'<c r="{ref}" t="b"><v>{int(b)}</v></c>'


def c_inline(ref, texto):
    return f'<c r="{ref}" t="inlineStr"><is><t>{escape(texto)}</t></is></c>'


def c_err(ref, erro, f):
    return f'<c r="{ref}" t="e"><f>{escape(f)}</f><v>{erro}</v></c>'


def sheet_xml(linhas, extra=""):
    corpo = "".join(f'<row r="{r}">{"".join(cs)}</row>' for r, cs in linhas)
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<sheetData>{corpo}</sheetData>{extra}</worksheet>"
    )


cab = ["Data", "Turno", "Pressão (bar)", "Temperatura (°C)", "Operador", "Observação", "Conferido"]
l1 = [(1, [c_str(f"{col(i)}1", t, 1) for i, t in enumerate(cab)])]
for n, (d, turno, p, t, op, obs, ok) in enumerate(leituras, start=2):
    cs = [c_num(f"A{n}", serial(d), 2), c_str(f"B{n}", turno), c_num(f"C{n}", p, 7), c_num(f"D{n}", t), c_str(f"E{n}", op)]
    if obs:
        cs.append(c_str(f"F{n}", obs))
    cs.append(c_bool(f"G{n}", ok))
    l1.append((n, cs))
fim = len(leituras) + 1
l1.append((fim + 2, [c_str(f"B{fim + 2}", "Média", 1), c_num(f"C{fim + 2}", media_pressao, 7, f"AVERAGE(C2:C{fim})")]))

l2 = [
    (1, [c_str("A1", "Resumo de março · Estação Norte", 1)]),
    (3, [c_str(f"{col(i + 1)}3", t, 1) for i, t in enumerate(["Semana", "Pressão média", "Maior temperatura", "Leituras", "Variação"])]),
]
for k, (nome, pm, tmax, qtd, var) in enumerate(semanas):
    r = 4 + k
    l2.append((r, [
        c_str(f"B{r}", nome),
        c_num(f"C{r}", pm, 7, f"AVERAGE(Leituras!C{2 + k * 21}:C{min(fim, 22 + k * 21)})"),
        c_num(f"D{r}", tmax, 0, f"MAX(Leituras!D{2 + k * 21}:D{min(fim, 22 + k * 21)})"),
        c_num(f"E{r}", qtd),
        c_num(f"F{r}", var, 5),
    ]))
l2 += [
    (9, [c_str("B9", "Total", 1), c_num("E9", sum(s[3] for s in semanas), 0, "SUM(E4:E8)")]),
    (11, [c_str("B11", "Leituras por operador em folga", 0), c_err("C11", "#DIV/0!", "E9/0")]),
    (12, [c_str("B12", "Gerado em"), c_num("C12", serial(gerado_em), 3)]),
    (13, [c_str("B13", "Tempo de operação"), c_num("C13", operacao_horas / 24, 6)]),
]
mescla = '<mergeCells count="1"><mergeCell ref="A1:F1"/></mergeCells>'

l3 = [(1, [c_str("A1", "Nome", 1), c_str("B1", "Função", 1), c_str("C1", "Entrada", 1)])]
for n, (nome, funcao, entrada) in enumerate(equipe, start=2):
    l3.append((n, [c_inline(f"A{n}", nome), c_str(f"B{n}", funcao), c_num(f"C{n}", horas(entrada), 4)]))

abas = [("Leituras", sheet_xml(l1), ""), ("Resumo", sheet_xml(l2, mescla), ""), ("Equipe", sheet_xml(l3), ' state="hidden"')]
shared = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(strings)}" uniqueCount="{len(strings)}">'
    + "".join(f'<si><t xml:space="preserve">{escape(s)}</t></si>' for s in strings)
    + "</sst>"
)
workbook = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
    + "".join(f'<sheet name="{nome}" sheetId="{i + 1}"{estado} r:id="rId{i + 1}"/>' for i, (nome, _, estado) in enumerate(abas))
    + "</sheets></workbook>"
)
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
rels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + "".join(f'<Relationship Id="rId{i + 1}" Type="{REL}/worksheet" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(abas)))
    + f'<Relationship Id="rId{len(abas) + 1}" Type="{REL}/sharedStrings" Target="sharedStrings.xml"/>'
    + f'<Relationship Id="rId{len(abas) + 2}" Type="{REL}/styles" Target="styles.xml"/></Relationships>'
)
SML = "application/vnd.openxmlformats-officedocument.spreadsheetml"
def tipos(principal):
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        f'<Override PartName="/xl/workbook.xml" ContentType="{principal}"/>'
        + "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="{SML}.worksheet+xml"/>' for i in range(len(abas)))
        + f'<Override PartName="/xl/sharedStrings.xml" ContentType="{SML}.sharedStrings+xml"/>'
        f'<Override PartName="/xl/styles.xml" ContentType="{SML}.styles+xml"/></Types>'
    )


raiz_rels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    f'<Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>'
)
# o xlsm só muda o tipo da pasta de trabalho
for nome, principal in (("example.xlsx", f"{SML}.sheet.main+xml"), ("example.xlsm", "application/vnd.ms-excel.sheet.macroEnabled.main+xml")):
    with zipfile.ZipFile(OUT / nome, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", tipos(principal))
        z.writestr("_rels/.rels", raiz_rels)
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/_rels/workbook.xml.rels", rels)
        z.writestr("xl/styles.xml", STYLES)
        z.writestr("xl/sharedStrings.xml", shared)
        for i, (_, xml, _) in enumerate(abas):
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", xml)

# ---------- ods ----------
NS = " ".join(
    f'xmlns:{n}="urn:oasis:names:tc:opendocument:xmlns:{v}:1.0"'
    for n, v in [("office", "office"), ("text", "text"), ("table", "table"), ("style", "style"), ("fo", "xsl-fo-compatible")]
) + ' xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0" office:version="1.3"'


def o_str(texto):
    paras = "".join(f"<text:p>{escape(p)}</text:p>" for p in texto.split("\n"))
    return f'<table:table-cell office:value-type="string">{paras}</table:table-cell>'


def o_num(v, f=None):
    formula = f' table:formula="of:={escape(f)}"' if f else ""
    return f'<table:table-cell office:value-type="float" office:value="{v!r}"{formula}><text:p>{v:.10g}</text:p></table:table-cell>'


def o_pct(v):
    return f'<table:table-cell office:value-type="percentage" office:value="{v!r}"><text:p>{v:.1%}</text:p></table:table-cell>'


def o_data(d):
    valor = d.isoformat()
    return f'<table:table-cell office:value-type="date" office:date-value="{valor}"><text:p>{valor}</text:p></table:table-cell>'


def o_hora(hhmm):
    h, m = hhmm.split(":")
    return f'<table:table-cell office:value-type="time" office:time-value="PT{h}H{m}M00S"><text:p>{hhmm}</text:p></table:table-cell>'


def o_bool(b):
    return f'<table:table-cell office:value-type="boolean" office:boolean-value="{str(b).lower()}"><text:p>{"VERDADEIRO" if b else "FALSO"}</text:p></table:table-cell>'


VAZIA = "<table:table-cell/>"


def linha(*cs):
    return "<table:table-row>" + "".join(cs) + "</table:table-row>"


def vazias(n):
    return f'<table:table-row table:number-rows-repeated="{n}"><table:table-cell/></table:table-row>'


t1 = [linha(*[o_str(t) for t in cab])]
for d, turno, p, t, op, obs, ok in leituras:
    t1.append(linha(o_data(d), o_str(turno), o_num(p), o_num(t), o_str(op), o_str(obs) if obs else VAZIA, o_bool(ok)))
t1 += [vazias(1), linha(VAZIA, o_str("Média"), o_num(media_pressao, f"AVERAGE([.C2:.C{fim}])"))]

t2 = [
    linha('<table:table-cell office:value-type="string" table:number-columns-spanned="6"><text:p>Resumo de março · Estação Norte</text:p></table:table-cell>', '<table:covered-table-cell table:number-columns-repeated="5"/>'),
    vazias(1),
    linha(VAZIA, *[o_str(t) for t in ["Semana", "Pressão média", "Maior temperatura", "Leituras", "Variação"]]),
]
for nome, pm, tmax, qtd, var in semanas:
    t2.append(linha(VAZIA, o_str(nome), o_num(pm), o_num(tmax), o_num(qtd), o_pct(var)))
t2 += [
    vazias(1),
    linha(VAZIA, o_str("Total"), VAZIA, VAZIA, o_num(sum(s[3] for s in semanas), "SUM([.E4:.E8])")),
    vazias(1),
    linha(VAZIA, o_str("Leituras por operador em folga"), '<table:table-cell table:formula="of:=[.E9]/0" office:value-type="string" office:string-value="" calcext:value-type="error"><text:p>#DIV/0!</text:p></table:table-cell>'),
    linha(VAZIA, o_str("Gerado em"), f'<table:table-cell office:value-type="date" office:date-value="{gerado_em.isoformat()}"><text:p>{gerado_em:%d/%m/%Y %H:%M}</text:p></table:table-cell>'),
    linha(VAZIA, o_str("Tempo de operação"), '<table:table-cell office:value-type="time" office:time-value="PT36H15M00S"><text:p>36:15:00</text:p></table:table-cell>'),
]

t3 = [linha(o_str("Nome"), o_str("Função"), o_str("Entrada"))]
for nome, funcao, entrada in equipe:
    t3.append(linha(o_str(nome), o_str(funcao), o_hora(entrada)))


def tabela(nome, linhas, oculta=False):
    estilo = ' table:style-name="Oculta"' if oculta else ""
    return f'<table:table table:name="{nome}"{estilo}><table:table-column table:number-columns-repeated="7"/>{"".join(linhas)}</table:table>'


content = (
    f'<?xml version="1.0" encoding="UTF-8"?><office:document-content {NS}><office:automatic-styles>'
    '<style:style style:name="Oculta" style:family="table"><style:table-properties table:display="false"/></style:style>'
    "</office:automatic-styles><office:body><office:spreadsheet>"
    + tabela("Leituras", t1) + tabela("Resumo", t2) + tabela("Equipe", t3, oculta=True)
    + "</office:spreadsheet></office:body></office:document-content>"
)
manifest = (
    '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">'
    '<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>'
    '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>'
)
with zipfile.ZipFile(OUT / "example.ods", "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("mimetype", "application/vnd.oasis.opendocument.spreadsheet", compress_type=zipfile.ZIP_STORED)
    z.writestr("content.xml", content)
    z.writestr("META-INF/manifest.xml", manifest)

# ---------- xls ----------
try:
    import xlwt
except ImportError:
    print("xlwt não instalado (pip install xlwt): example.xls não foi gerado")
else:
    wb = xlwt.Workbook(encoding="utf-8")
    negrito = xlwt.easyxf("font: bold on")
    st_data = xlwt.easyxf(num_format_str="DD/MM/YYYY")
    st_dec = xlwt.easyxf(num_format_str="0.00")
    st_pct = xlwt.easyxf(num_format_str="0.0%")
    st_dh = xlwt.easyxf(num_format_str="DD/MM/YYYY HH:MM")
    st_dur = xlwt.easyxf(num_format_str="[h]:mm:ss")
    st_hora = xlwt.easyxf(num_format_str="HH:MM")

    ws = wb.add_sheet("Leituras")
    for i, t in enumerate(cab):
        ws.write(0, i, t, negrito)
    for n, (d, turno, p, t, op, obs, ok) in enumerate(leituras, start=1):
        ws.write(n, 0, serial(d), st_data)
        ws.write(n, 1, turno)
        ws.write(n, 2, p, st_dec)
        ws.write(n, 3, t)
        ws.write(n, 4, op)
        if obs:
            ws.write(n, 5, obs)
        ws.write(n, 6, ok)
    ws.write(fim + 1, 1, "Média", negrito)
    ws.write(fim + 1, 2, xlwt.Formula(f"AVERAGE(C2:C{fim})"), st_dec)  # sem valor salvo

    ws = wb.add_sheet("Resumo")
    ws.write_merge(0, 0, 0, 5, "Resumo de março · Estação Norte", negrito)
    for i, t in enumerate(["Semana", "Pressão média", "Maior temperatura", "Leituras", "Variação"]):
        ws.write(2, i + 1, t, negrito)
    for k, (nome, pm, tmax, qtd, var) in enumerate(semanas):
        r = 3 + k
        ws.write(r, 1, nome)
        ws.write(r, 2, pm, st_dec)
        ws.write(r, 3, tmax)
        ws.write(r, 4, qtd)
        ws.write(r, 5, var, st_pct)
    ws.write(8, 1, "Total", negrito)
    ws.write(8, 4, sum(s[3] for s in semanas))
    ws.write(10, 1, "Leituras por operador em folga")
    ws.row(10).set_cell_error(2, "#DIV/0!")
    ws.write(11, 1, "Gerado em")
    ws.write(11, 2, serial(gerado_em), st_dh)
    ws.write(12, 1, "Tempo de operação")
    ws.write(12, 2, operacao_horas / 24, st_dur)

    ws = wb.add_sheet("Equipe")
    ws.visibility = 1  # oculta
    for i, t in enumerate(["Nome", "Função", "Entrada"]):
        ws.write(0, i, t, negrito)
    for n, (nome, funcao, entrada) in enumerate(equipe, start=1):
        ws.write(n, 0, nome)
        ws.write(n, 1, funcao)
        ws.write(n, 2, horas(entrada), st_hora)
    wb.save(str(OUT / "example.xls"))
