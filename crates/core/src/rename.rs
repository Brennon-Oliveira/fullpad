//! Renomear o arquivo de uma aba, na mesma pasta, **sem nunca sobrescrever** outro.

use crate::error::{Error, IoContext, Result};
use crate::model::{TabKind, TabState};
use crate::store::{sibling_layout, Store};
use std::path::Path;
use uuid::Uuid;

fn invalid(msg: impl Into<String>) -> Error {
    Error::Invalid(msg.into())
}

/// Confere se `name` é só um nome de arquivo que todos os sistemas aceitam (as regras do Windows
/// valem também no Linux: o arquivo costuma circular entre os dois).
pub fn check_name(name: &str) -> Result<()> {
    if name.is_empty() || name == "." || name == ".." {
        return Err(invalid("digite um nome"));
    }
    if name.chars().any(|c| c.is_control() || "/\\<>:\"|?*".contains(c)) {
        return Err(invalid("o nome não pode ter / \\ < > : \" | ? *"));
    }
    if name.ends_with('.') || name.ends_with(' ') {
        return Err(invalid("o nome não pode terminar em ponto ou espaço"));
    }
    if name.len() > 255 {
        return Err(invalid("o nome é longo demais"));
    }
    let stem = name.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    let numbered = |p: &str| stem.strip_prefix(p).is_some_and(|n| n.len() == 1 && matches!(n.as_bytes()[0], b'1'..=b'9'));
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered("COM") || numbered("LPT") {
        return Err(invalid("esse nome é reservado pelo Windows"));
    }
    Ok(())
}

/// Só a grafia (maiúsculas) muda: o sistema que não diferencia enxerga o "destino" como o próprio
/// arquivo. Atalho simbólico fica de fora: renomear sobre o alvo dele apagaria o conteúdo.
fn is_case_change(from: &Path, to: &Path) -> bool {
    let lower = |p: &Path| p.file_name().map(|n| n.to_string_lossy().to_lowercase());
    let plain = |p: &Path| p.symlink_metadata().is_ok_and(|m| !m.file_type().is_symlink());
    lower(from) == lower(to)
        && plain(from)
        && plain(to)
        && matches!((from.canonicalize(), to.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// Renomeia `from` para `to` sem passar por cima de nada.
fn move_no_clobber(from: &Path, to: &Path) -> Result<()> {
    let taken = || invalid("já existe um arquivo com esse nome");
    if to.symlink_metadata().is_ok() {
        if !is_case_change(from, to) {
            return Err(taken());
        }
        return std::fs::rename(from, to).at(from);
    }
    // o link rígido falha se o destino surgir nesse meio-tempo; `rename` sobrescreveria
    match std::fs::hard_link(from, to) {
        Ok(()) => std::fs::remove_file(from).or_else(|e| {
            let _ = std::fs::remove_file(to);
            Err(e).at(from)
        }),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Err(taken()),
        // sistema de arquivos sem link rígido (FAT, algumas pastas de rede)
        Err(_) => std::fs::rename(from, to).at(from),
    }
}

impl Store {
    /// Renomeia o arquivo da aba e atualiza a aba na sessão. O texto não é gravado: alterações
    /// pendentes continuam pendentes, agora ligadas ao nome novo. Quem chama segura a trava da sessão.
    pub fn rename_file(&self, id: Uuid, name: &str) -> Result<TabState> {
        check_name(name)?;
        let mut session = self.load_session()?;
        let tab = session.tabs.iter_mut().find(|t| t.id == id).ok_or_else(|| invalid("aba não encontrada"))?;
        if tab.large {
            return Err(invalid("arquivo grande não pode ser renomeado por aqui"));
        }
        if tab.release_notes {
            return Err(invalid("a aba não está ligada a um arquivo"));
        }
        let from = tab.path.clone().ok_or_else(|| invalid("a aba não está ligada a um arquivo"))?;
        if from.symlink_metadata().is_err() {
            return Err(invalid("o arquivo não foi encontrado no disco"));
        }
        let to = from.with_file_name(name);
        if from.file_name() == to.file_name() {
            return Ok(tab.clone());
        }
        let ext = |p: &Path| p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase());
        if tab.kind != TabKind::Text && ext(&from) != ext(&to) {
            return Err(invalid("neste tipo de arquivo a extensão não pode mudar"));
        }
        move_no_clobber(&from, &to)?;
        // o layout do diagrama acompanha o arquivo, se não for passar por cima de outro
        if let (Some(a), Some(b)) = (sibling_layout(&from), sibling_layout(&to)) {
            if a.exists() {
                let _ = move_no_clobber(&a, &b);
            }
        }
        tab.title = name.to_string();
        tab.path = Some(to.clone());
        let updated = tab.clone();
        if let Err(e) = self.save_session(&session) {
            let _ = move_no_clobber(&to, &from);
            return Err(e);
        }
        Ok(updated)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Session;
    use std::fs;

    fn setup(file: &str) -> (tempfile::TempDir, Store, Uuid) {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path().join("dados"));
        let path = dir.path().join(file);
        fs::write(&path, "conteúdo").unwrap();
        let (tab, _) = store.open_file(&path).unwrap();
        let id = tab.id;
        let session = Session { tabs: vec![tab], ..Default::default() };
        store.save_session(&session).unwrap();
        (dir, store, id)
    }

    #[test]
    fn renomeia_e_atualiza_a_sessao() {
        let (dir, store, id) = setup("a.md");
        let tab = store.rename_file(id, "b.txt").unwrap();
        assert_eq!(tab.title, "b.txt");
        assert_eq!(fs::read_to_string(dir.path().join("b.txt")).unwrap(), "conteúdo");
        assert!(!dir.path().join("a.md").exists());
        assert_eq!(store.load_session().unwrap().tabs[0].path, Some(dir.path().join("b.txt")));
    }

    #[test]
    fn nunca_sobrescreve() {
        let (dir, store, id) = setup("a.md");
        fs::write(dir.path().join("b.md"), "outro").unwrap();
        assert!(store.rename_file(id, "b.md").is_err());
        assert_eq!(fs::read_to_string(dir.path().join("b.md")).unwrap(), "outro");
        assert_eq!(fs::read_to_string(dir.path().join("a.md")).unwrap(), "conteúdo");
    }

    #[test]
    fn troca_so_a_caixa_sem_tocar_em_outro_arquivo() {
        let (dir, store, id) = setup("a.md");
        store.rename_file(id, "A.md").unwrap();
        assert_eq!(fs::read_to_string(dir.path().join("A.md")).unwrap(), "conteúdo");
    }

    #[cfg(unix)]
    #[test]
    fn atalho_nao_apaga_o_alvo() {
        let (dir, store, _) = setup("A.md");
        let link = dir.path().join("a.md");
        std::os::unix::fs::symlink(dir.path().join("A.md"), &link).unwrap();
        let mut session = store.load_session().unwrap();
        session.tabs[0].path = Some(link);
        let id = session.tabs[0].id;
        store.save_session(&session).unwrap();
        assert!(store.rename_file(id, "A.md").is_err());
        assert_eq!(fs::read_to_string(dir.path().join("A.md")).unwrap(), "conteúdo");
    }

    #[test]
    fn leva_o_layout_do_dbmlx() {
        let (dir, store, id) = setup("e.dbmlx");
        fs::write(dir.path().join("e.dbmlx.layout.json"), "{}").unwrap();
        store.rename_file(id, "f.dbmlx").unwrap();
        assert!(dir.path().join("f.dbmlx.layout.json").exists());
        assert!(!dir.path().join("e.dbmlx.layout.json").exists());
    }

    #[test]
    fn recusa_nomes_invalidos() {
        for name in ["", ".", "..", "a/b", "a\\b", "x:y", "fim.", "fim ", "con", "NUL.txt", "com1.md"] {
            assert!(check_name(name).is_err(), "{name:?}");
        }
        for name in ["a.md", ".env", "relatório final.txt", "com10.md", "console.log"] {
            assert!(check_name(name).is_ok(), "{name:?}");
        }
    }

    #[test]
    fn leitura_nao_troca_a_extensao() {
        let (_dir, store, id) = setup("a.pdf");
        let mut session = store.load_session().unwrap();
        session.tabs[0].kind = TabKind::Pdf;
        store.save_session(&session).unwrap();
        assert!(store.rename_file(id, "a.txt").is_err());
        assert!(store.rename_file(id, "b.PDF").is_ok());
    }
}
