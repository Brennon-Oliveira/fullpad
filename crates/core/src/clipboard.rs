//! "Copiar arquivo" para a área de transferência (issue #40): a codificação do `CF_HDROP` do Windows,
//! um cabeçalho `DROPFILES` seguido dos caminhos em UTF-16LE. Só monta bytes (nada de chamada ao
//! sistema), então é testável em qualquer plataforma; quem põe na área de transferência é o app.

use std::path::Path;

/// Tamanho do cabeçalho `DROPFILES` (pFiles: u32, pt: dois i32, fNC: u32, fWide: u32).
const HEADER: usize = 20;

/// Monta o conteúdo de um `CF_HDROP`: cabeçalho `DROPFILES` (`pFiles` apontando para logo depois dele,
/// `fWide` = 1) e a lista de caminhos em UTF-16LE, cada um terminado em `\0` e a lista fechada por
/// mais um `\0`. Só a referência ao arquivo vai na área de transferência; o conteúdo não é lido.
pub fn hdrop_payload(paths: &[&Path]) -> Vec<u8> {
    let mut out = Vec::with_capacity(HEADER + 64);
    out.extend_from_slice(&(HEADER as u32).to_le_bytes()); // pFiles: a lista começa depois do cabeçalho
    out.extend_from_slice(&[0u8; 8]); // pt (0, 0): sem ponto de soltura
    out.extend_from_slice(&0u32.to_le_bytes()); // fNC: não é "arrastar com botão direito"
    out.extend_from_slice(&1u32.to_le_bytes()); // fWide: caminhos em UTF-16
    for path in paths {
        for unit in path.as_os_str().to_string_lossy().encode_utf16() {
            out.extend_from_slice(&unit.to_le_bytes());
        }
        out.extend_from_slice(&0u16.to_le_bytes());
    }
    out.extend_from_slice(&0u16.to_le_bytes()); // fim da lista
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wide_units(bytes: &[u8]) -> Vec<u16> {
        bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect()
    }

    #[test]
    fn cabecalho_dropfiles() {
        let payload = hdrop_payload(&[Path::new("C:\\nota.md")]);
        assert_eq!(u32::from_le_bytes(payload[0..4].try_into().unwrap()), 20); // pFiles: lista logo após o cabeçalho
        assert_eq!(&payload[4..12], &[0u8; 8]); // pt
        assert_eq!(u32::from_le_bytes(payload[12..16].try_into().unwrap()), 0); // fNC
        assert_eq!(u32::from_le_bytes(payload[16..20].try_into().unwrap()), 1); // fWide
    }

    #[test]
    fn um_caminho_terminado_e_lista_fechada() {
        let payload = hdrop_payload(&[Path::new("C:\\nota.md")]);
        let units = wide_units(&payload[20..]);
        let mut esperado: Vec<u16> = "C:\\nota.md".encode_utf16().collect();
        esperado.extend_from_slice(&[0, 0]); // fim do caminho + fim da lista
        assert_eq!(units, esperado);
    }

    #[test]
    fn acento_e_emoji_sobrevivem() {
        let payload = hdrop_payload(&[Path::new("C:\\anotações\\lição 📝.md")]);
        let units = wide_units(&payload[20..]);
        let texto: Vec<u16> = "C:\\anotações\\lição 📝.md".encode_utf16().chain([0, 0]).collect();
        assert_eq!(units, texto);
    }

    #[test]
    fn varios_caminhos_separados_por_zero() {
        let payload = hdrop_payload(&[Path::new("C:\\a.txt"), Path::new("D:\\b.txt")]);
        let units = wide_units(&payload[20..]);
        let mut esperado: Vec<u16> = "C:\\a.txt".encode_utf16().chain([0]).collect();
        esperado.extend("D:\\b.txt".encode_utf16().chain([0, 0]));
        assert_eq!(units, esperado);
    }
}
