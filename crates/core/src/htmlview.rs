//! Visão segura de um arquivo HTML: o que a UI põe num `<iframe>` sem scripts.
//!
//! A página é tratada como **hostil**. O corpo passa pelo `ammonia` (lista de permissão), o CSS pelo
//! perfil de páginas de [`crate::css`], e o único acesso a disco é a imagens e folhas de estilo
//! **dentro da pasta do arquivo**, por caminho relativo. Nada de rede. A UI ainda põe o resultado num
//! iframe sem `allow-scripts`, com CSP `default-src 'none'`: são barreiras independentes.
//!
//! O arquivo do usuário nunca é gravado: aqui só se lê o texto que a UI mandou.

use crate::css::{sanitize_web, sanitize_web_style};
use crate::error::{Error, Result};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::Serialize;
use std::borrow::Cow;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// Maior página renderizada.
pub const MAX_HTML_BYTES: usize = 2 * 1024 * 1024;
const MAX_IMAGE: u64 = 8 * 1024 * 1024;
const MAX_IMAGES: u64 = 24 * 1024 * 1024;
const MAX_SHEET: u64 = 1024 * 1024;
const MAX_SHEETS: u64 = 4 * 1024 * 1024;

/// Os atributos de `<html>` e `<body>` que o CSS da página costuma usar.
#[derive(Debug, Default, Clone, Serialize)]
pub struct Attrs {
    pub class: Option<String>,
    pub id: Option<String>,
    pub lang: Option<String>,
    pub dir: Option<String>,
    pub style: Option<String>,
}

#[derive(Debug, Default, Serialize)]
pub struct HtmlView {
    /// O corpo limpo.
    pub html: String,
    /// O CSS filtrado, na ordem do documento.
    pub css: String,
    pub root: Attrs,
    pub body: Attrs,
    /// Quantos `<script>` o arquivo tem (nenhum é executado).
    pub scripts: u32,
    /// Imagens e folhas de estilo que não foram carregadas (rede, fora da pasta, ausentes, grandes).
    pub blocked: u32,
}

/// Monta a visão. `base` é a pasta do arquivo da aba (`None`: nota que nunca foi salva).
pub fn render(text: &str, base: Option<&Path>) -> Result<HtmlView> {
    if text.len() > MAX_HTML_BYTES {
        return Err(Error::Invalid(format!("HTML grande demais para a visão (o limite é {} MB)", MAX_HTML_BYTES / 1024 / 1024)));
    }
    let mut view = HtmlView::default();
    let mut sheets = MAX_SHEETS;
    for part in scan(text) {
        match part {
            Part::Script => view.scripts += 1,
            Part::Style(css) => view.css.push_str(&sanitize_web(css)),
            Part::Sheet(href) => match local_file(base, &href, &["css"], MAX_SHEET.min(sheets)) {
                Some(bytes) => {
                    sheets -= bytes.len() as u64;
                    view.css.push_str(&sanitize_web(&String::from_utf8_lossy(&bytes)));
                }
                None => view.blocked += 1,
            },
            Part::Root(a) => view.root = a,
            Part::Body(a) => view.body = a,
        }
    }
    let state = Arc::new(Mutex::new((MAX_IMAGES, 0u32)));
    view.html = clean(text, base.map(Path::to_path_buf), state.clone());
    view.blocked += state.lock().unwrap().1;
    Ok(view)
}

enum Part<'a> {
    Script,
    Style(&'a str),
    Sheet(String),
    Root(Attrs),
    Body(Attrs),
}

/// Uma passada pelas tags, pulando comentários e o miolo de elementos de texto cru, para não achar
/// um `<style>` escrito dentro deles.
fn scan(html: &str) -> Vec<Part<'_>> {
    // só ASCII muda de caixa, então as posições valem nos dois textos
    let lower = html.to_ascii_lowercase();
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(i) = lower[at..].find('<').map(|k| k + at) {
        if lower[i..].starts_with("<!--") {
            at = lower[i + 4..].find("-->").map_or(html.len(), |k| i + 4 + k + 3);
            continue;
        }
        let name: String = lower[i + 1..].chars().take_while(|c| c.is_ascii_alphanumeric()).collect();
        if name.is_empty() {
            at = i + 1;
            continue;
        }
        let Some(end) = tag_end(html, i) else { break };
        let attrs = || tag_attrs(&html[i + 1 + name.len()..end]);
        at = end + 1;
        match name.as_str() {
            "script" | "style" | "textarea" | "title" => {
                let close = lower[at..].find(&format!("</{name}")).map_or(html.len(), |k| at + k);
                match name.as_str() {
                    "script" => out.push(Part::Script),
                    "style" => out.push(Part::Style(&html[at..close])),
                    _ => {}
                }
                at = close;
            }
            "link" => {
                let a = attrs();
                let get = |n: &str| a.iter().find(|(k, _)| k == n).map(|(_, v)| v.as_str());
                if get("rel").is_some_and(|r| r.split_whitespace().any(|w| w.eq_ignore_ascii_case("stylesheet"))) {
                    if let Some(h) = get("href") {
                        out.push(Part::Sheet(h.to_string()));
                    }
                }
            }
            "html" | "body" => {
                let mut a = Attrs::default();
                for (k, v) in attrs() {
                    match k.as_str() {
                        "class" => a.class = Some(v),
                        "id" => a.id = Some(v),
                        "lang" => a.lang = Some(v),
                        "dir" => a.dir = Some(v),
                        "style" => a.style = Some(sanitize_web_style(&v)).filter(|s| !s.is_empty()),
                        _ => {}
                    }
                }
                out.push(if name == "html" { Part::Root(a) } else { Part::Body(a) });
            }
            _ => {}
        }
    }
    out
}

/// Atributos de uma tag (o texto entre `<nome` e `>`), com ou sem aspas.
fn tag_attrs(tag: &str) -> Vec<(String, String)> {
    let b = tag.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        while i < b.len() && (b[i].is_ascii_whitespace() || b[i] == b'/') {
            i += 1;
        }
        let start = i;
        while i < b.len() && !b[i].is_ascii_whitespace() && b[i] != b'=' && b[i] != b'/' {
            i += 1;
        }
        let name = tag[start..i].to_ascii_lowercase();
        while i < b.len() && b[i].is_ascii_whitespace() {
            i += 1;
        }
        let mut value = "";
        if i < b.len() && b[i] == b'=' {
            i += 1;
            while i < b.len() && b[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < b.len() && (b[i] == b'"' || b[i] == b'\'') {
                let q = b[i];
                i += 1;
                let s = i;
                while i < b.len() && b[i] != q {
                    i += 1;
                }
                value = &tag[s..i];
                i += 1;
            } else {
                let s = i;
                while i < b.len() && !b[i].is_ascii_whitespace() {
                    i += 1;
                }
                value = &tag[s..i];
            }
        }
        if !name.is_empty() {
            out.push((name, value.to_string()));
        }
    }
    out
}

/// Posição do `>` da tag que começa em `from`, respeitando aspas.
fn tag_end(html: &str, from: usize) -> Option<usize> {
    let mut quote = None;
    let mut after_eq = false; // aspa só abre um valor depois de `=` (um `'` solto no texto não conta)
    for (i, &c) in html.as_bytes().iter().enumerate().skip(from) {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if after_eq && (c == b'"' || c == b'\'') => quote = Some(c),
            None if c == b'>' => return Some(i),
            None => {}
        }
        if !c.is_ascii_whitespace() {
            after_eq = c == b'=';
        }
    }
    None
}

/// Um arquivo **dentro da pasta** `base`, por caminho relativo, com extensão aceita e até `cap`
/// bytes. Qualquer outra coisa (esquema, caminho absoluto ou de rede, `..` que sai da pasta, atalho
/// que aponta para fora) é recusada, e o que sai da pasta nem é procurado no disco.
fn local_file(base: Option<&Path>, href: &str, exts: &[&str], cap: u64) -> Option<Vec<u8>> {
    let base = base?;
    let raw = href.trim().split(['?', '#']).next()?;
    let decoded = percent_decode(raw)?;
    if decoded.is_empty() || decoded.contains([':', '\0']) || decoded.starts_with(['/', '\\']) {
        return None;
    }
    let mut parts: Vec<&str> = Vec::new();
    for p in decoded.split(['/', '\\']) {
        match p {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            p => parts.push(p),
        }
    }
    let name = parts.last()?;
    let ext = name.rsplit_once('.')?.1.to_ascii_lowercase();
    if !exts.contains(&ext.as_str()) {
        return None;
    }
    let path: PathBuf = parts.iter().fold(base.to_path_buf(), |p, part| p.join(part));
    let real = std::fs::canonicalize(&path).ok()?;
    if !real.starts_with(std::fs::canonicalize(base).ok()?) {
        return None;
    }
    let meta = std::fs::metadata(&real).ok()?;
    if !meta.is_file() || meta.len() > cap {
        return None;
    }
    std::fs::read(&real).ok()
}

fn percent_decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = |c: u8| (c as char).to_digit(16);
        match (b[i], b.get(i + 1).and_then(|&c| hex(c)), b.get(i + 2).and_then(|&c| hex(c))) {
            (b'%', Some(h), Some(l)) => {
                out.push((h * 16 + l) as u8);
                i += 3;
            }
            (c, ..) => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8(out).ok()
}

fn image_data(base: Option<&Path>, src: &str, budget: u64) -> Option<(String, u64)> {
    let name = src.split(['?', '#']).next()?;
    let mime = crate::json::image_mime(Path::new(name))?;
    let bytes = local_file(base, src, &["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp", "ico"], MAX_IMAGE.min(budget))?;
    if mime == "image/svg+xml" {
        crate::picture::check_svg(std::str::from_utf8(&bytes).ok()?).ok()?;
    }
    Some((format!("data:{mime};base64,{}", STANDARD.encode(&bytes)), bytes.len() as u64))
}

fn is_data_image(src: &str) -> bool {
    let head: String = src.chars().take(24).collect::<String>().to_ascii_lowercase();
    ["png", "jpeg", "gif", "webp", "avif", "svg+xml"].iter().any(|t| head.starts_with(&format!("data:image/{t};")) || head.starts_with(&format!("data:image/{t},")))
}

/// `state`: (orçamento de imagens que resta, quantas ficaram de fora).
fn clean(html: &str, base: Option<PathBuf>, state: Arc<Mutex<(u64, u32)>>) -> String {
    let mut b = ammonia::Builder::default();
    b.add_tags([
        "address", "big", "button", "center", "fieldset", "font", "input", "label", "legend", "main", "menu", "meter", "optgroup", "option",
        "progress", "section", "select", "textarea",
    ])
    .add_clean_content_tags(["svg", "math", "iframe", "object", "template", "title"])
    .link_rel(None)
    .url_schemes(["http", "https", "mailto", "data"].into())
    .url_relative(ammonia::UrlRelative::PassThrough)
    .add_generic_attributes(["class", "id", "lang", "dir", "title", "style", "role", "align"])
    .add_generic_attribute_prefixes(["data-", "aria-"])
    .add_tag_attributes("img", ["width", "height", "alt"])
    .add_tag_attributes("input", ["type", "value", "placeholder", "checked", "disabled", "readonly", "size"])
    .add_tag_attributes("textarea", ["rows", "cols", "placeholder", "disabled", "readonly"])
    .add_tag_attributes("button", ["disabled"])
    .add_tag_attributes("option", ["value", "selected", "disabled"])
    .add_tag_attributes("optgroup", ["label"])
    .add_tag_attributes("meter", ["value", "min", "max", "low", "high", "optimum"])
    .add_tag_attributes("progress", ["value", "max"])
    .add_tag_attributes("details", ["open"])
    .add_tag_attributes("ol", ["start", "type", "reversed"])
    .add_tag_attributes("li", ["value"])
    .add_tag_attributes("table", ["border", "cellpadding", "cellspacing", "width", "bgcolor"])
    .add_tag_attributes("td", ["colspan", "rowspan", "width", "height", "valign", "bgcolor"])
    .add_tag_attributes("th", ["colspan", "rowspan", "width", "height", "valign", "bgcolor", "scope"])
    .add_tag_attributes("font", ["color", "face", "size"])
    .attribute_filter(move |element, attribute, value| {
        match (element, attribute) {
            (_, "style") => Some(sanitize_web_style(value)).filter(|s| !s.is_empty()).map(Cow::Owned),
            ("a" | "area", "href") => {
                let v = value.trim().to_ascii_lowercase();
                (v.starts_with('#') || v.starts_with("http:") || v.starts_with("https:") || v.starts_with("mailto:")).then(|| Cow::Borrowed(value))
            }
            ("img", "src") => {
                if is_data_image(value) {
                    return Some(Cow::Borrowed(value));
                }
                let mut st = state.lock().unwrap();
                match image_data(base.as_deref(), value, st.0) {
                    Some((data, size)) => {
                        st.0 -= size;
                        Some(Cow::Owned(data))
                    }
                    None => {
                        st.1 += 1;
                        None
                    }
                }
            }
            // outros atributos que apontam para algum lugar não têm uso aqui
            (_, "href" | "src" | "cite") => None,
            _ => Some(Cow::Borrowed(value)),
        }
    })
    .clean(html)
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOSTILE: &str = r##"<!doctype html>
<html lang="pt-BR" onload="alert(0)"><head>
<meta http-equiv="refresh" content="0;url=http://e.invalid/"><base href="http://e.invalid/">
<title>TITULO</title>
<link rel="preload" href="http://e.invalid/p"><link rel="stylesheet" href="http://e.invalid/a.css">
<link rel=stylesheet href="../fora.css"><link rel="dns-prefetch" href="//e.invalid">
<style>@import url(http://e.invalid/b.css); body { color: red; background: url(http://e.invalid/c) }</style>
<script>alert(1)</script></head>
<body class="tema" onclick="alert(2)" style="margin: 0; background: url(x)">
<!-- <style>p { color: lime }</style> -->
<img src="http://e.invalid/i.png" onerror="alert(3)" alt="remota"><img src="//servidor/x.png"><img src="file:///etc/x.png">
<img src="/etc/x.png"><img src="..%2Ffora.png"><img src="data:text/html,<script>alert(4)</script>">
<a href="javascript:alert(5)">js</a><a href="file:///etc/passwd">arquivo</a><a href="data:text/html,x">data</a><a href="outra.html">relativo</a>
<a href="https://example.com/ok">ok</a><a href="#fim">âncora</a>
<iframe src="http://e.invalid/"><p>dentro</p></iframe><object data="x.swf"></object><embed src="x.swf">
<form action="http://e.invalid/"><input type="password" name="s" formaction="http://e.invalid/"></form>
<svg><script>alert(6)</script><style>p{}</style></svg><math><mi xlink:href="javascript:alert(7)">m</mi></math>
<video src="v.mp4" autoplay></video><audio src="a.mp3"></audio><picture><source srcset="http://e.invalid/s"></picture>
<p style="color: blue; behavior: url(x)" srcset="x">texto</p>
<noscript><p>sem scripts</p></noscript>
<details ontoggle="alert(8)"><summary>abrir</summary></details><p onmouseover="alert(9)">passe</p>
<img srcset="http://e.invalid/set.png 1x" alt="conjunto"><button formaction="http://e.invalid/f" autofocus>enviar</button>
<link rel="stylesheet" href="..%2Ffora.css">
</body></html>"##;

    #[test]
    fn pagina_hostil_sai_inerte() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("fora.css"), "p { color: green }").unwrap();
        std::fs::write(dir.path().join("fora.png"), "x").unwrap();
        let inner = dir.path().join("pasta");
        std::fs::create_dir(&inner).unwrap();
        let v = render(HOSTILE, Some(&inner)).unwrap();
        let all = format!("{}{}", v.html, v.css).to_ascii_lowercase();
        for bad in [
            "<script", "alert", "onload", "onclick", "onerror", "ontoggle", "onmouseover", "autofocus", "javascript:", "file:", "data:text", "e.invalid", "//servidor", "/etc/", "<iframe", "<object", "<embed",
            "<form", "formaction", "<svg", "<math", "<meta", "<base", "<link", "<style", "<video", "<audio", "<source", "srcset", "url(", "behavior", "@import",
            "titulo", "lime", "green", "outra.html",
        ] {
            assert!(!all.contains(bad), "sobrou {bad} em {all}");
        }
        assert!(v.html.contains("href=\"https://example.com/ok\"") && v.html.contains("href=\"#fim\""));
        assert!(v.html.contains("sem scripts") && v.html.contains("texto") && v.html.contains("alt=\"remota\""));
        assert_eq!(v.css, "body{color:red;}\n");
        assert_eq!((v.root.lang.as_deref(), v.body.class.as_deref(), v.body.style.as_deref()), (Some("pt-BR"), Some("tema"), Some("margin:0;")));
        assert_eq!(v.scripts, 2); // o do <head> e o de dentro do <svg>
        assert!(v.blocked >= 6, "{}", v.blocked);
    }

    #[test]
    fn carrega_so_o_que_esta_na_pasta() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("img")).unwrap();
        std::fs::write(dir.path().join("img/a b.png"), b"png").unwrap();
        std::fs::write(dir.path().join("estilo.css"), ".x { display: flex }").unwrap();
        let html = r#"<link rel="stylesheet" href="./estilo.css?v=2"><img src="img/a%20b.png"><img src="img/../img/a b.png"><img src="img/falta.png">"#;
        let v = render(html, Some(dir.path())).unwrap();
        assert_eq!(v.css, ".x{display:flex;}\n");
        assert_eq!(v.html.matches("data:image/png;base64,").count(), 2);
        assert_eq!(v.blocked, 1);
        // nota sem pasta: nada é lido
        let v = render(html, None).unwrap();
        assert_eq!((v.blocked, v.css.as_str()), (4, ""));
    }

    #[test]
    fn entrada_quebrada_nao_trava() {
        for html in ["", "<", "<style>", "<script", "<!-- ", "<body class='x", "<a href=", "é<ç>", "<p>d'água</p><style>a{color:red}</style>"] {
            render(html, None).unwrap();
        }
        assert_eq!(render("<p title=x>d'água</p><style>a{color:red}</style>", None).unwrap().css, "a{color:red;}\n");
        assert!(render(&"a".repeat(MAX_HTML_BYTES + 1), None).is_err());
    }
}
