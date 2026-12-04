//! Conferência de um DOCX antes de a UI o abrir.
//!
//! Quem desenha o documento é a biblioteca da UI, que descompacta o ZIP inteiro em memória e não
//! tem limite. Aqui cada entrada é desinflada **só contando bytes** (o tamanho declarado no ZIP
//! pode mentir), com teto: nada é extraído nem guardado.

use crate::error::{IoContext, Result};
use crate::reader::PdfScan;
use std::io::Read;
use std::path::Path;

#[derive(Debug, Clone, Copy)]
struct Limits {
    /// Mais entradas que isto não é um documento de verdade.
    entries: usize,
    /// Total descomprimido.
    total: u64,
    /// Uma entrada acima disto só passa se não tiver expandido demais.
    entry: u64,
    ratio: u64,
}

const LIMITS: Limits = Limits { entries: 5_000, total: 256 * 1024 * 1024, entry: 32 * 1024 * 1024, ratio: 200 };

/// Um arquivo que não é um ZIP legível passa: o leitor o recusa com a mensagem dele.
pub fn scan(path: &Path) -> Result<PdfScan> {
    scan_with(path, LIMITS)
}

fn scan_with(path: &Path, limits: Limits) -> Result<PdfScan> {
    let file = std::fs::File::open(path).at(path)?;
    let packed_file = file.metadata().at(path)?.len();
    let Ok(mut zip) = zip::ZipArchive::new(std::io::BufReader::new(file)) else {
        return Ok(PdfScan::Ok);
    };
    if zip.len() > limits.entries {
        return Ok(PdfScan::Suspicious { packed: packed_file, unpacked: packed_file, at_least: true });
    }
    let mut total = 0u64;
    let mut buf = vec![0u8; 64 * 1024];
    for i in 0..zip.len() {
        let Ok(mut entry) = zip.by_index(i) else { continue };
        let packed = entry.compressed_size().max(1);
        let mut unpacked = 0u64;
        loop {
            // uma entrada corrompida para aqui; o leitor reclama dela
            let Ok(n) = entry.read(&mut buf) else { break };
            if n == 0 {
                break;
            }
            unpacked += n as u64;
            total += n as u64;
            if total > limits.total {
                return Ok(PdfScan::Suspicious { packed: packed_file, unpacked: total, at_least: true });
            }
            if unpacked > limits.entry && unpacked / packed > limits.ratio {
                return Ok(PdfScan::Suspicious { packed, unpacked, at_least: true });
            }
        }
    }
    Ok(PdfScan::Ok)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    const SMALL: Limits = Limits { entries: 3, total: 100_000, entry: 10_000, ratio: 20 };

    fn zip_with(entries: &[(&str, Vec<u8>)]) -> (tempfile::TempDir, std::path::PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.docx");
        let mut w = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        for (name, data) in entries {
            w.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            w.write_all(data).unwrap();
        }
        w.finish().unwrap();
        (dir, path)
    }

    fn suspicious(entries: &[(&str, Vec<u8>)]) -> bool {
        let (_dir, path) = zip_with(entries);
        matches!(scan_with(&path, SMALL).unwrap(), PdfScan::Suspicious { .. })
    }

    #[test]
    fn documento_comum_passa() {
        assert!(!suspicious(&[("word/document.xml", b"<w:document/>".to_vec())]));
    }

    #[test]
    fn entrada_que_expande_demais() {
        assert!(suspicious(&[("word/document.xml", vec![0; 50_000])]));
    }

    #[test]
    fn soma_das_entradas_e_quantidade() {
        let noise: Vec<u8> = (0..60_000u32).map(|i| (i.wrapping_mul(2_654_435_761) >> 24) as u8).collect();
        assert!(suspicious(&[("a", noise.clone()), ("b", noise)]));
        let many: Vec<(&str, Vec<u8>)> = ["a", "b", "c", "d"].map(|n| (n, vec![1])).to_vec();
        assert!(suspicious(&many));
    }

    #[test]
    fn nao_zip_passa_e_ausente_e_erro() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.docx");
        std::fs::write(&path, "texto").unwrap();
        assert_eq!(scan(&path).unwrap(), PdfScan::Ok);
        assert!(scan(&dir.path().join("nao.docx")).is_err());
    }
}
