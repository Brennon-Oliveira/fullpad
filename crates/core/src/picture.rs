//! Imagens abertas como aba (só visualização) e a conferência de um SVG antes de desenhá-lo.
//!
//! Uma imagem pequena no disco pode pedir gigabytes ao decodificar, então o tamanho em pixels é lido
//! **do cabeçalho** (sem decodificar) e há teto. O SVG nunca entra na página: a UI o mostra como
//! `<img src="data:…">`, onde o navegador não roda scripts nem busca nada de fora. O que sobra é
//! travar a janela (entidades e `<use>` que se multiplicam), e é isso que [`check_svg`] recusa.

use crate::error::{Error, IoContext, Result};
use imagesize::{Compression, ImageType};
use quick_xml::Reader;
use quick_xml::events::Event;
use std::collections::HashMap;
use std::path::Path;

/// Maior arquivo de imagem aberto como aba.
pub const MAX_PICTURE_BYTES: u64 = 40 * 1024 * 1024;
/// Maior imagem decodificada, em pixels (50 Mpx ≈ 200 MB de memória).
pub const MAX_PICTURE_PIXELS: u64 = 50_000_000;
/// Maior SVG desenhado.
pub const MAX_SVG_BYTES: usize = 5 * 1024 * 1024;
/// Teto de elementos depois de expandir os `<use>`.
const MAX_SVG_ELEMENTS: u64 = 200_000;

/// Os bytes da imagem da aba, depois de conferir formato (pelos bytes), tamanho e pixels.
pub fn read_picture(path: &Path) -> Result<Vec<u8>> {
    let meta = std::fs::metadata(path).at(path)?;
    if !meta.is_file() {
        return Err(Error::Invalid("não é um arquivo".into()));
    }
    if meta.len() > MAX_PICTURE_BYTES {
        return Err(Error::Invalid(format!("imagem grande demais (o limite é {} MB)", MAX_PICTURE_BYTES / 1024 / 1024)));
    }
    let bytes = std::fs::read(path).at(path)?;
    check_picture(&bytes)?;
    Ok(bytes)
}

fn check_picture(bytes: &[u8]) -> Result<()> {
    let unknown = || Error::Invalid("o conteúdo não é uma imagem PNG, JPEG, GIF, WebP, BMP, ICO ou AVIF".into());
    let kind = imagesize::image_type(bytes).map_err(|_| unknown())?;
    if !matches!(kind, ImageType::Png | ImageType::Jpeg | ImageType::Gif | ImageType::Webp | ImageType::Bmp | ImageType::Ico | ImageType::Heif(Compression::Av1)) {
        return Err(unknown());
    }
    let size = imagesize::blob_size(bytes).map_err(|_| unknown())?;
    let pixels = (size.width as u64).saturating_mul(size.height as u64);
    if pixels > MAX_PICTURE_PIXELS {
        return Err(Error::Invalid(format!("imagem grande demais para mostrar: {} × {} pixels", size.width, size.height)));
    }
    Ok(())
}

/// Recusa o SVG que poderia travar a janela: grande demais, com entidades declaradas ou com `<use>`
/// que se multiplicam. Não é um filtro de segurança do conteúdo (a barreira é o `<img>`).
pub fn check_svg(text: &str) -> Result<()> {
    if text.len() > MAX_SVG_BYTES {
        return Err(Error::Invalid(format!("SVG grande demais para desenhar (o limite é {} MB)", MAX_SVG_BYTES / 1024 / 1024)));
    }
    if text.as_bytes().windows(8).any(|w| w.eq_ignore_ascii_case(b"<!ENTITY")) {
        return Err(Error::Invalid("SVG com entidades declaradas (<!ENTITY>) não é desenhado".into()));
    }
    if expanded_elements(text) > MAX_SVG_ELEMENTS {
        return Err(Error::Invalid("SVG com repetições demais (<use>) não é desenhado".into()));
    }
    Ok(())
}

#[derive(Default)]
struct Node {
    children: Vec<usize>,
    /// O `id` que um `<use>` referencia.
    target: Option<String>,
}

/// Quantos elementos o desenho tem depois de cada `<use>` copiar o que referencia (saturando no teto).
/// XML quebrado conta o que deu para ler: o navegador também não desenha o resto.
fn expanded_elements(text: &str) -> u64 {
    let mut reader = Reader::from_str(text);
    reader.config_mut().check_end_names = false;
    let mut nodes = vec![Node::default()];
    let mut stack = vec![0usize];
    let mut ids: HashMap<String, usize> = HashMap::new();
    loop {
        let (element, open) = match reader.read_event() {
            Ok(Event::Start(e)) => (e, true),
            Ok(Event::Empty(e)) => (e, false),
            Ok(Event::End(_)) => {
                if stack.len() > 1 {
                    stack.pop();
                }
                continue;
            }
            Ok(Event::Eof) | Err(_) => break,
            Ok(_) => continue,
        };
        if nodes.len() as u64 > MAX_SVG_ELEMENTS {
            return u64::MAX;
        }
        let at = nodes.len();
        let mut node = Node::default();
        let is_use = element.local_name().as_ref() == b"use";
        for a in element.attributes().with_checks(false).flatten() {
            let value = String::from_utf8_lossy(&a.value);
            match a.key.local_name().as_ref() {
                b"id" => {
                    ids.entry(value.into_owned()).or_insert(at);
                }
                b"href" if is_use => node.target = value.trim().strip_prefix('#').map(str::to_string),
                _ => {}
            }
        }
        nodes.push(node);
        let parent = *stack.last().unwrap_or(&0);
        nodes[parent].children.push(at);
        if open {
            stack.push(at);
        }
    }
    count(&nodes, &ids)
}

/// Pós-ordem iterativa (sem estourar a pilha com um SVG muito aninhado). Um ciclo vale como estouro.
fn count(nodes: &[Node], ids: &HashMap<String, usize>) -> u64 {
    let edges = |i: usize| nodes[i].children.iter().copied().chain(nodes[i].target.as_ref().and_then(|t| ids.get(t)).copied());
    let mut total: Vec<Option<u64>> = vec![None; nodes.len()];
    let mut visiting = vec![false; nodes.len()];
    let mut work = vec![0usize];
    while let Some(&i) = work.last() {
        if total[i].is_some() {
            work.pop();
            continue;
        }
        if !visiting[i] {
            visiting[i] = true;
            for next in edges(i) {
                if total[next].is_none() {
                    if visiting[next] {
                        return u64::MAX;
                    }
                    work.push(next);
                }
            }
            continue;
        }
        let sum = edges(i).fold(1u64, |acc, n| acc.saturating_add(total[n].unwrap_or(0)));
        total[i] = Some(sum.min(MAX_SVG_ELEMENTS + 1));
        work.pop();
    }
    total[0].unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut v = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        v.extend(w.to_be_bytes());
        v.extend(h.to_be_bytes());
        v.extend([8, 6, 0, 0, 0, 0, 0, 0, 0]);
        v
    }

    #[test]
    fn imagem_normal_passa_e_a_gigante_ou_falsa_nao() {
        assert!(check_picture(&png(800, 600)).is_ok());
        assert!(check_picture(&png(30_000, 30_000)).unwrap_err().to_string().contains("30000"));
        assert!(check_picture(b"<svg xmlns='http://www.w3.org/2000/svg'/>").is_err());
        assert!(check_picture(b"nada").is_err());
    }

    #[test]
    fn svg_comum_passa() {
        assert!(check_svg(r##"<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><defs><circle id="c" r="2"/></defs><use href="#c"/><use xlink:href="#c"/></svg>"##).is_ok());
        assert!(check_svg("<svg><g><g>").is_ok());
        assert!(check_svg("").is_ok());
    }

    #[test]
    fn svg_que_se_multiplica_e_recusado() {
        let mut bomb = String::from(r#"<svg><g id="l0"><rect/></g>"#);
        for i in 1..20 {
            bomb.push_str(&format!("<g id=\"l{i}\">{}</g>", format!("<use href=\"#l{}\"/>", i - 1).repeat(4)));
        }
        bomb.push_str("</svg>");
        assert!(check_svg(&bomb).is_err());
        assert!(check_svg(r##"<svg><g id="a"><use href="#a"/></g></svg>"##).is_err(), "ciclo");
        assert!(check_svg(r#"<!DOCTYPE svg [<!entity a "aaaa">]><svg/>"#).is_err());
        assert!(check_svg(&" ".repeat(MAX_SVG_BYTES + 1)).is_err());
        // muito aninhado não estoura a pilha
        assert!(check_svg(&"<g>".repeat(100_000)).is_ok());
    }
}
