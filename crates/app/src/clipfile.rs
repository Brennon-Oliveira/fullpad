//! "Copiar arquivo" do menu da aba (issue #40): põe o arquivo na área de transferência como um
//! Ctrl+C no Explorer, para colar onde aceitar arquivo (Explorer, Teams, e-mail). Só a referência
//! (o caminho) vai à área de transferência; o conteúdo do arquivo não é lido. Fora do Windows o
//! formato é outro (`text/uri-list`): o item fica desabilitado na UI e esta função nem é chamada.

use std::path::Path;

#[cfg(windows)]
pub fn copy_file(path: &Path) -> Result<(), String> {
    use windows_sys::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL};
    use windows_sys::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData};
    use windows_sys::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};

    const CF_HDROP: u32 = 15; // formato "lista de arquivos" do Windows

    let payload = fullpad_core::clipboard::hdrop_payload(&[path]);
    // SAFETY: todo retorno de Win32 é conferido; a escrita só acontece depois de um GlobalLock
    // bem-sucedido, no tamanho exato alocado, e o bloco só é entregue à área de transferência
    // (que passa a ser a dona) depois de preenchido por inteiro.
    unsafe {
        // outro programa pode estar com a área de transferência aberta: algumas tentativas rápidas
        // (roda em thread de fundo: o comando é async)
        let mut opened = false;
        for _ in 0..5 {
            if OpenClipboard(std::ptr::null_mut()) != 0 {
                opened = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        if !opened {
            return Err("a área de transferência está ocupada por outro programa; tente de novo".into());
        }
        let h: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, payload.len());
        if h.is_null() {
            CloseClipboard();
            return Err("sem memória para copiar o arquivo".into());
        }
        let dst = GlobalLock(h);
        if dst.is_null() {
            GlobalFree(h);
            CloseClipboard();
            return Err("não foi possível preparar a cópia do arquivo".into());
        }
        std::ptr::copy_nonoverlapping(payload.as_ptr(), dst as *mut u8, payload.len());
        GlobalUnlock(h);
        EmptyClipboard();
        if SetClipboardData(CF_HDROP, h as HANDLE).is_null() {
            GlobalFree(h);
            CloseClipboard();
            return Err("o Windows recusou a cópia do arquivo".into());
        }
        CloseClipboard();
        Ok(())
    }
}

#[cfg(not(windows))]
pub fn copy_file(_path: &Path) -> Result<(), String> {
    Err("copiar o arquivo como arquivo só está disponível no Windows".into())
}
