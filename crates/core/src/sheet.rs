//! Planilhas (xlsx, xlsm, xls, ods) abertas **só para leitura**.
//!
//! Cada aba da planilha vira um CSV (vírgula, aspas do RFC 4180) que a UI mostra na mesma tabela
//! dos arquivos `.csv`, sem edição. Fica de fora tudo o que não é valor: formatação, gráficos,
//! imagens, mesclagem e fórmulas (vale o último valor que o programa de origem salvou; nada é
//! recalculado).
//!
//! O texto sai alinhado ao A1: a linha 1 do CSV é a linha 1 da planilha e a coluna A é a primeira,
//! para os números e as letras da tabela baterem com os do Excel.
//!
//! Limites: o arquivo até [`MAX_FILE`], até [`MAX_CELLS`] células com valor por aba e o texto até
//! [`crate::csv::MAX_CHARS`]. Passou disso, a aba sai cortada (`truncated`). No xlsx (o formato
//! mais comum) as células são lidas em fluxo, sem montar a grade inteira; no xls e no ods a
//! biblioteca monta a grade da aba em memória, com o teto dela (`calamine::MAX_CELLS`).

use crate::error::{Error, Result};
use calamine::{Data, DataRef, Ods, Reader, SheetType, SheetVisible, Sheets, Xls, Xlsx, open_workbook};
use serde::Serialize;
use std::fs::File;
use std::io::BufReader;
use std::path::Path;

/// Maior planilha aceita (tamanho do arquivo no disco).
pub const MAX_FILE: u64 = 100 * 1024 * 1024;
/// Células com valor lidas por aba; o resto é cortado.
pub const MAX_CELLS: usize = 5_000_000;

/// Uma aba de dados da planilha (abas de gráfico e de diálogo ficam de fora).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SheetInfo {
    pub name: String,
    /// Oculta no arquivo de origem: aparece, marcada, porque os dados dela também são da planilha.
    pub hidden: bool,
}

/// Uma aba convertida em CSV.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SheetText {
    pub text: String,
    /// Linhas e colunas do texto (contando as vazias até o último valor).
    pub rows: u32,
    pub cols: u32,
    /// A aba passou de um limite e o texto não tem tudo.
    pub truncated: bool,
}

type Book = Sheets<BufReader<File>>;

fn invalid(e: impl std::fmt::Display) -> Error {
    Error::Invalid(format!("Não foi possível ler a planilha: {e}"))
}

fn open(path: &Path) -> Result<Book> {
    let size = std::fs::metadata(path).map_err(|source| Error::Io { path: path.to_path_buf(), source })?.len();
    if size > MAX_FILE {
        return Err(Error::Invalid(format!(
            "A planilha tem {} MB; o Fullpad abre planilhas de até {} MB.",
            size / (1024 * 1024),
            MAX_FILE / (1024 * 1024)
        )));
    }
    let ext = path.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    Ok(match ext.as_str() {
        "xls" => Sheets::Xls(open_workbook::<Xls<_>, _>(path).map_err(invalid)?),
        "xlsx" | "xlsm" => Sheets::Xlsx(open_workbook::<Xlsx<_>, _>(path).map_err(invalid)?),
        "ods" => Sheets::Ods(open_workbook::<Ods<_>, _>(path).map_err(invalid)?),
        _ => calamine::open_workbook_auto(path).map_err(invalid)?,
    })
}

fn worksheets(book: &Book) -> Vec<SheetInfo> {
    book.sheets_metadata()
        .iter()
        .filter(|s| s.typ == SheetType::WorkSheet)
        .map(|s| SheetInfo { name: s.name.clone(), hidden: s.visible != SheetVisible::Visible })
        .collect()
}

/// As abas de dados, na ordem do arquivo.
pub fn list(path: &Path) -> Result<Vec<SheetInfo>> {
    let sheets = worksheets(&open(path)?);
    if sheets.is_empty() {
        return Err(Error::Invalid("A planilha não tem abas de dados.".into()));
    }
    Ok(sheets)
}

/// Os tetos da conferência de bomba de compressão para xlsx, xlsm e ods: os do DOCX **sem o teto
/// total**. Uma planilha comum é XML que comprime bem (umas 15 vezes), então uma de 17 MB já passa
/// de 256 MB descomprimida; quem pega a bomba de verdade é a regra por entrada (mais de 32 MB
/// expandindo mais de 200 vezes) e o número de entradas.
pub(crate) const ZIP_LIMITS: crate::docx::Limits = crate::docx::Limits { total: u64::MAX, ..crate::docx::LIMITS };

/// Confere o ZIP de uma planilha antes de carregar (como `docx::scan`, com [`ZIP_LIMITS`]). Um
/// arquivo que não é ZIP (o `.xls` é binário) passa: o leitor o recusa ou lê com os tetos dele.
pub fn scan(path: &Path) -> Result<crate::reader::PdfScan> {
    crate::docx::scan_with(path, ZIP_LIMITS)
}

/// A aba `index` (na ordem de [`list`]) como CSV.
pub fn read(path: &Path, index: usize) -> Result<SheetText> {
    read_limited(path, index, MAX_CELLS, crate::csv::MAX_CHARS)
}

/// Grava a aba `index` em `dest` como CSV em UTF-8 **com BOM** (sem ele, o Excel do Windows lê os
/// acentos como Windows-1252), com escrita atômica. A planilha não é tocada. Devolve o que foi
/// gravado, sem o texto (a UI só precisa saber se a aba saiu cortada).
pub fn export(path: &Path, index: usize, dest: &Path) -> Result<SheetText> {
    let mut out = read(path, index)?;
    let mut bytes = Vec::with_capacity(out.text.len() + 3);
    bytes.extend_from_slice("\u{feff}".as_bytes());
    bytes.extend_from_slice(out.text.as_bytes());
    crate::atomic::write_atomic(dest, &bytes)?;
    out.text = String::new();
    Ok(out)
}

fn read_limited(path: &Path, index: usize, max_cells: usize, max_chars: usize) -> Result<SheetText> {
    let mut book = open(path)?;
    let name = worksheets(&book).into_iter().nth(index).ok_or_else(|| Error::Invalid("Essa aba não existe mais na planilha.".into()))?.name;
    let mut cells: Vec<(u32, u32, String)> = Vec::new();
    let mut truncated = false;
    // as células chegam por linha (o xlsx em fluxo e o `used_cells` dos outros): quando só os
    // valores já passam do teto de texto (cada um com ao menos um separador), o CSV vai ser cortado
    // antes de qualquer célula seguinte, então parar aqui não muda o resultado e poupa memória
    let mut chars = 0usize;
    let mut push = |row: u32, col: u32, value: String| {
        if value.is_empty() {
            return true;
        }
        if cells.len() >= max_cells || chars > max_chars {
            truncated = true;
            return false;
        }
        chars += value.chars().count() + 1;
        cells.push((row, col, value));
        true
    };
    match &mut book {
        Sheets::Xlsx(x) => {
            let mut reader = x.worksheet_cells_reader(&name).map_err(invalid)?;
            while let Some(cell) = reader.next_cell().map_err(invalid)? {
                let (r, c) = cell.get_position();
                if !push(r, c, value_ref(cell.get_value())) {
                    break;
                }
            }
        }
        Sheets::Xlsb(x) => {
            let mut reader = x.worksheet_cells_reader(&name).map_err(invalid)?;
            while let Some(cell) = reader.next_cell().map_err(invalid)? {
                let (r, c) = cell.get_position();
                if !push(r, c, value_ref(cell.get_value())) {
                    break;
                }
            }
        }
        _ => {
            let range = book.worksheet_range(&name).map_err(invalid)?;
            let (r0, c0) = range.start().unwrap_or((0, 0));
            for (r, c, v) in range.used_cells() {
                if !push(r0 + r as u32, c0 + c as u32, value(v)) {
                    break;
                }
            }
        }
    }
    let mut out = to_csv(cells, max_chars);
    out.truncated |= truncated;
    Ok(out)
}

/// Monta o CSV com as células já lidas (fora de ordem, talvez repetidas: vale a última).
fn to_csv(mut cells: Vec<(u32, u32, String)>, max_chars: usize) -> SheetText {
    // ordem estável: entre duas da mesma posição, a lida por último fica por último
    cells.sort_by_key(|&(r, c, _)| (r, c));
    let mut text = String::new();
    let mut chars = 0usize;
    let (mut rows, mut cols) = (0u32, 0u32);
    let mut truncated = false;
    let mut i = 0;
    'rows: while i < cells.len() {
        let row = cells[i].0;
        // linhas vazias até esta (a primeira linha do texto é a linha 1 da planilha)
        let gap = (row - rows) as usize;
        if chars + gap > max_chars {
            truncated = true;
            break;
        }
        for _ in rows..row {
            text.push('\n');
        }
        chars += gap;
        // `col`: colunas já escritas nesta linha
        let mut col = 0u32;
        while i < cells.len() && cells[i].0 == row {
            let (_, c, ref v) = cells[i];
            // repetida: só a última
            if i + 1 < cells.len() && cells[i + 1].0 == row && cells[i + 1].1 == c {
                i += 1;
                continue;
            }
            let field = quote(v);
            // uma vírgula antes de cada campo, menos o primeiro da linha (vazios incluídos)
            let commas = if col == 0 { c as usize } else { (c - col) as usize + 1 };
            let need = commas + field.chars().count() + 1;
            if chars + need > max_chars {
                truncated = true;
                // a linha começada fica (cortada), para não sumir o que já cabia; o `\n` dela já
                // estava reservado na conta do campo anterior
                if col > 0 {
                    text.push('\n');
                    rows = row + 1;
                    cols = cols.max(col);
                }
                break 'rows;
            }
            for _ in 0..commas {
                text.push(',');
            }
            text.push_str(&field);
            chars += need - 1;
            col = c + 1;
            i += 1;
        }
        text.push('\n');
        chars += 1;
        rows = row + 1;
        cols = cols.max(col);
    }
    SheetText { text, rows, cols, truncated }
}

/// Aspas só quando precisa (vírgula, aspas ou quebra de linha), como o RFC 4180.
fn quote(v: &str) -> String {
    if v.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", v.replace('"', "\"\""))
    } else {
        v.to_string()
    }
}

fn value(v: &Data) -> String {
    match v {
        Data::Int(n) => n.to_string(),
        Data::Float(f) => float(*f),
        Data::String(s) => s.clone(),
        Data::Bool(b) => boolean(*b),
        Data::DateTime(d) => datetime(d),
        Data::DateTimeIso(s) => s.replacen('T', " ", 1),
        Data::DurationIso(s) => iso_duration(s),
        Data::Error(e) => e.to_string(),
        Data::Empty => String::new(),
    }
}

fn value_ref(v: &DataRef) -> String {
    match v {
        DataRef::Int(n) => n.to_string(),
        DataRef::Float(f) => float(*f),
        DataRef::String(s) => s.clone(),
        DataRef::SharedString(s) => (*s).to_string(),
        DataRef::Bool(b) => boolean(*b),
        DataRef::DateTime(d) => datetime(d),
        DataRef::DateTimeIso(s) => s.replacen('T', " ", 1),
        DataRef::DurationIso(s) => iso_duration(s),
        DataRef::Error(e) => e.to_string(),
        DataRef::Empty => String::new(),
    }
}

fn boolean(b: bool) -> String {
    if b { "VERDADEIRO" } else { "FALSO" }.to_string()
}

/// Como o Excel mostra: até 15 algarismos significativos (0,1 + 0,2 é 0.3, não 0.30000000000000004).
fn float(f: f64) -> String {
    if !f.is_finite() {
        return f.to_string();
    }
    if f.fract() == 0.0 && f.abs() < 1e15 {
        return (f as i64).to_string();
    }
    let rounded: f64 = format!("{f:.14e}").parse().unwrap_or(f);
    rounded.to_string()
}

/// Hora ou duração do ODS, que vem em ISO 8601 (`PT06H00M00S`, `P1DT12H`, `-PT0.5S`), no mesmo
/// formato do xlsx: `06:00:00`, `36:15:00`. O ODS não separa horário de duração (os dois são
/// `time`). Se não reconhecer, mostra o texto como veio.
fn iso_duration(s: &str) -> String {
    fn parse(s: &str) -> Option<i64> {
        let (neg, rest) = match s.strip_prefix('-') { Some(r) => (true, r), None => (false, s) };
        let rest = rest.strip_prefix('P')?;
        let (days, time) = match rest.split_once('T') { Some((d, t)) => (d, t), None => (rest, "") };
        let mut secs = 0f64;
        if !days.is_empty() {
            secs += days.strip_suffix('D')?.parse::<f64>().ok()? * 86_400.0;
        }
        let mut num = String::new();
        for ch in time.chars() {
            let mult = match ch {
                'H' => 3600.0,
                'M' => 60.0,
                'S' => 1.0,
                c if c.is_ascii_digit() || c == '.' || c == ',' => {
                    num.push(if c == ',' { '.' } else { c });
                    continue;
                }
                _ => return None,
            };
            secs += num.parse::<f64>().ok()? * mult;
            num.clear();
        }
        if !num.is_empty() || (days.is_empty() && time.is_empty()) {
            return None;
        }
        let secs = secs.round() as i64;
        Some(if neg { -secs } else { secs })
    }
    match parse(s) {
        Some(secs) => {
            let sign = if secs < 0 { "-" } else { "" };
            let secs = secs.abs();
            format!("{sign}{:02}:{:02}:{:02}", secs / 3600, secs / 60 % 60, secs % 60)
        }
        None => s.to_string(),
    }
}

/// Data em ISO (`2026-03-14`), com hora quando tem (`2026-03-14 08:30:00`), só a hora quando é
/// um horário (`08:30:00`) e duração em horas (`36:15:00`).
fn datetime(d: &calamine::ExcelDateTime) -> String {
    let serial = d.as_f64();
    if d.is_duration() {
        let secs = (serial * 86_400.0).round() as i64;
        let sign = if secs < 0 { "-" } else { "" };
        let secs = secs.abs();
        return format!("{sign}{}:{:02}:{:02}", secs / 3600, secs / 60 % 60, secs % 60);
    }
    let (y, mo, da, h, mi, s, _) = d.to_ymd_hms_milli();
    let has_time = h != 0 || mi != 0 || s != 0;
    if (0.0..1.0).contains(&serial) {
        format!("{h:02}:{mi:02}:{s:02}")
    } else if has_time {
        format!("{y:04}-{mo:02}-{da:02} {h:02}:{mi:02}:{s:02}")
    } else {
        format!("{y:04}-{mo:02}-{da:02}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn example(ext: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples").join(format!("example.{ext}"))
    }

    fn cell(r: u32, c: u32, v: &str) -> (u32, u32, String) {
        (r, c, v.to_string())
    }

    #[test]
    fn csv_alinhado_ao_a1() {
        // B2 e D2 com valor, A1 vazio: linha 1 vazia, coluna A vazia, C2 vazia entre os dois
        let out = to_csv(vec![cell(1, 3, "fim"), cell(1, 1, "início"), cell(3, 0, "a")], 1000);
        assert_eq!(out.text, "\n,início,,fim\n\na\n");
        assert_eq!((out.rows, out.cols, out.truncated), (4, 4, false));
    }

    #[test]
    fn aspas_e_repetidas() {
        let out = to_csv(vec![cell(0, 0, "x"), cell(0, 1, "a, \"b\"\nc"), cell(0, 0, "y")], 1000);
        assert_eq!(out.text, "y,\"a, \"\"b\"\"\nc\"\n");
    }

    #[test]
    fn corta_no_limite_de_texto() {
        let cells: Vec<_> = (0..100).map(|r| cell(r, 0, "valor")).collect();
        let out = to_csv(cells, 30);
        assert!(out.truncated);
        assert!(out.text.chars().count() <= 30);
        assert!(out.text.starts_with("valor\nvalor\n"));
        // linhas vazias demais também cortam
        let out = to_csv(vec![cell(1_000_000, 0, "x")], 1000);
        assert!(out.truncated);
        assert_eq!(out.text, "");
    }

    #[test]
    fn numeros_como_no_excel() {
        assert_eq!(float(0.1 + 0.2), "0.3");
        assert_eq!(float(42.0), "42");
        assert_eq!(float(-3.5), "-3.5");
        assert_eq!(float(1e20), "100000000000000000000");
        assert_eq!(float(2.27), "2.27");
    }

    #[test]
    fn horas_e_duracoes_do_ods() {
        assert_eq!(iso_duration("PT06H00M00S"), "06:00:00");
        assert_eq!(iso_duration("PT36H15M00S"), "36:15:00");
        assert_eq!(iso_duration("P1DT2H30M"), "26:30:00");
        assert_eq!(iso_duration("PT8H30M15.6S"), "08:30:16");
        assert_eq!(iso_duration("-PT1H"), "-01:00:00");
        assert_eq!(iso_duration("PT0,5S"), "00:00:01");
        for raro in ["", "P", "PT", "PT5X", "6h", "PT5"] {
            assert_eq!(iso_duration(raro), raro);
        }
    }

    #[test]
    fn xlsx_de_exemplo() {
        let path = example("xlsx");
        let abas = list(&path).unwrap();
        let nomes: Vec<_> = abas.iter().map(|a| (a.name.as_str(), a.hidden)).collect();
        assert_eq!(nomes, [("Leituras", false), ("Resumo", false), ("Equipe", true)]);

        let leituras = read(&path, 0).unwrap();
        let linhas: Vec<&str> = leituras.text.lines().collect();
        assert_eq!(linhas[0], "Data,Turno,Pressão (bar),Temperatura (°C),Operador,Observação,Conferido");
        assert!(linhas[1].starts_with("2026-03-01,Manhã,"), "{}", linhas[1]);
        assert!(leituras.text.contains("\"Troca de turno atrasada\nregistro feito pelo turno seguinte\""));
        assert!(leituras.text.contains("\"Sensor marcou \"\"erro 12\"\" e voltou sozinho\""));
        assert!(leituras.text.contains(",VERDADEIRO\n") && leituras.text.contains(",FALSO\n"));
        assert!(leituras.text.contains("\n,Média,2."), "a fórmula sai com o valor salvo");
        assert_eq!(leituras.cols, 7);
        assert!(!leituras.truncated);

        let resumo = read(&path, 1).unwrap();
        let linhas: Vec<&str> = resumo.text.split('\n').collect();
        assert_eq!(linhas[0], "Resumo de março · Estação Norte");
        assert_eq!(linhas[1], "");
        assert_eq!(linhas[2], ",Semana,Pressão média,Maior temperatura,Leituras,Variação");
        assert_eq!(linhas[10], ",Leituras por operador em folga,#DIV/0!");
        assert_eq!(linhas[11], ",Gerado em,2026-04-01 08:45:00");
        assert_eq!(linhas[12], ",Tempo de operação,36:15:00");

        let equipe = read(&path, 2).unwrap();
        assert!(equipe.text.starts_with("Nome,Função,Entrada\nAna Torres,Operadora,06:00:00\n"), "{}", equipe.text);
        assert!(read(&path, 3).is_err());
    }

    #[test]
    fn para_de_ler_quando_o_texto_ja_passou_do_teto() {
        let path = example("xlsx");
        let inteira = read(&path, 0).unwrap();
        // um teto pequeno: o resultado é o mesmo começo que o texto inteiro, só que cortado
        let cortada = read_limited(&path, 0, MAX_CELLS, 300).unwrap();
        assert!(cortada.truncated);
        assert!(cortada.text.chars().count() <= 300);
        assert!(inteira.text.starts_with(&cortada.text));
        assert!(read_limited(&path, 0, 10, crate::csv::MAX_CHARS).unwrap().truncated);
    }

    #[test]
    fn exporta_a_aba_com_bom() {
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("Resumo.csv");
        let out = export(&example("xlsx"), 1, &dest).unwrap();
        assert!(!out.truncated && out.text.is_empty());
        let bytes = std::fs::read(&dest).unwrap();
        assert_eq!(&bytes[..3], b"\xef\xbb\xbf");
        assert_eq!(std::str::from_utf8(&bytes[3..]).unwrap(), read(&example("xlsx"), 1).unwrap().text);
        assert!(export(&example("xlsx"), 9, &dest).is_err());
    }

    #[test]
    fn ods_de_exemplo() {
        let path = example("ods");
        let abas = list(&path).unwrap();
        let nomes: Vec<_> = abas.iter().map(|a| (a.name.as_str(), a.hidden)).collect();
        assert_eq!(nomes, [("Leituras", false), ("Resumo", false), ("Equipe", true)]);
        let leituras = read(&path, 0).unwrap();
        let linhas: Vec<&str> = leituras.text.lines().collect();
        assert_eq!(linhas[0], "Data,Turno,Pressão (bar),Temperatura (°C),Operador,Observação,Conferido");
        assert!(linhas[1].starts_with("2026-03-01,Manhã,"), "{}", linhas[1]);
        assert!(leituras.text.contains("\"Troca de turno atrasada\nregistro feito pelo turno seguinte\""));
        let resumo = read(&path, 1).unwrap();
        assert!(resumo.text.starts_with("Resumo de março · Estação Norte\n\n,Semana,"), "{}", resumo.text);
        assert!(resumo.text.contains(",Gerado em,2026-04-01 08:45:00\n"), "{}", resumo.text);
        assert!(resumo.text.contains(",Tempo de operação,36:15:00"), "{}", resumo.text);
        let equipe = read(&path, 2).unwrap();
        assert!(equipe.text.starts_with("Nome,Função,Entrada\nAna Torres,Operadora,06:00:00\n"), "{}", equipe.text);
    }

    #[test]
    fn arquivo_que_nao_e_planilha() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("falsa.xlsx");
        std::fs::write(&path, b"isto nao e uma planilha").unwrap();
        assert!(list(&path).is_err());
        assert!(list(&dir.path().join("sumiu.xlsx")).is_err());
    }

    #[test]
    fn xlsm_de_exemplo_le_como_o_xlsx() {
        let abas = list(&example("xlsm")).unwrap();
        assert_eq!(abas, list(&example("xlsx")).unwrap());
        for i in 0..abas.len() {
            assert_eq!(read(&example("xlsm"), i).unwrap().text, read(&example("xlsx"), i).unwrap().text);
        }
    }

    #[test]
    fn xls_de_exemplo() {
        let path = example("xls");
        let abas = list(&path).unwrap();
        let nomes: Vec<_> = abas.iter().map(|a| (a.name.as_str(), a.hidden)).collect();
        assert_eq!(nomes, [("Leituras", false), ("Resumo", false), ("Equipe", true)]);

        let leituras = read(&path, 0).unwrap();
        let linhas: Vec<&str> = leituras.text.lines().collect();
        assert_eq!(linhas[0], "Data,Turno,Pressão (bar),Temperatura (°C),Operador,Observação,Conferido");
        assert!(linhas[1].starts_with("2026-03-01,Manhã,2.27,14,"), "{}", linhas[1]);
        assert!(leituras.text.contains("\"Sensor marcou \"\"erro 12\"\" e voltou sozinho\""));
        // o xlwt não grava o valor da fórmula: a célula fica vazia, nada é recalculado
        assert!(leituras.text.ends_with("\n,Média\n"), "{}", &leituras.text[leituras.text.len() - 40..]);

        let resumo = read(&path, 1).unwrap();
        let linhas: Vec<&str> = resumo.text.split('\n').collect();
        assert_eq!(linhas[0], "Resumo de março · Estação Norte");
        assert_eq!(linhas[2], ",Semana,Pressão média,Maior temperatura,Leituras,Variação");
        assert!(resumo.text.contains(",#DIV/0!"), "{}", resumo.text);

        let equipe = read(&path, 2).unwrap();
        assert!(equipe.text.starts_with("Nome,Função,Entrada\nAna Torres,Operadora,06:00:00\n"), "{}", equipe.text);
    }

    #[test]
    fn os_quatro_formatos_mostram_o_mesmo() {
        for i in 0..3 {
            let xlsx = read(&example("xlsx"), i).unwrap().text;
            assert_eq!(read(&example("ods"), i).unwrap().text, xlsx, "ods, aba {i}");
            let mut xls = read(&example("xls"), i).unwrap().text;
            if i == 0 {
                // a única diferença: o xls do exemplo não guarda o valor da média
                let media = xlsx.rsplit_once(",Média,").unwrap().1;
                xls = xls.replace(",Média\n", &format!(",Média,{media}"));
            }
            assert_eq!(xls, xlsx, "xls, aba {i}");
        }
    }

    #[test]
    fn arquivo_grande_demais_nem_abre() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enorme.xlsx");
        // arquivo esparso: ocupa quase nada no disco, mas o tamanho passa do teto
        std::fs::File::create(&path).unwrap().set_len(MAX_FILE + 1).unwrap();
        let erro = list(&path).unwrap_err().to_string();
        assert!(erro.contains("100 MB"), "{erro}");
        assert!(read(&path, 0).is_err());
    }

    fn zip_with(entries: &[(&str, &[u8])]) -> (tempfile::TempDir, PathBuf) {
        use std::io::Write;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("p.xlsx");
        let mut w = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        for (name, data) in entries {
            w.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            w.write_all(data).unwrap();
        }
        w.finish().unwrap();
        (dir, path)
    }

    fn suspicious(path: &std::path::Path) -> bool {
        matches!(scan(path).unwrap(), crate::reader::PdfScan::Suspicious { .. })
    }

    #[test]
    fn filtro_das_planilhas_so_tira_o_teto_do_total() {
        assert_eq!(ZIP_LIMITS, crate::docx::Limits { total: u64::MAX, ..crate::docx::LIMITS });
        assert_ne!(crate::docx::LIMITS.total, u64::MAX);
    }

    #[test]
    fn exemplos_passam_no_filtro() {
        for ext in ["xlsx", "xlsm", "ods", "xls"] {
            assert!(!suspicious(&example(ext)), "{ext}");
        }
    }

    #[test]
    fn zip_bomb_e_barrada() {
        // 40 MB de zeros numa aba só: a entrada passa de 32 MB e comprime mais de 200 vezes
        let zeros = vec![0u8; 40 * 1024 * 1024];
        let (_dir, path) = zip_with(&[("xl/workbook.xml", b"<workbook/>"), ("xl/worksheets/sheet1.xml", &zeros)]);
        assert!(std::fs::metadata(&path).unwrap().len() < 1024 * 1024);
        assert!(suspicious(&path));
    }

    #[test]
    fn total_grande_nao_barra_quando_cada_entrada_e_normal() {
        // o mesmo arquivo com limites pequenos: barra pelo total, mas não sem o teto do total
        let pedaco = vec![b'x'; 6_000];
        let entradas: Vec<(String, Vec<u8>)> = (0..3).map(|i| (format!("xl/worksheets/sheet{i}.xml"), pedaco.clone())).collect();
        let refs: Vec<(&str, &[u8])> = entradas.iter().map(|(n, d)| (n.as_str(), d.as_slice())).collect();
        let (_dir, path) = zip_with(&refs);
        let small = crate::docx::Limits { entries: 10, total: 10_000, entry: 1_000_000, ratio: 1_000 };
        assert!(matches!(crate::docx::scan_with(&path, small).unwrap(), crate::reader::PdfScan::Suspicious { .. }));
        let sem_total = crate::docx::Limits { total: u64::MAX, ..small };
        assert!(matches!(crate::docx::scan_with(&path, sem_total).unwrap(), crate::reader::PdfScan::Ok));
    }

    /// Pesado (gera ~300 MB descomprimidos): `cargo test -p fullpad-core -- --ignored planilha_grande`.
    #[test]
    #[ignore]
    fn planilha_grande_normal_passa_no_filtro() {
        // linhas de planilha de verdade, com números que mudam: comprime umas poucas vezes, não 200
        let mut linhas = String::new();
        let mut n: u64 = 12345;
        while linhas.len() < 30 * 1024 * 1024 {
            n = n.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            linhas.push_str(&format!("<row><c t=\"n\"><v>{}</v></c><c><v>{}.{}</v></c></row>", n >> 40, n % 997, n % 89));
        }
        let entradas: Vec<(String, &[u8])> = (0..10).map(|i| (format!("xl/worksheets/sheet{i}.xml"), linhas.as_bytes())).collect();
        let refs: Vec<(&str, &[u8])> = entradas.iter().map(|(n, d)| (n.as_str(), *d)).collect();
        let (_dir, path) = zip_with(&refs);
        assert!(linhas.len() as u64 * 10 > crate::docx::LIMITS.total, "precisa passar do teto antigo de total");
        assert!(matches!(crate::docx::scan_with(&path, crate::docx::LIMITS).unwrap(), crate::reader::PdfScan::Suspicious { .. }));
        assert!(!suspicious(&path));
    }
}
