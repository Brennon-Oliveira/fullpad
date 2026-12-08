(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  /* ---------- hero: brilho que segue o mouse ---------- */
  var hero = $('topo'), glow = $('glow');
  hero.addEventListener('mousemove', function (e) {
    var r = hero.getBoundingClientRect();
    glow.style.left = ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%';
    glow.style.top = ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%';
  });

  /* ---------- cards: luz que segue o mouse ---------- */
  document.querySelectorAll('.cards, .guar').forEach(function (box) {
    box.addEventListener('mousemove', function (e) {
      var c = e.target.closest('.card');
      if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  /* ---------- hero: janela com três arquivos ---------- */
  var ht = 'md', sortDesc = true, open = { app: true, editor: true, abas: false };
  var htDefs = [['md', 'ideias.md', 'Markdown · preview · Ctrl+E troca a visão'], ['csv', 'vendas.csv', ''], ['json', 'config.json', 'JSON · árvore ao lado do código']];
  var base = [['Ana Souza', 'Curitiba', 1240], ['Bruno Lima', 'Ponta Grossa', 380], ['Carla Dias', 'Londrina', 2915], ['Diego Rocha', 'Maringá', 760], ['Elisa Prado', 'Cascavel', 1580], ['Fábio Nunes', 'Curitiba', 495]];
  var brl = function (n) { return n.toLocaleString('pt-BR', { minimumFractionDigits: 2 }); };

  var MD = '<div class="md vin" aria-label="Exemplo: preview de um arquivo Markdown">' +
    '<p class="mdh s1">Ideias da semana</p>' +
    '<ul class="chk"><li class="s2"><span class="box on" aria-hidden="true"></span><span style="text-decoration: line-through; color: #6b6f7d;">testar o preview de tabela</span></li>' +
    '<li class="s3"><span class="box" aria-hidden="true"></span>abrir o log de 300 MB do servidor sem travar</li></ul>' +
    '<p class="s4" style="font-size: 14px; line-height: 22px; color: #a3a7b5; margin: 14px 0 0;">Meta da semana: <span style="color: #f4f4f1; font-family: \'Times New Roman\', serif; font-style: italic; font-size: 16px;">Σ horas ≥ 12</span></p>' +
    '<div class="mdt s5"><div class="mr hd"><span>dia</span><span>horas</span><span>tarefa</span></div>' +
    '<div class="mr"><span>seg</span><span class="mono">4</span><span>preview</span></div>' +
    '<div class="mr"><span>ter</span><span class="mono">6</span><span>tabela</span></div>' +
    '<div class="mr edit"><span>qua</span><span class="mono">3<span class="cursor" aria-hidden="true"></span></span><span>log</span></div></div></div>';

  function csvView() {
    var sorted = base.slice().sort(function (a, b) { return sortDesc ? b[2] - a[2] : a[2] - b[2]; });
    var h = '<div class="csv vin" aria-label="Exemplo: CSV aberto como tabela"><div class="cr ch"><span>#</span><span>cliente</span><span>cidade</span>' +
      '<button class="sortb" id="sortb" aria-label="Ordenar por valor">valor <span class="mono" style="color: #c8f25a;">' + (sortDesc ? '▾' : '▴') + '</span></button></div>';
    sorted.forEach(function (r, i) {
      h += '<div class="cr"><span class="mono" style="color: #4a4e5c;">' + (i + 1) + '</span><span>' + esc(r[0]) + '</span><span style="color: #a3a7b5;">' + esc(r[1]) + '</span><span class="mono sel">' + brl(r[2]) + '</span></div>';
    });
    return h + '</div>';
  }

  function jsonView() {
    var code = '<div class="jcode mono"><span class="k2">{</span><br>&nbsp;&nbsp;<span class="k1">"app"</span>: {<br>&nbsp;&nbsp;&nbsp;&nbsp;<span class="k1">"nome"</span>: <span class="k3">"fullpad"</span>,<br>&nbsp;&nbsp;&nbsp;&nbsp;<span class="k1">"janelas"</span>: 2<br>&nbsp;&nbsp;},<br>&nbsp;&nbsp;<span class="k1">"editor"</span>: {<br>&nbsp;&nbsp;&nbsp;&nbsp;<span class="k1">"tema"</span>: <span class="k3">"escuro"</span>,<br>&nbsp;&nbsp;&nbsp;&nbsp;<span class="k1">"fonte"</span>: 14,<br>&nbsp;&nbsp;&nbsp;&nbsp;<span class="k1">"autosave"</span>: true<br>&nbsp;&nbsp;},<br>&nbsp;&nbsp;<span class="k1">"abas"</span>: [ ... ]<br><span class="k2">}</span></div>';
    var br = function (k, meta) {
      return '<button class="tn br" data-k="' + k + '" style="padding-left: 8px;" aria-expanded="' + !!open[k] + '"><span class="tw ' + (open[k] ? 'open' : '') + '" aria-hidden="true">▸</span><span class="k1">' + k + '</span><span class="tc">' + meta + '</span></button>';
    };
    var lf = function (k, v, vc) {
      return '<div class="tn" style="padding-left: 24px;"><span class="tw" aria-hidden="true"></span><span class="k1">' + k + ':</span><span class="' + vc + '">' + esc(v) + '</span></div>';
    };
    var t = br('app', '2 chaves');
    if (open.app) t += lf('nome', '"fullpad"', 'vs') + lf('janelas', '2', 'vn');
    t += br('editor', '3 chaves');
    if (open.editor) t += lf('tema', '"escuro"', 'vs') + lf('fonte', '14', 'vn') + lf('autosave', 'true', 'vb');
    t += br('abas', '3 itens');
    if (open.abas) t += lf('0', '"ideias.md"', 'vs') + lf('1', '"vendas.csv"', 'vs') + lf('2', '"config.json"', 'vs');
    return '<div class="jsn vin" aria-label="Exemplo: JSON com árvore ao lado do código">' + code + '<div class="jtree" role="tree" aria-label="Árvore do JSON">' + t + '</div></div>';
  }

  function renderHero(full) {
    var tot = base.reduce(function (s, r) { return s + r[2]; }, 0);
    $('htabs').innerHTML = htDefs.map(function (h) {
      return '<button class="tab' + (ht === h[0] ? ' on' : '') + '" role="tab" aria-selected="' + (ht === h[0]) + '" data-v="' + h[0] + '"><span class="sdot" aria-hidden="true"></span>' + h[1] + '</button>';
    }).join('');
    $('hstat').textContent = ht === 'csv' ? 'CSV · coluna valor: 6 células · soma ' + brl(tot) + ' · média ' + brl(tot / 6) : (ht === 'md' ? htDefs[0][2] : htDefs[2][2]);
    if (full) $('hview').innerHTML = ht === 'md' ? MD : (ht === 'csv' ? csvView() : jsonView());
  }
  $('htabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-v]');
    if (!b || b.dataset.v === ht) return;
    ht = b.dataset.v; renderHero(true);
  });
  $('hview').addEventListener('click', function (e) {
    if (e.target.closest('#sortb')) { sortDesc = !sortDesc; renderHero(true); return; }
    var n = e.target.closest('.tn.br');
    if (n) { open[n.dataset.k] = !open[n.dataset.k]; renderHero(true); }
  });
  renderHero(true);

  /* ---------- formatos ---------- */
  var vidHtml = function (n, alt, auto) {
    return '<video muted loop playsinline preload="' + (auto ? 'auto' : 'none') + '" poster="img/' + n + '.webp" role="img" aria-label="' + esc(alt) + '"' + (auto ? ' autoplay' : '') + '>' +
      '<source src="img/' + n + '.mp4" type="video/mp4"><source src="img/' + n + '.webm" type="video/webm"></video>';
  };
  var fmts = [
    { name: 'Markdown', ext: '.md', file: 'leia-me.md', img: 'markdown', alt: 'Markdown com live preview, tabela, equação, diagrama Mermaid e a barra de formatação', desc: 'Preview que você edita direto, com tabela, equação, Mermaid e barra de formatação.', cap: 'Markdown: preview editável, tabela em grade, KaTeX e Mermaid no mesmo arquivo.' },
    { name: 'CSV e TSV', ext: '.csv', file: 'vendas.csv', img: 'csv', alt: 'CSV como tabela: ordenar, filtrar, selecionar com estatísticas e ver o código', desc: 'Tabela com ordenação, filtro, estatísticas da seleção e edição de células.', cap: 'CSV: selecione uma coluna e veja soma e média sem abrir planilha.' },
    { name: 'JSON, YAML, TOML', ext: '.json', file: 'config.json', img: 'dados', alt: 'JSON, YAML e TOML em árvore ao lado do código', desc: 'Árvore ao lado do código, para achar a chave sem contar chaves.', cap: 'JSON, YAML e TOML: a árvore acompanha o código.' },
    { name: 'DBML', ext: '.dbml', file: 'banco.dbml', img: 'dbml', alt: 'Diagrama DBML ao lado do código, com zoom e arrastar', desc: 'O diagrama do banco ao lado do código, com zoom e arrastar.', cap: 'DBML: tabelas e relações desenhadas, exportáveis em SVG ou PNG.' },
    { name: 'Mermaid', ext: '.mmd', file: 'fluxo.mmd', img: 'mermaid', alt: 'Diagrama Mermaid ao lado do código', desc: 'O diagrama aparece enquanto você escreve, e exporta em SVG ou PNG.', cap: 'Mermaid: o diagrama ligado ao trecho de código que o gerou.' },
    { name: 'LaTeX', ext: '.tex', file: 'artigo.tex', img: 'latex', alt: 'Equações de um arquivo .tex, uma por cartão', desc: 'As equações do arquivo, uma por cartão. Ele mostra, não compila.', cap: 'LaTeX: cada equação do arquivo num cartão próprio.' },
    { name: 'PDF', ext: '.pdf', file: 'manual.pdf', img: 'pdf', alt: 'PDF: zoom e busca no documento', desc: 'Leitor com busca, zoom e copiar como citação. Nunca grava no arquivo.', cap: 'PDF: busca, zoom e copiar como citação.' },
    { name: 'EPUB', ext: '.epub', file: 'livro.epub', img: 'epub', alt: 'EPUB: sumário, capítulos e busca', desc: 'Sumário, capítulos e busca no livro inteiro.', cap: 'EPUB: sumário, capítulos e busca.' },
    { name: 'Código', ext: '.rs .ts', file: 'main.rs', img: 'codigo', alt: 'Destaque de sintaxe de várias linguagens', desc: 'Destaque de sintaxe para várias linguagens.', cap: 'Código: destaque de sintaxe para as linguagens do dia a dia.' }
  ];
  var cur = 0, manual = false;
  function renderFmts() {
    $('fmtlist').innerHTML = fmts.map(function (f, i) {
      var on = i === cur;
      return '<button class="fbtn' + (on ? ' on' : '') + '" role="tab" aria-selected="' + on + '" data-i="' + i + '"><span class="nm">' + f.name + '<span class="ext">' + f.ext + '</span></span><span class="ds">' + f.desc + '</span>' +
        (on ? '<span class="prog' + (manual ? ' stop' : '') + '" aria-hidden="true"><i></i></span>' : '') + '</button>';
    }).join('');
    var f = fmts[cur];
    $('curfile').textContent = f.file;
    $('curcap').textContent = f.cap;
    $('shot').innerHTML = '<div class="in">' + vidHtml(f.img, f.alt, true) + '</div>';
    var v = $('shot').querySelector('video'); v.muted = true; var p = v.play(); if (p && p.catch) p.catch(function () {});
  }
  $('fmtlist').addEventListener('click', function (e) {
    var b = e.target.closest('[data-i]');
    if (!b) return;
    cur = +b.dataset.i; manual = true; renderFmts();
  });
  renderFmts();
  setInterval(function () { if (!manual) { cur = (cur + 1) % fmts.length; renderFmts(); } }, 5200);

  /* ---------- números de linha que correm ---------- */
  var lines = [];
  for (var i = 0; i < 2; i++) for (var n = 2999980; n < 3000000; n++) lines.push('<span>' + n.toLocaleString('pt-BR') + '</span>');
  $('rushlines').innerHTML = lines.join('');

  /* ---------- paleta de comandos ---------- */
  var allCmds = [
    ['Salvar todas as abas', 'Ctrl+Alt+S'], ['Reabrir aba fechada', 'Ctrl+Shift+T'], ['Histórico de abas', 'Ctrl+Shift+H'],
    ['Dividir painel', 'Ctrl+\\'], ['Dividir painel na vertical', 'Ctrl+Shift+\\'], ['Ir para a linha', 'Ctrl+G'],
    ['Buscar no arquivo', 'Ctrl+F'], ['Buscar em todas as abas', 'Ctrl+Shift+F'], ['Trocar visão do Markdown', 'Ctrl+E'],
    ['Recarregar do disco', 'F5'], ['Exportar como PDF', ''], ['Exportar como HTML', ''], ['Copiar como HTML', ''],
    ['Tema claro', ''], ['Tema escuro', ''], ['Nova janela', '']
  ];
  var norm = function (s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  function renderCmds() {
    var q = norm($('palq').value.trim());
    var fuzzy = function (t) { var j = 0, m = norm(t); for (var i = 0; i < m.length && j < q.length; i++) if (m[i] === q[j]) j++; return j === q.length; };
    var res = allCmds.filter(function (c) { return !q || fuzzy(c[0]); }).slice(0, 7);
    $('cmdlist').innerHTML = res.map(function (c) { return '<li><span class="cm">' + esc(c[0]) + '</span><span class="sc">' + esc(c[1]) + '</span></li>'; }).join('');
    $('nocmd').hidden = res.length > 0;
  }
  $('palq').addEventListener('input', renderCmds);
  renderCmds();

  /* ---------- atalhos ---------- */
  var keys = [
    ['Paleta de comandos', 'Ctrl+P'], ['Busca global', 'Ctrl+Shift+F'], ['Reabrir aba', 'Ctrl+Shift+T'],
    ['Histórico de abas', 'Ctrl+Shift+H'], ['Salvar todas', 'Ctrl+Alt+S'], ['Ir para a linha', 'Ctrl+G'],
    ['Visões do Markdown', 'Ctrl+E'], ['Negrito, itálico, link', 'Ctrl+B I K'], ['Dividir painel', 'Ctrl+\\'],
    ['Buscar', 'Ctrl+F'], ['Desfazer, refazer', 'Ctrl+Z Y'], ['Recarregar do disco', 'F5']
  ];
  $('keys').innerHTML = keys.map(function (k) { return '<div class="key"><span>' + k[0] + '</span><kbd>' + k[1] + '</kbd></div>'; }).join('');
  /* ---------- vídeos: só tocam enquanto estão na tela ---------- */
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting) { v.muted = true; var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        else v.pause();
      });
    }, { rootMargin: '150px 0px', threshold: 0.2 });
    document.querySelectorAll('main video[preload="none"]').forEach(function (v) { io.observe(v); });
  }

})();

/* ---------- baixar: arquivo direto da última versão, pelo sistema de quem visita ----------
   IIFE próprio: um erro nas animações acima não impede a troca dos botões. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var REL_PAGE = 'https://github.com/Brennon-Oliveira/fullpad-releases/releases/latest';
  var REL_API = 'https://api.github.com/repos/Brennon-Oliveira/fullpad-releases/releases/latest';
  var REL_DL = 'https://github.com/Brennon-Oliveira/fullpad-releases/releases/download/';
  var REL_KEY = 'fullpad-release-v1', REL_TTL = 30 * 60 * 1000, REL_FAIL_TTL = 5 * 60 * 1000;
  var hero = $('dlHero'), nav = $('dlNav'), infoEl = $('dlInfo');
  if (!hero) return;

  // 'windows' | 'linux' | 'mac' | 'mobile' | '' (não sabemos: a seção "baixar" deixa escolher)
  function visitorOS() {
    var n = window.navigator || {}, ua = n.userAgent || '', d = n.userAgentData;
    var plat = (d && d.platform) || n.platform || '';
    var arm = /arm|aarch/i.test(n.platform || '');
    if ((d && d.mobile) || /Android|iPhone|iPad|iPod/i.test(plat) || /Android|iPhone|iPad|iPod|Mobi|Windows Phone/i.test(ua)) return 'mobile';
    // Android no modo "versão para computador": o user agent diz X11/Linux, mas a plataforma é ARM e a tela é de toque
    if (arm && n.maxTouchPoints > 0 && /Linux/i.test(ua)) return 'mobile';
    if (/Mac/i.test(plat) || /Macintosh|Mac OS X/i.test(ua)) return n.maxTouchPoints > 1 ? 'mobile' : 'mac';
    if (/Win/i.test(plat) || /Windows/i.test(ua)) return 'windows';
    if (/CrOS/i.test(ua)) return '';
    // os pacotes são só x86_64: Linux em ARM (Raspberry Pi) fica como desconhecido
    if ((/Linux/i.test(plat) || /Linux/i.test(ua)) && !arm) return 'linux';
    return '';
  }

  var okUrl = function (u) { return typeof u === 'string' && u.indexOf(REL_DL) === 0 ? u : ''; };

  // só aceita arquivos x86_64 do próprio repositório de releases
  function pickAssets(rel) {
    var out = { version: '' }, list = (rel && rel.assets) || [];
    if (rel && /^v?\d+(\.\d+)*$/i.test(rel.tag_name || '')) out.version = rel.tag_name.replace(/^v/i, '');
    var find = function (re) {
      for (var i = 0; i < list.length; i++) {
        var a = list[i] || {};
        if (typeof a.name === 'string' && re.test(a.name) && okUrl(a.browser_download_url)) return a.browser_download_url;
      }
      return '';
    };
    out.windows = find(/_x64-setup\.exe$/i);
    out.appimage = find(/_(amd64|x86_64)\.AppImage$/i);
    out.deb = find(/_amd64\.deb$/i);
    return out;
  }

  // falha (limite de 60 chamadas por hora sem login, rede) fica guardada 5 min, para não gastar outra chamada a cada recarga
  var save = function (v) { try { sessionStorage.setItem(REL_KEY, JSON.stringify(v)); } catch (e) {} };

  function loadRelease(done) {
    try {
      var c = JSON.parse(sessionStorage.getItem(REL_KEY) || 'null');
      if (c && c.at && c.fail && Date.now() - c.at < REL_FAIL_TTL) return done(null);
      if (c && c.at && Date.now() - c.at < REL_TTL && c.rel) {
        var r = c.rel;
        return done({ version: /^[\d.]+$/.test(r.version || '') ? r.version : '', windows: okUrl(r.windows), appimage: okUrl(r.appimage), deb: okUrl(r.deb) });
      }
    } catch (e) {}
    if (!window.fetch) return done(null);
    fetch(REL_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var rel = pickAssets(j);
        // release sem nenhum dos arquivos: não guarda, para pegar logo quando eles subirem
        if (rel.windows || rel.appimage || rel.deb) save({ at: Date.now(), rel: rel });
        done(rel);
      })
      .catch(function () { save({ at: Date.now(), fail: true }); done(null); });
  }

  var os = visitorOS(), FREE = 'grátis e de código aberto';
  var none = os === 'mac' ? 'macOS' : (os === 'mobile' ? 'celular e tablet' : '');

  // os botões do topo são criados uma vez; depois só os links mudam (não perde o foco de quem já chegou neles)
  var mk = function (txt) { var a = document.createElement('a'); a.className = 'btn btn-p'; a.href = REL_PAGE; a.textContent = txt; return a; };
  var heroBtns = {};
  hero.textContent = '';
  if (os === 'windows') hero.appendChild(heroBtns.windows = mk('Baixar para Windows'));
  else if (os === 'linux') { hero.appendChild(heroBtns.appimage = mk('Baixar AppImage')); hero.appendChild(heroBtns.deb = mk('Baixar .deb')); }
  else if (none) {
    // aria-disabled em vez de disabled: continua no Tab e o leitor de tela anuncia o aviso
    var b = document.createElement('button');
    b.className = 'btn'; b.type = 'button'; b.setAttribute('aria-disabled', 'true');
    b.textContent = 'Ainda sem suporte para ' + none;
    hero.appendChild(b);
    var warn = $('dlWarn');
    if (warn) { warn.textContent = 'O fullpad ainda não tem suporte para ' + none + '. Os arquivos abaixo são para Windows e Linux.'; warn.hidden = false; }
  } else { var a = mk('Baixar'); a.href = '#baixar'; hero.appendChild(a); }
  // no Mac e no celular, o "Baixar" do menu leva ao aviso do topo
  if (nav) nav.href = none ? '#topo' : '#baixar';

  function apply(rel) {
    rel = rel || {};
    var link = function (el, url) { if (el && url) el.href = url; };
    link($('dlWin'), rel.windows); link($('dlAppImage'), rel.appimage); link($('dlDeb'), rel.deb);
    link(heroBtns.windows, rel.windows); link(heroBtns.appimage, rel.appimage); link(heroBtns.deb, rel.deb);
    if (nav && os === 'windows' && rel.windows) nav.href = rel.windows;
    var info = os === 'windows' ? 'Windows 10 e 11 · instalador .exe' : os === 'linux' ? 'Linux x86_64 · precisa do WebKitGTK 4.1' : none ? 'Por enquanto, só Windows 10/11 e Linux' : 'Windows 10/11 e Linux';
    if (rel.version && (os === 'windows' || os === 'linux')) info += ' · versão ' + rel.version;
    if (infoEl) infoEl.textContent = none ? info : info + ' · ' + FREE;
  }
  apply(null);
  loadRelease(apply);
})();
