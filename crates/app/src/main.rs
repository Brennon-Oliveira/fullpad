#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod clipfile;
mod largefile;

use fullpad_core::dbmlx;
use fullpad_core::windows::place_postit;
use fullpad_core::changelog;
use fullpad_core::json::{self, Doc, Indent, JsonError};
use fullpad_core::reader::{FileStatus, PdfScan};
use fullpad_core::{ClosedTab, DiskStamp, DiskState, Encoding, Eol, Geometry, Session, Store, TabKind, TabState, MAIN_WINDOW};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use uuid::Uuid;

/// De quem é uma janela de preview (`preview-<aba>`): quem a abriu, a aba e se é markdown ou DBML.
#[derive(Clone, Serialize)]
struct PreviewInfo {
    owner: String,
    tab: String,
    lang: String,
}

#[derive(Clone, Serialize)]
struct DragOver {
    /// Janela a que o aviso se destina (a UI confere: ela é quem decide se mostra o espaço).
    target: String,
    cx: f64,
    cy: f64,
    title: String,
}

struct AppState {
    store: Store,
    /// Janela escondida já carregada, à espera de uma aba (tirar uma aba fica instantâneo).
    spare: Mutex<Option<String>>,
    /// Janela de abas cuja barra está sob o ponteiro durante um arrasto (para avisá-la ao sair).
    drag_over: Mutex<Option<String>>,
    /// A janela sob o ponteiro aceita a aba onde ele está (uma barra de abas ou a borda de um painel).
    /// No meio de um painel ela não aceita: a aba vira uma janela própria, como sempre.
    drag_accept: Mutex<bool>,
    /// Arrasto da única aba de uma janela: é a própria janela que anda. Guarda a distância do canto
    /// dela ao ponteiro (px físicos).
    self_drag: Mutex<Option<(i32, i32)>>,
    previews: Mutex<std::collections::HashMap<String, PreviewInfo>>,
    /// Serializa ler-alterar-gravar do `session.json`: várias janelas gravam ao mesmo tempo.
    session_lock: Mutex<()>,
    /// Serializa ler-alterar-gravar de `reader-positions.json` (várias janelas lembram posições).
    positions_lock: Mutex<()>,
    /// EPUBs abertos (só metadados e sumário), por aba: `epub_chapter` lê os capítulos sob demanda.
    epubs: Mutex<std::collections::HashMap<Uuid, fullpad_core::epub::Epub>>,
    /// Arquivos grandes abertos (modo de lotes), por aba: o texto fica no disco e só o lote pedido é lido.
    larges: Mutex<std::collections::HashMap<Uuid, std::sync::Arc<fullpad_core::large::Large>>>,
    /// Buscas em arquivo grande em andamento, por id da busca: `large_cancel` as interrompe.
    searches: Mutex<std::collections::HashMap<String, std::sync::Arc<std::sync::atomic::AtomicBool>>>,
    /// CSVs indexados, por aba: a tabela pede faixas de linhas sem reenviar o texto a cada rolagem.
    csvs: Mutex<std::collections::HashMap<Uuid, CsvEntry>>,
    /// Abas fechadas nesta execução: uma gravação atrasada de uma janela não pode ressuscitá-las.
    closed: Mutex<HashSet<Uuid>>,
    /// Arquivos pedidos na linha de comando (duplo clique, "Abrir com") que a janela principal
    /// ainda não abriu. Ela os retira com `take_open_paths`.
    open_paths: Mutex<Vec<PathBuf>>,
    /// Versão nova achada por `check_update` e, depois de `download_update`, o instalador baixado.
    update: Mutex<Option<tauri_plugin_updater::Update>>,
    update_bytes: Mutex<Option<Vec<u8>>>,
    /// O app acabou de ser atualizado: a janela principal abre a nota de versão uma vez.
    just_updated: Mutex<bool>,
    /// A versão que estava gravada antes desta execução (para a nota mostrar tudo desde ela).
    previous_version: Mutex<Option<String>>,
}

/// Notas da versão em execução, embutidas no app (a skill `gerar-versao` escreve este arquivo).
const RELEASE_NOTES: &str = include_str!("../release-notes.md");
/// Histórico de todas as versões, embutido no app (a skill `gerar-versao` acrescenta a nova no topo).
const CHANGELOG: &str = include_str!("../CHANGELOG.md");

/// Caminhos de arquivo dos argumentos (sem o executável e sem opções), absolutos: uma segunda
/// instância pode ter sido chamada de outra pasta.
fn paths_from_args(args: &[String], cwd: &std::path::Path) -> Vec<PathBuf> {
    args.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-') && !a.is_empty())
        .map(|a| {
            let p = PathBuf::from(file_uri_to_path(a).unwrap_or_else(|| a.clone()));
            if p.is_absolute() { p } else { cwd.join(p) }
        })
        .collect()
}

/// `file:///home/x/a%20b.md` → `/home/x/a b.md`. Alguns gerenciadores de arquivos do Linux passam
/// URIs em vez de caminhos. Outros esquemas (e URIs com host que não seja local) não valem.
fn file_uri_to_path(arg: &str) -> Option<String> {
    let rest = arg.strip_prefix("file://")?;
    let path = rest.strip_prefix("localhost").unwrap_or(rest);
    if !path.starts_with('/') {
        return None;
    }
    let bytes = path.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = |b: u8| (b as char).to_digit(16);
            if let (Some(h), Some(l)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                out.push((h * 16 + l) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).ok()
}

#[derive(Serialize)]
struct UpdateInfo {
    version: String,
    current: String,
    notes: Option<String>,
}

/// Procura uma versão nova nos Releases públicos (`plugins.updater` no `tauri.conf.json`).
#[tauri::command]
async fn check_update(app: AppHandle, state: State<'_, AppState>) -> Result<Option<UpdateInfo>, String> {
    use tauri_plugin_updater::UpdaterExt;
    if DEV_BUILD {
        return Ok(None); // o build de desenvolvimento nunca se atualiza (trocaria o app pelo instalador de produção)
    }
    let update = app.updater().map_err(err)?.check().await.map_err(err)?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        current: u.current_version.clone(),
        notes: u.body.clone(),
    });
    *state.update.lock().unwrap() = update;
    *state.update_bytes.lock().unwrap() = None;
    Ok(info)
}

/// Baixa e confere a assinatura do instalador. Não mexe em nada: a UI ainda vai gravar tudo.
#[tauri::command]
async fn download_update(state: State<'_, AppState>) -> Result<(), String> {
    let update = state.update.lock().unwrap().clone().ok_or("nenhuma atualização pendente")?;
    let bytes = update.download(|_, _| {}, || {}).await.map_err(err)?;
    *state.update_bytes.lock().unwrap() = Some(bytes);
    Ok(())
}

/// Roda o instalador baixado. No Windows o app encerra aqui e o instalador o reabre.
/// Só chamar depois de gravar todas as janelas.
#[tauri::command]
fn install_update(app: AppHandle, state: State<AppState>) -> Result<(), String> {
    let update = state.update.lock().unwrap().clone().ok_or("nenhuma atualização pendente")?;
    let bytes = state.update_bytes.lock().unwrap().take().ok_or("a atualização não foi baixada")?;
    update.install(bytes).map_err(err)?;
    // no Linux o pacote é trocado com o app ainda aberto: reabre já na versão nova
    #[cfg(not(windows))]
    app.restart();
    #[cfg(windows)]
    {
        let _ = app;
        Ok(())
    }
}

/// Abre a nota de versão (Ajuda > "Ver nota de versão"): uma nota nova com as notas embutidas.
#[tauri::command]
fn release_notes(app: AppHandle, state: State<AppState>) -> Result<OpenedFile, String> {
    let version = app.package_info().version.to_string();
    let (tab, text) = state.store.create_release_notes(&version, RELEASE_NOTES).map_err(err)?;
    Ok(OpenedFile { tab, text })
}

/// Na primeira abertura depois de uma atualização, a nota de versão (uma vez só). Quem pulou
/// versões vê tudo o que entrou desde a que tinha; com uma só versão nova, é a nota de sempre.
#[tauri::command]
fn startup_release_notes(app: AppHandle, state: State<AppState>) -> Result<Option<OpenedFile>, String> {
    if !std::mem::take(&mut *state.just_updated.lock().unwrap()) {
        return Ok(None);
    }
    let version = app.package_info().version.to_string();
    let previous = state.previous_version.lock().unwrap().clone();
    let entries = changelog::parse(CHANGELOG);
    let missed = previous.as_deref().map(|p| changelog::since(&entries, p, &version)).unwrap_or_default();
    if missed.len() < 2 {
        return release_notes(app, state).map(Some);
    }
    let (tab, text) = state
        .store
        .create_release_notes(&version, &changelog::render(&missed))
        .map_err(err)?;
    Ok(Some(OpenedFile { tab, text }))
}

/// Abre o histórico de versões (Ajuda > "Histórico de versões") numa nota só de leitura, com todas
/// as versões embutidas, da mais nova para a mais antiga.
#[tauri::command]
fn open_changelog(state: State<AppState>) -> Result<OpenedFile, String> {
    let entries = changelog::parse(CHANGELOG);
    let all = changelog::range(&entries, None, None);
    if all.is_empty() {
        return Err("o histórico de versões está vazio".into());
    }
    let (tab, text) = state.store.create_app_note("Histórico de versões", &changelog::render(&all)).map_err(err)?;
    Ok(OpenedFile { tab, text })
}

/// Entrega (e esvazia) os arquivos pedidos na linha de comando.
#[tauri::command]
fn take_open_paths(state: State<AppState>) -> Vec<PathBuf> {
    std::mem::take(&mut *state.open_paths.lock().unwrap())
}

#[derive(Serialize)]
struct Startup {
    /// Só as abas da janela que perguntou, com a ativa dela.
    session: Session,
    /// Texto da aba ativa (as demais carregam sob demanda).
    active_text: String,
    /// Grade de painéis desta janela (a UI a interpreta).
    layout: Option<serde_json::Value>,
    /// A janela está com "Manter no topo".
    on_top: bool,
    /// A janela é um post-it (captura rápida): sem abas nem barra de status, só a nota.
    postit: bool,
    /// Build de desenvolvimento (marca "DEV" na tela e no título).
    dev: bool,
}

#[derive(Serialize)]
struct WindowInfo {
    label: String,
    name: String,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn parse_id(id: &str) -> Result<Uuid, String> {
    Uuid::parse_str(id).map_err(err)
}

/// Janela de aplicação (as de preview, `preview-*`, não recebem abas).
fn is_tab_window(label: &str) -> bool {
    !label.starts_with("preview-") && !label.starts_with(POSTIT_PREFIX) && label != GHOST
}

/// Os post-its (captura rápida) têm rótulo `postit-N`: não aparecem em "mover para…" nem aceitam abas.
const POSTIT_PREFIX: &str = "postit-";

/// Janela minúscula e transparente que acompanha o ponteiro enquanto uma aba é arrastada.
const GHOST: &str = "ghost";

/// Tamanho inicial (px lógicos) do post-it.
const POSTIT_SIZE: (f64, f64) = (320.0, 240.0);

fn geometry_of(w: &WebviewWindow) -> Option<Geometry> {
    let p = w.outer_position().ok()?;
    let s = w.outer_size().ok()?;
    Some(Geometry { x: p.x, y: p.y, w: s.width, h: s.height })
}

/// Cria uma janela de abas escondida (a UI se mostra quando termina de carregar, sem flash branco).
fn build_window(app: &AppHandle, label: &str, geometry: Option<Geometry>, at: Option<(i32, i32)>) -> Result<(), String> {
    // "Manter no topo" e post-it vêm da sessão: valem também ao reabrir o app
    let (on_top, postit) = app
        .state::<AppState>()
        .store
        .load_session()
        .map(|s| (s.on_top_of(label), s.is_postit(label)))
        .unwrap_or((false, false));
    let mut builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into())).title("Fullpad").visible(false);
    builder = if postit {
        // post-it: sem moldura do sistema (a UI desenha a barra com o alfinete) e fora da barra de tarefas
        builder.inner_size(POSTIT_SIZE.0, POSTIT_SIZE.1).min_inner_size(180.0, 120.0).decorations(false).skip_taskbar(true)
    } else {
        builder.inner_size(900.0, 620.0)
    };
    let win = builder.always_on_top(on_top).build().map_err(err)?;
    if let Some(g) = geometry {
        let _ = win.set_size(PhysicalSize::new(g.w, g.h));
        let _ = win.set_position(PhysicalPosition::new(g.x, g.y));
    } else if let Some((x, y)) = at {
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
    Ok(())
}

/// Grava um arquivo exportado (SVG/PNG do diagrama) no caminho escolhido pelo usuário no diálogo
/// "Salvar". Escrita atômica, como todo arquivo do usuário.
#[tauri::command]
fn export_file(path: PathBuf, bytes: Vec<u8>) -> Result<(), String> {
    fullpad_core::atomic::write_atomic(&path, &bytes).map_err(err)
}

/// Guarda uma imagem do markdown exportado de um documento em `imagens/<nome>/`, ao lado do arquivo
/// escolhido no diálogo "Salvar", e devolve o destino do `![](…)`. Nunca sobrescreve (`images::save`).
#[tauri::command]
fn export_image(markdown: PathBuf, bytes: Vec<u8>) -> Result<String, String> {
    let dir = fullpad_core::images::dir_for_file(&markdown).ok_or("caminho sem nome de arquivo")?;
    let saved = fullpad_core::images::save(&dir, &bytes).map_err(err)?;
    Ok(fullpad_core::images::markdown_target(Some(&markdown), &saved.path))
}

/// Carrega a parte da sessão que é da janela `window`. A principal sempre tem ao menos uma aba.
#[tauri::command]
fn load_startup(state: State<AppState>, window: WebviewWindow) -> Result<Startup, String> {
    let _g = state.session_lock.lock().unwrap();
    let store = &state.store;
    let label = window.label().to_string();
    let mut session = store.load_session().map_err(err)?;
    if label == MAIN_WINDOW && session.window_tabs(MAIN_WINDOW).is_empty() {
        let tab = store.create_note().map_err(err)?;
        session.set_active(MAIN_WINDOW, Some(tab.id));
        session.tabs.push(tab);
        store.save_session(&session).map_err(err)?;
    }
    let view = session.view_for(&label);
    let active_text = match view.active {
        Some(id) => store.read_note(id).map_err(err)?,
        None => String::new(),
    };
    let layout = session.layout_of(&label);
    Ok(Startup { session: view, active_text, layout, on_top: session.on_top_of(&label), postit: session.is_postit(&label), dev: DEV_BUILD })
}

#[tauri::command]
fn read_note(state: State<AppState>, id: String) -> Result<String, String> {
    state.store.read_note(parse_id(&id)?).map_err(err)
}

#[tauri::command]
fn save_note(state: State<AppState>, id: String, text: String) -> Result<(), String> {
    state.store.write_note(parse_id(&id)?, &text).map_err(err)
}

/// Histórico do desfazer gravado para a aba (`None`: não há). O texto é da UI, que o confere antes de usar.
#[tauri::command]
fn undo_load(state: State<AppState>, id: String) -> Result<Option<String>, String> {
    Ok(state.store.read_undo(parse_id(&id)?))
}

#[tauri::command]
fn undo_save(state: State<AppState>, id: String, json: String) -> Result<(), String> {
    state.store.write_undo(parse_id(&id)?, &json).map_err(err)
}

#[tauri::command]
fn undo_discard(state: State<AppState>, id: String) -> Result<(), String> {
    state.store.discard_undo(parse_id(&id)?).map_err(err)
}

/// Opção "Lembrar o desfazer ao fechar" desligada: apaga todo histórico guardado.
#[tauri::command]
fn undo_clear(state: State<AppState>) -> Result<(), String> {
    state.store.clear_all_undo().map_err(err)
}

/// A janela envia suas abas (na ordem dela) e a ativa. Só atualiza: fechar e mover aba são comandos próprios.
#[tauri::command]
fn save_window(
    state: State<AppState>,
    window: WebviewWindow,
    tabs: Vec<TabState>,
    active: Option<String>,
    layout: Option<serde_json::Value>,
) -> Result<(), String> {
    let label = window.label().to_string();
    let active = active.as_deref().map(parse_id).transpose()?;
    let closed = state.closed.lock().unwrap().clone();
    let _g = state.session_lock.lock().unwrap();
    let mut session = state.store.load_session().map_err(err)?;
    session.apply_window(&label, tabs, active, &closed);
    session.set_layout(&label, layout);
    if !window.is_maximized().unwrap_or(false) {
        if let Some(g) = geometry_of(&window) {
            session.set_geometry(&label, g);
        }
    }
    state.store.save_session(&session).map_err(err)
}

#[tauri::command]
fn new_note(state: State<AppState>) -> Result<TabState, String> {
    state.store.create_note().map_err(err)
}

#[tauri::command]
fn close_note(state: State<AppState>, id: String) -> Result<(), String> {
    let id = parse_id(&id)?;
    state.closed.lock().unwrap().insert(id);
    state.epubs.lock().unwrap().remove(&id);
    state.csvs.lock().unwrap().remove(&id);
    largefile::forget(&state, id);
    let _g = state.session_lock.lock().unwrap();
    let mut session = state.store.load_session().map_err(err)?;
    match session.tabs.iter().find(|t| t.id == id) {
        Some(tab) => state.store.close_tab(tab).map_err(err)?,
        None => state.store.close_note(id).map_err(err)?,
    }
    session.remove_tab(id);
    session.prune_windows();
    state.store.save_session(&session).map_err(err)
}

/// Abas fechadas recentemente (as mais novas primeiro), para "Reabrir aba fechada".
#[tauri::command]
fn list_closed(state: State<AppState>, limit: Option<usize>) -> Vec<ClosedTab> {
    state.store.list_closed(limit.unwrap_or(15).min(500))
}

/// Reabre uma aba da lixeira na janela que pediu e a torna a ativa.
#[tauri::command]
fn restore_tab(state: State<AppState>, window: WebviewWindow, id: String) -> Result<OpenedFile, String> {
    let id = parse_id(&id)?;
    let _g = state.session_lock.lock().unwrap();
    let (mut tab, text) = state.store.restore_note(id).map_err(err)?;
    state.closed.lock().unwrap().remove(&id);
    let label = window.label().to_string();
    tab.window = label.clone();
    tab.detached = false;
    let mut session = state.store.load_session().map_err(err)?;
    session.tabs.retain(|t| t.id != id);
    session.tabs.push(tab.clone());
    session.set_active(&label, Some(id));
    state.store.save_session(&session).map_err(err)?;
    Ok(OpenedFile { tab, text })
}

// ---- janelas ----------------------------------------------------------------

fn window_name(session: &Session, label: &str) -> String {
    let base = if label == MAIN_WINDOW {
        "Janela principal".to_string()
    } else {
        let n = session.floating_labels().iter().position(|l| l == label).map_or(2, |i| i + 2);
        format!("Janela {n}")
    };
    match session.active_of(label).and_then(|id| session.tabs.iter().find(|t| t.id == id)) {
        Some(t) if !t.title.is_empty() => format!("{base} — {}", t.title),
        _ => base,
    }
}

/// Janelas de abas abertas (para o menu "mover para…").
#[tauri::command]
fn list_windows(app: AppHandle, state: State<AppState>) -> Result<Vec<WindowInfo>, String> {
    let session = {
        let _g = state.session_lock.lock().unwrap();
        state.store.load_session().map_err(err)?
    };
    let spare = state.spare.lock().unwrap().clone();
    let mut labels: Vec<String> = app
        .webview_windows()
        .into_keys()
        .filter(|l| is_tab_window(l) && spare.as_deref() != Some(l.as_str()))
        .collect();
    labels.sort_by_key(|l| (l != MAIN_WINDOW, l.clone()));
    Ok(labels.into_iter().map(|label| WindowInfo { name: window_name(&session, &label), label }).collect())
}

/// Leva a aba (com o estado mais recente que a janela de origem conhece) para outra janela.
/// `to`: o rótulo de uma janela aberta, ou `"new"` para uma janela nova, na posição `at` (pixels
/// físicos da tela) se houver. Devolve o rótulo de destino.
async fn place_tab(app: &AppHandle, state: &AppState, from: &str, tab: TabState, to: &str, at: Option<(i32, i32)>) -> Result<String, String> {
    // "nova janela": usa a reserva já carregada, se houver (aparece na hora)
    let spare = if to == "new" { state.spare.lock().unwrap().take() } else { None };
    let (label, fresh) = {
        let _g = state.session_lock.lock().unwrap();
        let mut session = state.store.load_session().map_err(err)?;
        let fresh = spare.is_none() && (to == "new" || app.get_webview_window(to).is_none());
        let label = match &spare {
            Some(s) => s.clone(),
            None if fresh => session.fresh_label(),
            None => to.to_string(),
        };
        if label == from {
            return Ok(label);
        }
        session.move_tab(tab.clone(), &label);
        session.prune_windows();
        state.store.save_session(&session).map_err(err)?;
        (label, fresh)
    };
    if fresh {
        // se a janela de origem tem posição, a nova nasce deslocada dela (ou onde o usuário soltou a aba)
        let origin = app.get_webview_window(from).and_then(|w| geometry_of(&w));
        let pos = at.or_else(|| origin.map(|g| (g.x + 48, g.y + 48)));
        build_window(app, &label, None, pos)?;
    } else {
        let mut moved = tab;
        moved.window = label.clone();
        app.emit_to(label.as_str(), "tab-incoming", moved).map_err(err)?;
        if let Some(w) = app.get_webview_window(&label) {
            if spare.is_some() {
                // a reserva ainda está escondida: posiciona; a própria janela se mostra ao receber a aba
                let origin = app.get_webview_window(from).and_then(|w| geometry_of(&w));
                if let Some(g) = origin {
                    let _ = w.set_size(PhysicalSize::new(g.w, g.h));
                }
                if let Some((x, y)) = at.or_else(|| origin.map(|g| (g.x + 48, g.y + 48))) {
                    let _ = w.set_position(PhysicalPosition::new(x, y));
                }
            } else {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }
    }
    Ok(label)
}

#[tauri::command]
async fn move_tab(app: AppHandle, state: State<'_, AppState>, window: WebviewWindow, tab: TabState, to: String) -> Result<String, String> {
    place_tab(&app, &state, window.label(), tab, &to, None).await
}

/// "Manter no topo": liga ou desliga o sempre-por-cima da janela que chamou e grava na sessão.
#[tauri::command]
fn set_on_top(state: State<AppState>, window: WebviewWindow, on_top: bool) -> Result<(), String> {
    window.set_always_on_top(on_top).map_err(err)?;
    let _g = state.session_lock.lock().unwrap();
    let mut session = state.store.load_session().map_err(err)?;
    session.set_on_top(window.label(), on_top);
    state.store.save_session(&session).map_err(err)
}

/// Área útil (sem a barra de tarefas), em pixels físicos, do monitor onde está o mouse; na falta
/// dele, o principal.
fn work_area_at_cursor(app: &AppHandle) -> (Geometry, f64) {
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    match monitor {
        Some(m) => {
            let a = m.work_area();
            (Geometry { x: a.position.x, y: a.position.y, w: a.size.width, h: a.size.height }, m.scale_factor())
        }
        None => (Geometry { x: 0, y: 0, w: 1920, h: 1040 }, 1.0),
    }
}

/// Abre um post-it: nota nova numa janela pequena, sempre no topo, que nasce ao lado dos post-its
/// já abertos (ou embaixo, se faltar tela), sem cobri-los. Usada pelo menu e pelo atalho global.
fn open_postit(app: &AppHandle, state: &AppState, tab: Option<TabState>) -> Result<String, String> {
    let fresh_note = tab.is_none();
    let tab = match tab {
        Some(t) => t,
        None => state.store.create_note().map_err(err)?,
    };
    // de onde a aba vem (e como ela chegou): para desfazer tudo se a janela não abrir
    let (label, origin) = {
        let _g = state.session_lock.lock().unwrap();
        let mut session = state.store.load_session().map_err(err)?;
        let origin = session.tabs.iter().find(|t| t.id == tab.id).map(|t| t.window.clone());
        let label = session.fresh_postit_label();
        session.move_tab(tab.clone(), &label);
        session.prune_windows(); // a janela de origem pode ter ficado sem abas
        session.set_postit(&label, true);
        session.set_on_top(&label, true);
        state.store.save_session(&session).map_err(err)?;
        (label, origin)
    };
    let (area, scale) = work_area_at_cursor(app);
    let (w, h) = ((POSTIT_SIZE.0 * scale) as u32, (POSTIT_SIZE.1 * scale) as u32);
    let others: Vec<Geometry> = app
        .webview_windows()
        .into_iter()
        .filter(|(l, win)| l.starts_with(POSTIT_PREFIX) && *l != label && win.is_visible().unwrap_or(false))
        .filter_map(|(_, win)| geometry_of(&win))
        .collect();
    let (x, y) = place_postit(&others, area, w, h);
    if let Err(e) = build_window(app, &label, Some(Geometry { x, y, w, h }), None) {
        // a janela não abriu: a aba volta para onde estava, senão ficaria numa janela que não existe
        let id = tab.id;
        let _g = state.session_lock.lock().unwrap();
        if let Ok(mut session) = state.store.load_session() {
            match origin {
                Some(from) => session.move_tab(tab, &from),
                None => session.remove_tab(id),
            }
            session.prune_windows();
            let _ = state.store.save_session(&session);
        }
        if fresh_note {
            let _ = state.store.close_note(id);
        }
        return Err(e);
    }
    // rede de segurança: se a UI do post-it não chegar a se mostrar (falha ao iniciar), ele aparece mesmo assim
    let app2 = app.clone();
    let label2 = label.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(6));
        if let Some(w) = app2.get_webview_window(&label2) {
            if !w.is_visible().unwrap_or(true) {
                let _ = w.show();
            }
        }
    });
    Ok(label)
}

// Os comandos que criam janela são `async`: no Windows, criar uma janela num comando síncrono trava
// o laço de eventos do app inteiro (Tauri: "known issues" de `WebviewWindowBuilder::build`).
#[tauri::command]
async fn new_postit(app: AppHandle, state: State<'_, AppState>) -> Result<String, String> {
    open_postit(&app, &state, None)
}

/// Manda uma aba aberta para um post-it novo (mesmo caminho de `move_tab`: o texto pendente já foi
/// gravado pela UI e o histórico de desfazer fica para trás). Abas de leitura (PDF/EPUB), a nota de
/// versão e as que já estão num post-it não vão: são grandes demais ou só leitura.
#[tauri::command]
async fn tab_to_postit(app: AppHandle, state: State<'_, AppState>, window: WebviewWindow, tab: TabState) -> Result<String, String> {
    if window.label().starts_with(POSTIT_PREFIX) {
        return Err("a aba já está numa nota adesiva".into());
    }
    if tab.kind != TabKind::Text || tab.release_notes {
        return Err("esta aba não pode virar nota adesiva (só abas de texto editáveis)".into());
    }
    open_postit(&app, &state, Some(tab))
}

/// Traz todos os post-its para a frente (mostra os minimizados) e reaplica o "sempre no topo" de
/// cada um conforme o estado gravado. Não rouba o foco.
#[tauri::command]
fn postits_to_front(app: AppHandle, state: State<AppState>) -> Result<usize, String> {
    let session = state.store.load_session().map_err(err)?;
    let mut n = 0;
    for (label, win) in app.webview_windows() {
        if !label.starts_with(POSTIT_PREFIX) || !session.is_postit(&label) {
            continue;
        }
        let _ = win.unminimize();
        let _ = win.show();
        let keep = session.on_top_of(&label);
        // ligar o sempre-no-topo leva a janela à frente; se ela não estava fixada, solta de novo
        let _ = win.set_always_on_top(true);
        if !keep {
            let _ = win.set_always_on_top(false);
        }
        n += 1;
    }
    Ok(n)
}

/// Nota nova numa janela nova.
#[tauri::command]
async fn new_window(app: AppHandle, state: State<'_, AppState>, window: WebviewWindow) -> Result<String, String> {
    let tab = state.store.create_note().map_err(err)?;
    place_tab(&app, &state, window.label(), tab, "new", None).await
}

// ---- arrastar uma aba para fora da barra (a janela dela segue o mouse) -------------

/// Faixa do topo de uma janela onde fica a barra de abas (em px lógicos, a partir da borda externa).
/// Janela de abas (que não seja `skip`) sob o ponto (pixels físicos da tela). Havendo janelas
/// sobrepostas, vale a que tem o foco e, depois, as flutuantes (costumam estar sobre a principal).
fn window_at(app: &AppHandle, x: i32, y: i32, skip: &str) -> Option<WebviewWindow> {
    let mut hits: Vec<WebviewWindow> = app
        .webview_windows()
        .into_iter()
        .filter_map(|(label, w)| {
            if label == skip || !is_tab_window(&label) || !w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(false) {
                return None;
            }
            let (p, s) = (w.outer_position().ok()?, w.outer_size().ok()?);
            (x >= p.x && x < p.x + s.width as i32 && y >= p.y && y < p.y + s.height as i32).then_some(w)
        })
        .collect();
    hits.sort_by_key(|w| (!w.is_focused().unwrap_or(false), w.label() == MAIN_WINDOW));
    hits.into_iter().next()
}

/// Cria, em segundo plano, a janela reserva (se ainda não houver) e a "sombra" do arrasto: quando uma
/// aba é solta fora da barra, a janela já está carregada e aparece na hora.
#[tauri::command]
async fn prewarm(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if app.get_webview_window(GHOST).is_none() {
        let ghost = WebviewWindowBuilder::new(&app, GHOST, WebviewUrl::App("index.html".into()))
            .title("Fullpad")
            .inner_size(220.0, 40.0)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .visible(false)
            .build()
            .map_err(err)?;
        // o mouse atravessa a sombra. No Linux a janela GTK só existe depois de mostrada (antes disso
        // o tao entra em pânico), então lá isso é feito em `drag_start`, logo após o `show`.
        #[cfg(not(target_os = "linux"))]
        let _ = ghost.set_ignore_cursor_events(true);
        #[cfg(target_os = "linux")]
        let _ = ghost;
    }
    let label = {
        let mut spare = state.spare.lock().unwrap();
        if spare.is_some() {
            return Ok(());
        }
        let label = format!("spare-{}", &Uuid::new_v4().simple().to_string()[..8]);
        *spare = Some(label.clone());
        label
    };
    build_window(&app, &label, None, None)
}

/// Distância do canto externo da janela ao ponto da aba onde o usuário a segurou (px físicos).
fn grab_offset(window: &WebviewWindow, gx: f64, gy: f64) -> (i32, i32) {
    let scale = window.scale_factor().unwrap_or(1.0);
    match (window.outer_position(), window.inner_position()) {
        (Ok(o), Ok(i)) => (i.x - o.x + (gx * scale) as i32, i.y - o.y + (gy * scale) as i32),
        _ => ((gx * scale) as i32, (40.0 * scale + gy * scale) as i32),
    }
}

/// Começou a arrastar uma aba para fora da barra. Normalmente mostra a sombra (a abinha com o nome)
/// no ponteiro; se a aba é a única da janela (`self_drag`), a própria janela é que anda com o mouse.
#[tauri::command]
fn drag_start(app: AppHandle, state: State<AppState>, window: WebviewWindow, title: String, x: i32, y: i32, gx: f64, gy: f64, self_drag: bool) {
    if self_drag {
        *state.self_drag.lock().unwrap() = Some(grab_offset(&window, gx, gy));
        return;
    }
    if let Some(g) = app.get_webview_window(GHOST) {
        let _ = app.emit_to(GHOST, "ghost-title", title);
        let _ = g.set_position(PhysicalPosition::new(x + 14, y + 14));
        let _ = g.show();
        #[cfg(target_os = "linux")]
        let _ = g.set_ignore_cursor_events(true);
    }
}

/// O ponteiro andou: a sombra o acompanha e, se ele está sobre a barra de abas de outra janela, essa
/// barra mostra onde a aba entraria.
#[tauri::command]
fn drag_move(app: AppHandle, state: State<AppState>, window: WebviewWindow, title: String, x: i32, y: i32) {
    let target = window_at(&app, x, y, window.label());
    match *state.self_drag.lock().unwrap() {
        // a janela anda com o mouse; sobre a barra de outra janela ela fica logo abaixo do ponteiro,
        // para não cobrir o espaço que a barra mostra
        Some((ox, oy)) => {
            let below = (24.0 * window.scale_factor().unwrap_or(1.0)) as i32;
            let _ = window.set_position(PhysicalPosition::new(x - ox, if target.is_some() { y + below } else { y - oy }));
        }
        None => {
            if let Some(g) = app.get_webview_window(GHOST) {
                let _ = g.set_position(PhysicalPosition::new(x + 14, y + 14));
            }
        }
    }
    let new_over = target.as_ref().map(|w| w.label().to_string());
    let mut over = state.drag_over.lock().unwrap();
    if *over != new_over {
        *state.drag_accept.lock().unwrap() = false;
        if let Some(old) = over.as_ref() {
            let _ = app.emit_to(old.as_str(), "drag-leave", old.clone());
        }
        *over = new_over;
    }
    if target.is_none() {
        *state.drag_accept.lock().unwrap() = false;
    }
    if let Some(t) = target {
        let scale = t.scale_factor().unwrap_or(1.0);
        if let Ok(i) = t.inner_position() {
            let _ = app.emit_to(t.label(), "drag-over", DragOver { target: t.label().to_string(), cx: (x - i.x) as f64 / scale, cy: (y - i.y) as f64 / scale, title });
        }
    }
}

fn end_drag(app: &AppHandle, state: &AppState) {
    *state.drag_accept.lock().unwrap() = false;
    *state.self_drag.lock().unwrap() = None;
    if let Some(g) = app.get_webview_window(GHOST) {
        let _ = g.hide();
    }
    if let Some(old) = state.drag_over.lock().unwrap().take() {
        let _ = app.emit_to(old.as_str(), "drag-leave", old.clone());
    }
}

/// Cancelou (ou soltou de volta na própria janela): só some com a sombra.
#[tauri::command]
fn drag_cancel(app: AppHandle, state: State<AppState>) {
    end_drag(&app, &state);
}

/// Soltou a aba em (x, y) da tela. Sobre a barra de outra janela, ela entra lá (no lugar que a barra
/// mostrou); em qualquer outro lugar, vira uma janela nova que aparece ali mesmo. `gx`/`gy` é onde,
/// dentro da aba, ela foi segurada (px lógicos): a janela nova nasce com a aba sob o ponteiro.
#[tauri::command]
async fn drop_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    window: WebviewWindow,
    tab: TabState,
    x: i32,
    y: i32,
    gx: f64,
    gy: f64,
) -> Result<String, String> {
    let was_self_drag = state.self_drag.lock().unwrap().is_some();
    let accepted = *state.drag_accept.lock().unwrap();
    end_drag(&app, &state);
    let from = window.label().to_string();
    if accepted {
        if let Some(t) = window_at(&app, x, y, &from) {
            return place_tab(&app, &state, &from, tab, t.label(), None).await;
        }
    }
    if was_self_drag {
        // soltou a janela solta por aí: ela já está onde o usuário a deixou
        let _ = window.set_position(PhysicalPosition::new(x - grab_offset(&window, gx, gy).0, y - grab_offset(&window, gx, gy).1));
        return Ok(from);
    }
    let (ox, oy) = grab_offset(&window, gx, gy);
    place_tab(&app, &state, &from, tab, "new", Some((x - ox, y - oy))).await
}

/// A janela sob o ponteiro avisa se aceita a aba no ponto onde ele está.
#[tauri::command]
fn drag_accept(state: State<AppState>, accept: bool) {
    *state.drag_accept.lock().unwrap() = accept;
}

/// A janela terminou de carregar: mostra.
#[tauri::command]
fn window_ready(window: WebviewWindow) {
    let _ = window.show();
    if window.label().starts_with(POSTIT_PREFIX) {
        let _ = window.set_focus(); // a nota nasce pronta para digitar
    }
}

// ---- visão renderizada em janela própria --------------------------------------

/// Abre (ou traz à frente) a janela com a visão renderizada da aba. Quem a abriu é o "dono": o texto
/// vem dele, por eventos.
#[tauri::command]
async fn open_preview(app: AppHandle, state: State<'_, AppState>, window: WebviewWindow, tab: String, lang: String) -> Result<(), String> {
    parse_id(&tab)?;
    let label = format!("preview-{tab}");
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.set_focus();
        return Ok(());
    }
    state.previews.lock().unwrap().insert(label.clone(), PreviewInfo { owner: window.label().to_string(), tab, lang });
    let win = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title("Preview")
        .inner_size(760.0, 600.0)
        .visible(false)
        .build()
        .map_err(err)?;
    if let Some(g) = geometry_of(&window) {
        let _ = win.set_position(PhysicalPosition::new(g.x + 60, g.y + 60));
    }
    Ok(())
}

#[tauri::command]
fn preview_info(state: State<AppState>, window: WebviewWindow) -> Result<PreviewInfo, String> {
    state.previews.lock().unwrap().get(window.label()).cloned().ok_or_else(|| "janela de preview desconhecida".to_string())
}

/// Fecha a janela de preview da aba, se houver (sem avisar o dono: foi ele quem pediu).
#[tauri::command]
fn close_preview(app: AppHandle, state: State<AppState>, tab: String) {
    let label = format!("preview-{tab}");
    state.previews.lock().unwrap().remove(&label);
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.destroy();
    }
}

#[tauri::command]
fn exit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argumentos_viram_caminhos_absolutos() {
        let args: Vec<String> = ["fullpad.exe", "--flag", "nota.md", "C:\\x\\y.txt"].iter().map(|s| s.to_string()).collect();
        let uri = vec!["fullpad".to_string(), "file:///home/a/meu%20arquivo%C3%A9.md".to_string(), "file://host/x".to_string()];
        let got = paths_from_args(&uri, std::path::Path::new("/pasta"));
        assert_eq!(got, vec![PathBuf::from("/home/a/meu arquivoé.md"), PathBuf::from("/pasta/file://host/x")]);
        let got = paths_from_args(&args, std::path::Path::new("/pasta"));
        assert_eq!(got.len(), 2);
        assert_eq!(got[0], std::path::Path::new("/pasta").join("nota.md"));
    }
}

#[derive(Serialize)]
struct OpenedFile {
    tab: TabState,
    text: String,
}

/// Abre um arquivo real e devolve a nova aba + texto normalizado.
#[tauri::command]
fn open_file(state: State<AppState>, path: PathBuf) -> Result<OpenedFile, String> {
    let (tab, text) = state.store.open_file(&path).map_err(err)?;
    Ok(OpenedFile { tab, text })
}

// ---- leitor de PDF/EPUB (abas só de leitura) -----------------------------------------

/// Abre um PDF/EPUB como aba de leitura. Não lê o arquivo: a UI mostra o botão "Carregar" e só
/// então pede os bytes. A aba já entra na sessão para o Rust conhecer o caminho dela (é por ela,
/// e não por um caminho vindo da UI, que `reader_read` acha o arquivo).
#[tauri::command]
fn open_reader(state: State<AppState>, window: WebviewWindow, path: PathBuf) -> Result<TabState, String> {
    let mut tab = state.store.open_reader(&path).map_err(err)?;
    tab.window = window.label().to_string();
    let _g = state.session_lock.lock().unwrap();
    let mut session = state.store.load_session().map_err(err)?;
    session.tabs.push(tab.clone());
    state.store.save_session(&session).map_err(err)?;
    Ok(tab)
}

/// Situação do arquivo da aba (existe? tamanho e data), só com metadados.
#[tauri::command]
async fn reader_info(state: State<'_, AppState>, id: String) -> Result<FileStatus, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (_, path) = store.reader_file(id).map_err(err)?;
        fullpad_core::reader::status(&path).map_err(err)
    })
    .await
    .map_err(err)?
}

/// Verifica o PDF antes de entregá-lo ao pdf.js: bomba de compressão (um trecho minúsculo que
/// expande para gigabytes). Roda no Rust, fora da UI, e só lê o arquivo, sem guardá-lo. O EPUB não
/// precisa: o leitor dele (`Epub`) já limita cada leitura e recusa o que passa do teto.
#[tauri::command]
async fn reader_check(state: State<'_, AppState>, id: String) -> Result<PdfScan, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (kind, path) = store.reader_file(id).map_err(err)?;
        match kind {
            TabKind::Pdf => fullpad_core::reader::scan_pdf(&path).map_err(err),
            TabKind::Docx => fullpad_core::docx::scan(&path).map_err(err),
            // xlsx, xlsm e ods são ZIP: a conferência do DOCX sem o teto total (`sheet::ZIP_LIMITS`).
            // O xls não é ZIP e passa direto; o limite de tamanho dele fica em `sheet::list`/`sheet::read`.
            TabKind::Sheet => fullpad_core::sheet::scan(&path).map_err(err),
            _ => Ok(PdfScan::Ok),
        }
    })
    .await
    .map_err(err)?
}

/// Abre o EPUB da aba: metadados, ordem de leitura e sumário (não lê os capítulos). O livro
/// aberto fica em memória (só isso, nunca o conteúdo) para os capítulos pedidos em seguida.
#[tauri::command]
async fn epub_open(state: State<'_, AppState>, id: String) -> Result<fullpad_core::epub::EpubInfo, String> {
    let uuid = parse_id(&id)?;
    let store = state.store.clone();
    let book = tauri::async_runtime::spawn_blocking(move || {
        let (kind, path) = store.reader_file(uuid).map_err(err)?;
        if kind != TabKind::Epub {
            return Err("a aba não é um EPUB".to_string());
        }
        fullpad_core::epub::Epub::open(&path).map_err(err)
    })
    .await
    .map_err(err)??;
    let info = book.info().clone();
    state.epubs.lock().unwrap().insert(uuid, book);
    Ok(info)
}

/// As abas de dados da planilha da aba (nome e se está oculta), na ordem do arquivo.
#[tauri::command]
async fn sheet_open(state: State<'_, AppState>, id: String) -> Result<Vec<fullpad_core::sheet::SheetInfo>, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (kind, path) = store.reader_file(id).map_err(err)?;
        if kind != TabKind::Sheet {
            return Err("a aba não é uma planilha".to_string());
        }
        fullpad_core::sheet::list(&path).map_err(err)
    })
    .await
    .map_err(err)?
}

/// Uma aba da planilha como CSV, para a tabela mostrar sem edição. Relê o arquivo a cada pedido
/// (nada da planilha fica em memória no Rust além do que a tabela indexa).
#[tauri::command]
async fn sheet_read(state: State<'_, AppState>, id: String, index: usize) -> Result<fullpad_core::sheet::SheetText, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (kind, path) = store.reader_file(id).map_err(err)?;
        if kind != TabKind::Sheet {
            return Err("a aba não é uma planilha".to_string());
        }
        fullpad_core::sheet::read(&path, index).map_err(err)
    })
    .await
    .map_err(err)?
}

/// "Exportar aba como CSV": o Rust relê a aba e grava `path` direto (UTF-8 com BOM, escrita
/// atômica), sem o texto passar pela janela. Devolve o resumo sem o texto.
#[tauri::command]
async fn sheet_export(state: State<'_, AppState>, id: String, index: usize, path: PathBuf) -> Result<fullpad_core::sheet::SheetText, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (kind, src) = store.reader_file(id).map_err(err)?;
        if kind != TabKind::Sheet {
            return Err("a aba não é uma planilha".to_string());
        }
        fullpad_core::sheet::export(&src, index, &path).map_err(err)
    })
    .await
    .map_err(err)?
}

/// O texto puro de um capítulo do EPUB aberto (para a busca no livro).
#[tauri::command]
async fn epub_text(state: State<'_, AppState>, id: String, index: usize) -> Result<String, String> {
    let uuid = parse_id(&id)?;
    let book = state.epubs.lock().unwrap().get(&uuid).cloned().ok_or("o EPUB não está aberto")?;
    tauri::async_runtime::spawn_blocking(move || book.chapter_text(index).map_err(err)).await.map_err(err)?
}

/// Um capítulo do EPUB já aberto, com o HTML limpo (sem scripts, só imagens do próprio livro) e o CSS filtrado.
#[tauri::command]
async fn epub_chapter(state: State<'_, AppState>, id: String, index: usize) -> Result<fullpad_core::epub::Chapter, String> {
    let uuid = parse_id(&id)?;
    let book = state.epubs.lock().unwrap().get(&uuid).cloned().ok_or("o EPUB não está aberto")?;
    tauri::async_runtime::spawn_blocking(move || book.chapter(index).map_err(err)).await.map_err(err)?
}

#[derive(Serialize)]
struct ReaderMemo {
    /// Identidade do conteúdo do arquivo (não do caminho): a chave da posição lembrada.
    key: String,
    /// Posição de leitura lembrada para esse arquivo, se houver.
    pos: Option<serde_json::Value>,
}

/// Identidade do arquivo da aba e a última posição de leitura lembrada para ele. Lê só o começo e
/// o fim do arquivo (128 KB), e só quando o usuário manda carregar.
#[tauri::command]
async fn reader_memo(state: State<'_, AppState>, id: String) -> Result<ReaderMemo, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (_, path) = store.reader_file(id).map_err(err)?;
        let key = fullpad_core::reader::fingerprint(&path).map_err(err)?;
        let pos = store.reader_position(&key);
        Ok(ReaderMemo { key, pos })
    })
    .await
    .map_err(err)?
}

/// Lembra a posição de leitura do arquivo (pela identidade devolvida por `reader_memo`).
#[tauri::command]
fn reader_remember(state: State<AppState>, key: String, pos: serde_json::Value) -> Result<(), String> {
    let _g = state.positions_lock.lock().unwrap();
    state.store.remember_reader_position(&key, pos).map_err(err)
}

/// Uma faixa de bytes do arquivo da aba, em binário cru (sem JSON). O Rust limita o tamanho.
#[tauri::command]
async fn reader_read(state: State<'_, AppState>, id: String, offset: u64, len: u64) -> Result<tauri::ipc::Response, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let (_, path) = store.reader_file(id).map_err(err)?;
        fullpad_core::reader::read_range(&path, offset, len).map_err(err)
    })
    .await
    .map_err(err)??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// A imagem de uma aba de imagem, inteira, depois de conferir formato, tamanho e pixels.
#[tauri::command]
async fn image_view(state: State<'_, AppState>, id: String) -> Result<tauri::ipc::Response, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let (kind, path) = store.reader_file(id).map_err(err)?;
        if kind != TabKind::Image {
            return Err("a aba não é uma imagem".to_string());
        }
        fullpad_core::picture::read_picture(&path).map_err(err)
    })
    .await
    .map_err(err)??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Confere se o SVG pode ser desenhado sem travar a janela (a UI o mostra só como `<img>`).
#[tauri::command]
async fn svg_check(text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || fullpad_core::picture::check_svg(&text).map_err(err)).await.map_err(err)?
}

/// A visão segura de um HTML: o texto vem do editor e `base` é a pasta do arquivo da aba (como no
/// `json_preview_image`). Só se lê o que estiver **dentro** dela (`htmlview`).
#[tauri::command]
async fn html_preview(text: String, base: Option<PathBuf>) -> Result<fullpad_core::htmlview::HtmlView, String> {
    tauri::async_runtime::spawn_blocking(move || fullpad_core::htmlview::render(&text, base.as_deref()).map_err(err)).await.map_err(err)?
}

/// O arquivo sumiu ou foi movido: o usuário escolheu outro caminho para a mesma aba. Tem de ser
/// do mesmo tipo (um PDF continua PDF); a posição de leitura é mantida.
#[tauri::command]
fn reader_relocate(state: State<AppState>, id: String, path: PathBuf) -> Result<TabState, String> {
    let id = parse_id(&id)?;
    let _g = state.session_lock.lock().unwrap();
    let mut session = state.store.load_session().map_err(err)?;
    let tab = session.tabs.iter_mut().find(|t| t.id == id).ok_or("aba não encontrada")?;
    if !matches!(tab.kind, TabKind::Pdf | TabKind::Epub | TabKind::Docx | TabKind::Image | TabKind::Sheet) || fullpad_core::docx::reader_kind(&path).map_err(err)? != Some(tab.kind) {
        return Err("escolha um arquivo do mesmo tipo".into());
    }
    if fullpad_core::reader::status(&path).map_err(err)? == FileStatus::Missing {
        return Err(format!("arquivo não encontrado: {}", path.display()));
    }
    tab.title = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    tab.path = Some(path);
    let updated = tab.clone();
    state.store.save_session(&session).map_err(err)?;
    Ok(updated)
}

/// "Renomear…" do menu da aba: renomeia o arquivo na mesma pasta, sem sobrescrever outro. A UI manda
/// só o nome; o caminho é o que a sessão tem para a aba.
#[tauri::command]
fn rename_file(state: State<AppState>, id: String, name: String) -> Result<TabState, String> {
    let id = parse_id(&id)?;
    let _g = state.session_lock.lock().unwrap();
    let tab = state.store.rename_file(id, &name).map_err(err)?;
    if let (Some(book), Some(path)) = (state.epubs.lock().unwrap().get_mut(&id), &tab.path) {
        book.set_path(path.clone());
    }
    Ok(tab)
}

/// Grava o arquivo da aba. Sem `force`, recusa (erro que começa por `conflito:`) se o arquivo mudou
/// no disco depois de aberto; a UI pergunta e, se a pessoa mandar, repete com `force`. Devolve o
/// carimbo do arquivo gravado, que também fica na sessão.
#[tauri::command]
fn save_file(
    state: State<AppState>,
    id: String,
    path: PathBuf,
    text: String,
    encoding: Encoding,
    eol: Eol,
    force: bool,
) -> Result<DiskStamp, String> {
    let id = parse_id(&id)?;
    let _g = state.session_lock.lock().unwrap();
    let stamp = state.store.save_file(id, &path, &text, encoding, eol, force).map_err(err)?;
    remember_stamp(&state, id, stamp)?;
    Ok(stamp)
}

/// Guarda na sessão o carimbo do arquivo da aba (quem chama já tem o `session_lock`).
fn remember_stamp(state: &AppState, id: Uuid, stamp: DiskStamp) -> Result<(), String> {
    let mut session = state.store.load_session().map_err(err)?;
    if let Some(tab) = session.tabs.iter_mut().find(|t| t.id == id) {
        tab.disk = Some(stamp);
        state.store.save_session(&session).map_err(err)?;
    }
    Ok(())
}

/// O arquivo da aba mudou fora do Fullpad? Chamado ao focar a janela e de tempos em tempos na aba
/// ativa; só confere data e tamanho (e o conteúdo, se eles mudaram). Não altera o arquivo nem o texto.
#[tauri::command]
fn file_check(state: State<AppState>, id: String) -> Result<DiskState, String> {
    let id = parse_id(&id)?;
    let _g = state.session_lock.lock().unwrap();
    let mut session = state.store.load_session().map_err(err)?;
    let Some(tab) = session.tabs.iter_mut().find(|t| t.id == id) else { return Ok(DiskState::Unchanged) };
    let (disk, stamp) = state.store.disk_state(tab).map_err(err)?;
    if let Some(stamp) = stamp.filter(|s| tab.disk != Some(*s)) {
        tab.disk = Some(stamp);
        state.store.save_session(&session).map_err(err)?;
    }
    Ok(disk)
}

/// O arquivo de uma aba relido do disco ("Recarregar do disco").
#[derive(Serialize)]
struct Reloaded {
    text: String,
    encoding: Encoding,
    eol: Eol,
    stamp: DiskStamp,
}

/// Relê o arquivo da aba. Troca o texto da nota, a codificação, as quebras de linha e o carimbo; a UI
/// põe o texto no editor (numa transação, então Ctrl+Z traz o de antes).
#[tauri::command]
fn file_reload(state: State<AppState>, id: String) -> Result<Reloaded, String> {
    let id = parse_id(&id)?;
    let _g = state.session_lock.lock().unwrap();
    let mut session = state.store.load_session().map_err(err)?;
    let tab = session.tabs.iter_mut().find(|t| t.id == id).ok_or("aba não encontrada")?;
    if tab.kind != TabKind::Text || tab.release_notes {
        return Err("a aba não tem um arquivo para recarregar".into());
    }
    let path = tab.path.clone().ok_or("a aba não está ligada a um arquivo")?;
    let (decoded, stamp) = state.store.reload_file(id, &path).map_err(err)?;
    tab.encoding = decoded.encoding;
    tab.eol = decoded.eol;
    tab.disk = Some(stamp);
    tab.dirty = false;
    state.store.save_session(&session).map_err(err)?;
    Ok(Reloaded { text: decoded.text, encoding: decoded.encoding, eol: decoded.eol, stamp })
}

/// "Manter o meu": a pessoa viu que o arquivo mudou e escolheu ficar com o texto da aba. O arquivo de
/// agora vira a referência, e o próximo Salvar grava por cima sem perguntar de novo.
#[tauri::command]
fn file_keep(state: State<AppState>, id: String) -> Result<Option<DiskStamp>, String> {
    let id = parse_id(&id)?;
    let _g = state.session_lock.lock().unwrap();
    let session = state.store.load_session().map_err(err)?;
    let Some(path) = session.tabs.iter().find(|t| t.id == id).and_then(|t| t.path.clone()) else { return Ok(None) };
    let Some(stamp) = fullpad_core::disk::stamp(&path).map_err(err)? else { return Ok(None) };
    remember_stamp(&state, id, stamp)?;
    Ok(Some(stamp))
}

/// O layout do diagrama como a UI usa: o texto (cópia de trabalho, se há, senão o arquivo ao lado), o
/// que dele se entendeu e o carimbo do arquivo ao lado (`base`, para o Salvar conferir mudança
/// externa). Texto inválido não é erro do comando: vai em `error` e a UI desenha com o posicionamento
/// automático, avisando.
#[derive(Serialize)]
struct LayoutState {
    text: Option<String>,
    base: Option<DiskStamp>,
    /// O texto é a cópia de trabalho: há alterações ainda não salvas.
    draft: bool,
    viewport: Option<dbmlx::Viewport>,
    tables: std::collections::BTreeMap<String, dbmlx::Pos>,
    groups: std::collections::BTreeMap<String, dbmlx::GroupRect>,
    error: Option<String>,
}

fn layout_state(text: Option<String>, base: Option<DiskStamp>, draft: bool) -> LayoutState {
    let (viewport, tables, groups, error) = match dbmlx::parse(text.as_deref().unwrap_or("")) {
        Ok(l) => {
            let groups = l.group_rects();
            (Some(l.viewport).filter(|_| text.is_some()), l.tables, groups, None)
        }
        Err(e) => (None, Default::default(), Default::default(), Some(e)),
    };
    LayoutState { text, base, draft, viewport, tables, groups, error }
}

/// Lê o layout do diagrama da aba.
#[tauri::command]
fn layout_load(state: State<AppState>, id: String) -> Result<LayoutState, String> {
    let id = parse_id(&id)?;
    let f = state.store.read_layout(id).map_err(err)?;
    Ok(layout_state(f.text, f.base, f.draft))
}

/// Entende um texto de layout (o que a pessoa editou no "Ver layout") sem tocar no disco.
#[tauri::command]
fn layout_parse(text: String) -> LayoutState {
    layout_state(Some(text), None, true)
}

/// Aplica uma edição a um texto de layout **sem tocar no disco** (o JSON do "Ver layout" acompanha o
/// arrasto enquanto ele acontece). Texto que não se entende volta como erro.
#[tauri::command]
fn layout_apply(text: String, edit: dbmlx::Edit) -> Result<String, String> {
    dbmlx::apply(&text, &edit)
}

/// Grava o texto na cópia de trabalho do layout (o "Ver layout" é um editor de JSON). Não toca no
/// arquivo ao lado: isso é do Salvar (`layout_commit`).
#[tauri::command]
fn layout_write(state: State<AppState>, id: String, text: String) -> Result<(), String> {
    let id = parse_id(&id)?;
    state.store.write_layout(id, &text).map_err(err)
}

/// Aplica uma edição do diagrama (tabelas arrastadas, vista, renomes) ao layout da aba e grava na
/// cópia de trabalho. Recusa se o texto atual é inválido (não reescreve o que não entende).
#[tauri::command]
fn layout_edit(state: State<AppState>, id: String, edit: dbmlx::Edit) -> Result<LayoutState, String> {
    let id = parse_id(&id)?;
    let current = state.store.read_layout(id).map_err(err)?;
    let text = dbmlx::apply(current.text.as_deref().unwrap_or(""), &edit)?;
    state.store.write_layout(id, &text).map_err(err)?;
    Ok(layout_state(Some(text), current.base, true))
}

/// Salvar: consolida a cópia de trabalho no arquivo de layout ao lado de `path`. Sem `force`, recusa
/// com `conflito:` se esse arquivo mudou fora do Fullpad desde `base`. Devolve o novo carimbo
/// (`None` se não havia o que consolidar).
#[tauri::command]
fn layout_commit(state: State<AppState>, id: String, path: PathBuf, base: Option<DiskStamp>, force: bool) -> Result<Option<DiskStamp>, String> {
    let id = parse_id(&id)?;
    state.store.commit_layout(id, &path, base, force).map_err(err)
}

/// Descarta as alterações do layout (volta o arquivo ao lado, se há).
#[tauri::command]
fn layout_discard(state: State<AppState>, id: String) -> Result<(), String> {
    let id = parse_id(&id)?;
    state.store.discard_layout(id).map_err(err)
}

/// Resultado de `json_analyze`: ou a árvore ou o erro (a UI mantém a última árvore boa no erro).
#[derive(Serialize)]
struct JsonAnalysis {
    doc: Option<Doc>,
    error: Option<JsonError>,
}

/// Analisa o JSON (posições, valores, dicas) fora da thread da janela.
#[tauri::command]
async fn json_analyze(text: String, lenient: bool) -> Result<JsonAnalysis, String> {
    tauri::async_runtime::spawn_blocking(move || match json::analyze(&text, lenient) {
        Ok(doc) => JsonAnalysis { doc: Some(doc), error: None },
        Err(error) => JsonAnalysis { doc: None, error: Some(error) },
    })
    .await
    .map_err(err)
}

/// Analisa YAML ou TOML (`format`: "yaml" | "toml") no mesmo formato da análise de JSON, para a
/// árvore da UI ser a mesma.
#[tauri::command]
async fn data_analyze(format: String, text: String) -> Result<JsonAnalysis, String> {
    let r = tauri::async_runtime::spawn_blocking(move || match format.as_str() {
        "yaml" => fullpad_core::yaml::analyze(&text),
        "toml" => fullpad_core::toml::analyze(&text),
        _ => Err(fullpad_core::json::JsonError { message: "formato desconhecido".into(), line: 1, col: 1, from: 0, to: 1 }),
    })
    .await
    .map_err(err)?;
    Ok(match r {
        Ok(doc) => JsonAnalysis { doc: Some(doc), error: None },
        Err(error) => JsonAnalysis { doc: None, error: Some(error) },
    })
}

/// Só valida YAML ou TOML (para sublinhar o erro com qualquer visão aberta).
#[tauri::command]
async fn data_check(format: String, text: String) -> Result<Option<JsonError>, String> {
    tauri::async_runtime::spawn_blocking(move || match format.as_str() {
        "yaml" => fullpad_core::yaml::validate(&text).err(),
        "toml" => fullpad_core::toml::validate(&text).err(),
        _ => None,
    })
    .await
    .map_err(err)
}

/// Separador de um CSV pela estrutura do texto (`ext`: extensão do arquivo, `tsv` manda no tab).
/// Devolve o caractere como texto; vazio quando a estrutura não revela o separador.
#[tauri::command]
async fn csv_detect(text: String, ext: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || fullpad_core::csv::detect_opt(&text, ext.as_deref()).map(String::from).unwrap_or_default())
        .await
        .map_err(err)
}

/// Um CSV indexado e a ordem em que a tabela o mostra (índices de linha do arquivo). Os dois são
/// compartilhados: um comando longo trabalha numa cópia barata sem segurar o cadeado.
#[derive(Clone)]
struct CsvEntry {
    csv: std::sync::Arc<fullpad_core::csv::Csv>,
    view: std::sync::Arc<Vec<u32>>,
}

#[derive(Serialize)]
struct CsvInfo {
    /// Linhas na visão (depois do filtro).
    rows: usize,
    /// Linhas de dados do arquivo (sem o cabeçalho), antes do filtro.
    total: usize,
    cols: usize,
    delimiter: String,
    unterminated: bool,
    types: Vec<fullpad_core::csv::ColType>,
    /// A primeira linha, quando é o cabeçalho.
    header: Option<fullpad_core::csv::RowOut>,
}

fn csv_char(s: &str) -> char {
    s.chars().next().unwrap_or(',')
}

fn csv_info(csv: &fullpad_core::csv::Csv, view: &[u32], header: bool, decimal: char) -> CsvInfo {
    CsvInfo {
        rows: view.len(),
        total: csv.row_count().saturating_sub(header as usize),
        cols: csv.cols(),
        delimiter: csv.delimiter().to_string(),
        unterminated: csv.unterminated(),
        types: csv.column_types(header, decimal),
        header: if header { csv.rows(0, 1).into_iter().next() } else { None },
    }
}

fn csv_entry(state: &AppState, tab: &str) -> Result<CsvEntry, String> {
    state.csvs.lock().unwrap().get(&parse_id(tab)?).cloned().ok_or_else(|| "o CSV não está carregado".to_string())
}

/// Indexa o texto do CSV da aba (fora da thread da janela) e monta a visão. Devolve o resumo.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn csv_load(
    state: State<'_, AppState>,
    tab: String,
    text: String,
    delimiter: String,
    header: bool,
    decimal: String,
    sort: Option<fullpad_core::csv::Sort>,
    filter: Option<fullpad_core::csv::Filter>,
) -> Result<CsvInfo, String> {
    let id = parse_id(&tab)?;
    let (entry, info) = tauri::async_runtime::spawn_blocking(move || {
        let csv = fullpad_core::csv::Csv::parse(text, csv_char(&delimiter));
        let dec = csv_char(&decimal);
        let view = csv.view(header, dec, sort, filter.as_ref());
        let info = csv_info(&csv, &view, header, dec);
        (CsvEntry { csv: std::sync::Arc::new(csv), view: std::sync::Arc::new(view) }, info)
    })
    .await
    .map_err(err)?;
    state.csvs.lock().unwrap().insert(id, entry);
    Ok(info)
}

/// Solta o índice de uma tabela que não está mais na tela (a aba de uma planilha que deixou de ser
/// a da vez, ou a planilha fechada). As abas de texto soltam o delas ao fechar (`close_note`).
#[tauri::command]
fn csv_forget(state: State<AppState>, tab: String) -> Result<(), String> {
    let id = parse_id(&tab)?;
    state.csvs.lock().unwrap().remove(&id);
    Ok(())
}

/// Refaz a visão (ordem, filtro, cabeçalho, decimal) do CSV já carregado, sem reenviar o texto.
#[tauri::command]
async fn csv_view(
    state: State<'_, AppState>,
    tab: String,
    header: bool,
    decimal: String,
    sort: Option<fullpad_core::csv::Sort>,
    filter: Option<fullpad_core::csv::Filter>,
) -> Result<CsvInfo, String> {
    let id = parse_id(&tab)?;
    let entry = csv_entry(&state, &tab)?;
    let (view, info) = tauri::async_runtime::spawn_blocking(move || {
        let dec = csv_char(&decimal);
        let view = entry.csv.view(header, dec, sort, filter.as_ref());
        let info = csv_info(&entry.csv, &view, header, dec);
        (view, info)
    })
    .await
    .map_err(err)?;
    if let Some(e) = state.csvs.lock().unwrap().get_mut(&id) {
        e.view = std::sync::Arc::new(view);
    }
    Ok(info)
}

/// Linhas `[from, from + count)` da visão (no máximo 500 por chamada). `index` é a linha do arquivo.
#[tauri::command]
async fn csv_rows(state: State<'_, AppState>, tab: String, from: usize, count: usize) -> Result<Vec<fullpad_core::csv::RowOut>, String> {
    let e = csv_entry(&state, &tab)?;
    tauri::async_runtime::spawn_blocking(move || {
        let end = from.saturating_add(count.min(500)).min(e.view.len());
        e.csv.rows_at(&e.view[from.min(end)..end])
    })
    .await
    .map_err(err)
}

/// Estatísticas das linhas `[from, to)` da visão (posições na tela) nas colunas `[col_from, col_to)`.
#[tauri::command]
async fn csv_stats(
    state: State<'_, AppState>,
    tab: String,
    from: usize,
    to: usize,
    col_from: usize,
    col_to: usize,
    decimal: String,
) -> Result<fullpad_core::csv::Stats, String> {
    let e = csv_entry(&state, &tab)?;
    tauri::async_runtime::spawn_blocking(move || {
        let end = to.min(e.view.len());
        let rows = e.view[from.min(end)..end].iter().map(|&i| i as usize);
        e.csv.stats(rows, col_from..col_to, csv_char(&decimal))
    })
    .await
    .map_err(err)
}

#[derive(Serialize)]
struct CsvLocated {
    /// Linha e coluna no arquivo.
    row: usize,
    col: usize,
    /// Posição da linha na visão atual (`None` se ela está filtrada ou é o cabeçalho).
    view: Option<usize>,
}

/// A célula sob uma posição do código (UTF-16) e onde ela está na tabela.
#[tauri::command]
fn csv_locate(state: State<AppState>, tab: String, pos: usize) -> Result<Option<CsvLocated>, String> {
    let e = csv_entry(&state, &tab)?;
    Ok(e.csv.cell_at(pos).map(|p| CsvLocated { row: p.row, col: p.col, view: e.view.iter().position(|&r| r as usize == p.row) }))
}

/// A linha da tabela (posição na visão) do registro que cobre a linha `line` do texto (a partir de 0): liga a rolagem
/// do código à da tabela. Sem ordem nem filtro (o arquivo grande), a visão é a ordem do arquivo.
#[tauri::command]
fn csv_row_for_line(state: State<AppState>, tab: String, line: usize) -> Result<Option<usize>, String> {
    let e = csv_entry(&state, &tab)?;
    Ok(e.csv.row_for_line(line).map(|ri| e.view.iter().position(|&r| r as usize == ri).unwrap_or(0)))
}

#[derive(Deserialize)]
struct CsvCellValue {
    /// Linha do arquivo (`RowOut.index`), não a posição na tabela.
    row: usize,
    col: usize,
    value: String,
}

/// O que trocar no texto para gravar estes valores (até 20 mil células), em coordenadas UTF-16 do
/// texto que foi indexado. A UI aplica tudo numa só transação do editor, se o texto ainda for esse.
#[tauri::command]
async fn csv_edit(state: State<'_, AppState>, tab: String, edits: Vec<CsvCellValue>) -> Result<Vec<fullpad_core::csv::CellEdit>, String> {
    if edits.len() > 20_000 {
        return Err("células demais de uma vez".to_string());
    }
    let e = csv_entry(&state, &tab)?;
    tauri::async_runtime::spawn_blocking(move || {
        let list: Vec<(usize, usize, &str)> = edits.iter().map(|x| (x.row, x.col, x.value.as_str())).collect();
        e.csv.edit_cells(&list)
    })
    .await
    .map_err(err)
}

/// Mudança de estrutura da tabela (linhas e colunas inteiras). As posições de linha são **da visão**
/// (as da tela); as de coluna são do arquivo.
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum CsvOp {
    /// Linhas vazias antes (`after: false`) ou depois da linha na posição `pos`; sem `pos`, no fim.
    InsertRows { pos: Option<usize>, after: bool, count: usize },
    /// Apaga as linhas das posições `from..=to`.
    DeleteRows { from: usize, to: usize },
    InsertCol { at: usize },
    DeleteCols { cols: Vec<usize> },
    MoveCol { from: usize, to: usize },
    /// Ordena de verdade o texto do arquivo (ação explícita).
    SortFile { col: usize, desc: bool, header: bool, decimal: String },
}

/// O que trocar no texto para a mudança de estrutura, em coordenadas UTF-16 do texto indexado. A UI
/// aplica tudo numa transação só, como em `csv_edit`.
#[tauri::command]
async fn csv_structure(state: State<'_, AppState>, tab: String, op: CsvOp) -> Result<Vec<fullpad_core::csv::CellEdit>, String> {
    let e = csv_entry(&state, &tab)?;
    tauri::async_runtime::spawn_blocking(move || {
        let csv = &e.csv;
        match op {
            CsvOp::InsertRows { pos, after, count } => {
                let before = match pos.and_then(|p| e.view.get(p)) {
                    Some(&ri) => ri as usize + after as usize,
                    None => csv.row_count(),
                };
                csv.insert_rows(before, count)
            }
            CsvOp::DeleteRows { from, to } => {
                let end = to.saturating_add(1).min(e.view.len());
                let rows: Vec<usize> = e.view[from.min(end)..end].iter().map(|&r| r as usize).collect();
                csv.delete_rows(&rows)
            }
            CsvOp::InsertCol { at } => csv.insert_col(at),
            CsvOp::DeleteCols { cols } => csv.delete_cols(&cols),
            CsvOp::MoveCol { from, to } => csv.move_col(from, to),
            CsvOp::SortFile { col, desc, header, decimal } => {
                csv.sort_file(header, decimal.chars().next().unwrap_or('.'), fullpad_core::csv::Sort { col, desc })
            }
        }
    })
    .await
    .map_err(err)
}

/// Uma célula do arquivo (valor inteiro e trecho no texto), para levar o cursor do código até ela.
#[tauri::command]
fn csv_cell(state: State<AppState>, tab: String, row: usize, col: usize) -> Result<Option<fullpad_core::csv::Cell>, String> {
    Ok(csv_entry(&state, &tab)?.csv.cell(row, col))
}

/// Resultado da busca global numa aba.
#[derive(serde::Serialize)]
struct TabHits {
    id: String,
    hits: fullpad_core::search::Hits,
}

/// Busca global: procura `query` no texto das abas pedidas (lidas de `notes/`; a UI grava as
/// pendências antes). `Err` leva a mensagem de expressão inválida. `replace` pede, junto, o texto
/// que entraria no lugar de cada resultado. Abas sem resultado não voltam.
#[tauri::command]
async fn search_tabs(
    state: State<'_, AppState>,
    ids: Vec<String>,
    query: String,
    options: fullpad_core::search::Options,
    replace: Option<String>,
) -> Result<Vec<TabHits>, String> {
    let ids = ids.iter().map(|i| parse_id(i)).collect::<Result<Vec<_>, _>>()?;
    // valida a consulta uma vez, antes de ler qualquer nota
    fullpad_core::search::compile(&query, &options)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::new();
        for id in ids {
            let Ok(text) = store.read_note(id) else { continue };
            let hits = fullpad_core::search::find(&text, &query, &options, replace.as_deref())?;
            if hits.total > 0 {
                out.push(TabHits { id: id.to_string(), hits });
            }
        }
        Ok::<_, String>(out)
    })
    .await
    .map_err(err)?
}

/// Só valida (para sublinhar o erro com qualquer visão aberta): não monta nada para a UI.
#[tauri::command]
async fn json_check(text: String) -> Result<Option<JsonError>, String> {
    tauri::async_runtime::spawn_blocking(move || json::validate(&text, true).err()).await.map_err(err)
}

/// Formata (`indent`: "2", "4", "tab" ou "min" para minificar). Erro: o `JsonError` da posição.
#[tauri::command]
async fn json_format(text: String, indent: String, sort_keys: bool) -> Result<Result<String, JsonError>, String> {
    tauri::async_runtime::spawn_blocking(move || json::format(&text, Indent::parse(&indent), sort_keys))
        .await
        .map_err(err)
}

/// Bytes de uma imagem local citada num JSON, para a miniatura. Só extensões de imagem e com limite
/// de tamanho; `base` é a pasta do arquivo da aba (para caminhos relativos).
#[tauri::command]
fn json_preview_image(value: String, base: Option<PathBuf>) -> Result<tauri::ipc::Response, String> {
    let path = json::resolve_image_path(&value, base.as_deref()).map_err(err)?;
    let (bytes, _mime) = json::read_image(&path).map_err(err)?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// O que a UI precisa para escrever a imagem no texto e avisar a pessoa.
#[derive(Serialize)]
struct ImageSaved {
    /// O destino para `![](…)`: relativo à pasta da nota ou `file:///…` (nota solta).
    target: String,
    /// Nome do arquivo (o hash do conteúdo).
    name: String,
    /// A pasta onde está (ou ficará), para mostrar ao arrastar.
    folder: String,
    /// Já havia um arquivo igual: nada foi (ou será) gravado.
    reused: bool,
    size: u64,
}

fn image_saved(note: Option<&std::path::Path>, saved: &fullpad_core::images::Saved, size: usize) -> ImageSaved {
    ImageSaved {
        target: fullpad_core::images::markdown_target(note, &saved.path),
        name: saved.path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        folder: saved.path.parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        reused: saved.reused,
        size: size as u64,
    }
}

/// Guarda a imagem colada (bytes crus no corpo, id da aba no cabeçalho `x-tab`) e devolve o destino a escrever
/// no markdown. Reaproveita o arquivo igual que já está na pasta; o formato vem dos bytes, não da UI.
#[tauri::command]
async fn image_save(state: State<'_, AppState>, request: tauri::ipc::Request<'_>) -> Result<ImageSaved, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("esperava os bytes da imagem".into()) };
    let id = request.headers().get("x-tab").and_then(|v| v.to_str().ok()).ok_or("aba não informada")?;
    let id = parse_id(id)?;
    let bytes = bytes.clone();
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (dir, note) = store.image_target(id).map_err(err)?;
        let saved = fullpad_core::images::save(&dir, &bytes).map_err(err)?;
        Ok(image_saved(note.as_deref(), &saved, bytes.len()))
    })
    .await
    .map_err(err)?
}

/// Copia para a pasta das imagens da aba um arquivo de imagem solto (arrastado de fora para o editor). Com
/// `dry_run`, só diz onde ficaria e se já existe igual (a prévia do arrastar), sem gravar nada.
#[tauri::command]
async fn image_import(state: State<'_, AppState>, id: String, path: PathBuf, dry_run: bool) -> Result<ImageSaved, String> {
    let id = parse_id(&id)?;
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (dir, note) = store.image_target(id).map_err(err)?;
        let bytes = fullpad_core::images::read_source(&path).map_err(err)?;
        let saved = if dry_run { fullpad_core::images::plan(&dir, &bytes) } else { fullpad_core::images::save(&dir, &bytes) }.map_err(err)?;
        Ok(image_saved(note.as_deref(), &saved, bytes.len()))
    })
    .await
    .map_err(err)?
}

/// Lê os arquivos que um `.dbmlx` inclui com `!include "x"` (e os que eles incluem). `base` é a pasta do arquivo
/// da aba (os caminhos são relativos a ela); sem ela, as diretivas voltam como problema. Só lê, nunca grava.
#[tauri::command]
async fn dbml_includes(
    text: String,
    base: Option<PathBuf>,
    root: Option<PathBuf>,
    root_text: Option<String>,
    own: Option<PathBuf>,
) -> Result<fullpad_core::dbmlinc::Resolved, String> {
    tauri::async_runtime::spawn_blocking(move || match root {
        // módulo aberto sozinho: o contexto é a raiz que o inclui (e o que ela inclui), menos ele mesmo
        Some(r) => fullpad_core::dbmlinc::resolve_root(&r, root_text.as_deref(), own.as_deref()),
        None => fullpad_core::dbmlinc::resolve(base.as_deref(), &text),
    })
    .await
    .map_err(err)
}

/// O caminho completo do arquivo que um `!include "x"` aponta (para abri-lo com Ctrl+clique); recusa o que a
/// leitura recusa (caminho absoluto, extensão que não é de DBML) e o que não existe.
#[tauri::command]
fn dbml_include_path(written: String, base: PathBuf) -> Result<String, String> {
    fullpad_core::dbmlinc::include_path(&base, &written).map(|p| p.to_string_lossy().into_owned()).map_err(err)
}

/// Abre um link no navegador do sistema. Só `http`, `https` e `mailto`: um JSON não pode mandar
/// o app abrir arquivo nem executar nada.
#[tauri::command]
fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let lower = url.to_ascii_lowercase();
    let ok = ["http://", "https://", "mailto:"].iter().any(|p| lower.starts_with(p)) && !url.chars().any(|c| c.is_control() || c.is_whitespace());
    if !ok {
        return Err("só links http, https e mailto podem ser abertos".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(err)
}

/// O caminho do arquivo de uma aba, resolvido pelo id na sessão (o caminho nunca vem da UI),
/// conferindo que o arquivo existe.
fn tab_file_path(state: &AppState, id: &str) -> Result<PathBuf, String> {
    let id = parse_id(id)?;
    let _g = state.session_lock.lock().unwrap();
    let session = state.store.load_session().map_err(err)?;
    let tab = session.tabs.iter().find(|t| t.id == id).ok_or("aba não encontrada")?;
    let path = tab.path.clone().ok_or("a aba não está ligada a um arquivo")?;
    if !path.is_file() {
        return Err(format!("arquivo não encontrado: {}", path.display()));
    }
    Ok(path)
}

/// "Copiar arquivo" do menu da aba: põe o arquivo na área de transferência como um Ctrl+C no
/// Explorer. Só a referência vai; o conteúdo não é lido. Só no Windows (a UI desabilita o item
/// fora dele); a tentativa com espera roda em thread de fundo.
#[tauri::command]
async fn copy_file(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let path = tab_file_path(&state, &id)?;
    tauri::async_runtime::spawn_blocking(move || clipfile::copy_file(&path)).await.map_err(err)?
}

/// "Mostrar no Explorer" do menu da aba: abre a pasta do arquivo com ele já selecionado (no Linux,
/// o gerenciador de arquivos padrão).
#[tauri::command]
fn reveal_file(state: State<AppState>, id: String) -> Result<(), String> {
    let path = tab_file_path(&state, &id)?;
    tauri_plugin_opener::reveal_item_in_dir(&path).map_err(err)
}

/// Ajustes do ambiente gráfico do Linux, antes de o GTK/WebKit iniciarem.
///
/// - Sessão Wayland: usa o backend X11 (XWayland). O Wayland não deixa o app posicionar as próprias
///   janelas, mantê-las no topo nem registrar atalho global, e o Fullpad depende disso (arrastar aba
///   para fora, post-it, "Manter no topo", Ctrl+Alt+N). `FULLPAD_WAYLAND=1` mantém o Wayland nativo
///   (perde esses recursos); um `GDK_BACKEND` já definido pela pessoa sempre vale.
/// - `WEBKIT_DISABLE_DMABUF_RENDERER=1`: o renderizador DMABUF do WebKitGTK dá tela em branco em
///   vários drivers (NVIDIA, WSLg). Se a pessoa já definiu a variável, vale a dela.
#[cfg(target_os = "linux")]
fn linux_env() {
    use std::env::{set_var, var_os};
    // SAFETY: roda no início do `main`, antes de qualquer outra thread.
    unsafe {
        if var_os("GDK_BACKEND").is_none()
            && var_os("FULLPAD_WAYLAND").is_none()
            && var_os("WAYLAND_DISPLAY").is_some()
            && var_os("DISPLAY").is_some()
        {
            set_var("GDK_BACKEND", "x11");
        }
        if var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }
}

/// Build de desenvolvimento (`--features dev-build`): convive com o app instalado sem dividir nada com ele.
const DEV_BUILD: bool = cfg!(feature = "dev-build");

fn main() {
    #[cfg(target_os = "linux")]
    linux_env();
    let store = if DEV_BUILD { Store::open_default_named("fullpad-dev") } else { Store::open_default() }.expect("diretório de dados indisponível");

    tauri::Builder::default()
        // Segunda execução reaproveita a janela já aberta.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            let paths = paths_from_args(&args, std::path::Path::new(&cwd));
            if !paths.is_empty() {
                app.state::<AppState>().open_paths.lock().unwrap().extend(paths);
                // só um aviso: a janela principal retira a lista com `take_open_paths`
                let _ = app.emit_to("main", "open-paths", ());
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // atalho global da captura rápida (Ctrl+Alt+N): abre um post-it mesmo com o app em segundo plano
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        let app = app.clone();
                        // fora do laço de eventos: criar janela dali pode travar no Windows
                        tauri::async_runtime::spawn(async move {
                            if let Err(e) = open_postit(&app, &app.state::<AppState>(), None) {
                                eprintln!("post-it não aberto: {e}");
                            }
                        });
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState { store, spare: Mutex::new(None), drag_over: Mutex::new(None), drag_accept: Mutex::new(false),
        self_drag: Mutex::new(None), previews: Mutex::new(Default::default()), session_lock: Mutex::new(()), positions_lock: Mutex::new(()), epubs: Mutex::new(Default::default()), larges: Mutex::new(Default::default()), searches: Mutex::new(Default::default()), csvs: Mutex::new(Default::default()), closed: Mutex::new(HashSet::new()),
        open_paths: Mutex::new(std::env::current_dir().map(|cwd| paths_from_args(&std::env::args().collect::<Vec<_>>(), &cwd)).unwrap_or_default()),
        update: Mutex::new(None), update_bytes: Mutex::new(None), just_updated: Mutex::new(false), previous_version: Mutex::new(None) })
        .setup(|app| {
            // reabre as janelas flutuantes da sessão anterior, no mesmo lugar
            let state = app.state::<AppState>();
            // antes de qualquer janela ler a sessão: numa instalação nova ela ainda não existe
            let version = app.package_info().version.to_string();
            *state.previous_version.lock().unwrap() = state.store.previous_version();
            match state.store.note_running_version(&version) {
                Ok(updated) => *state.just_updated.lock().unwrap() = updated,
                Err(e) => eprintln!("versão em execução não gravada: {e}"),
            }
            let session = state.store.load_session().map_err(|e| e.to_string())?;
            for label in session.floating_labels() {
                build_window(app.handle(), &label, session.geometry_of(&label), None)?;
            }
            // atalho global; se outro programa já o usa, o app segue normal (o menu continua abrindo o post-it)
            // (o build de desenvolvimento não registra: tomaria o atalho do app instalado)
            if !DEV_BUILD {
                use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut};
                let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyN);
                if let Err(e) = app.global_shortcut().register(shortcut) {
                    eprintln!("atalho global Ctrl+Alt+N indisponível: {e}");
                }
            }
            // a principal também lembra do "Manter no topo"
            if let Some(main) = app.get_webview_window(MAIN_WINDOW) {
                if session.on_top_of(MAIN_WINDOW) {
                    let _ = main.set_always_on_top(true);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_startup,
            read_note,
            save_note,
            undo_load,
            undo_save,
            undo_discard,
            undo_clear,
            save_window,
            new_note,
            close_note,
            list_closed,
            drag_accept,
            restore_tab,
            open_file,
            open_reader,
            largefile::large_probe,
            largefile::large_open,
            largefile::large_attach,
            largefile::large_start,
            largefile::large_info,
            largefile::large_batch,
            largefile::large_locate,
            largefile::large_edit,
            largefile::large_check,
            largefile::large_save,
            largefile::large_save_cancel,
            largefile::large_save_plan,
            largefile::large_save_progress,
            largefile::large_reload,
            largefile::large_discard,
            largefile::large_search,
            largefile::large_cancel,
            reader_info,
            reader_check,
            epub_open,
            epub_chapter,
            sheet_open,
            sheet_read,
            sheet_export,
            epub_text,
            reader_memo,
            reader_remember,
            reader_read,
            reader_relocate,
            save_file,
            file_check,
            file_reload,
            file_keep,
            layout_load,
            layout_parse,
            layout_apply,
            layout_write,
            layout_edit,
            layout_commit,
            layout_discard,
            export_file,
            export_image,
            list_windows,
            move_tab,
            new_window,
            set_on_top,
            new_postit,
            tab_to_postit,
            postits_to_front,
            prewarm,
            drag_start,
            drag_move,
            drag_cancel,
            drop_tab,
            window_ready,
            open_preview,
            preview_info,
            close_preview,
            exit_app,
            take_open_paths,
            check_update,
            download_update,
            install_update,
            release_notes,
            startup_release_notes,
            open_changelog,
            json_analyze,
            json_check,
            data_analyze,
            data_check,
            search_tabs,
            csv_detect,
            csv_load,
            csv_forget,
            csv_view,
            csv_rows,
            csv_stats,
            csv_locate,
            csv_row_for_line,
            csv_cell,
            csv_edit,
            csv_structure,
            json_format,
            json_preview_image,
            image_view,
            svg_check,
            html_preview,
            image_save,
            image_import,
            dbml_includes,
            dbml_include_path,
            open_url,
            copy_file,
            reveal_file,
            rename_file
        ])
        .run(tauri::generate_context!())
        .expect("erro ao executar o Fullpad");
}
