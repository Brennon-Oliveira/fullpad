# Site do Fullpad

Página única estática (HTML, CSS e JS puros, sem build) publicada pelo GitHub Pages.

- `index.html`, `style.css`, `script.js`: a página. Fontes Geist pelo Google Fonts.
- `img/`: um vídeo curto por recurso (`.mp4` H.264 e `.webm` VP9, mudos, em laço) e o `.webp` do primeiro quadro como poster; só tocam quando aparecem na tela (cerca de 3 MB de MP4 no total, contra 18 MB dos GIFs originais).
- `.nojekyll`: o Pages serve os arquivos como estão.

Botões de baixar (`script.js`, IIFE próprio no fim, bloco "baixar"): o sistema de quem visita sai do user agent. No Windows, o botão do topo (e o "Baixar" do menu, quando a API responde) baixa o instalador `.exe` da **última versão publicada**; no Linux aparecem dois botões, AppImage e `.deb`; no macOS e no celular o botão fica desabilitado (`aria-disabled`, continua no Tab) dizendo que ainda não há suporte, o "Baixar" do menu leva a esse aviso e a seção "baixar" ganha uma linha avisando que os arquivos são para Windows e Linux; sistema desconhecido (inclusive ChromeOS e Linux em ARM) leva à seção "baixar". Só entram arquivos x86_64 (`_x64-setup.exe`, `_amd64.AppImage`, `_amd64.deb`). Os links vêm da API do GitHub (`releases/latest` de `Brennon-Oliveira/fullpad-releases`, que ignora rascunhos e pré-lançamentos), guardados 30 min no `sessionStorage` (conferidos de novo ao ler; uma falha da API fica guardada 5 min) por causa do limite de 60 chamadas por hora sem login; só valem arquivos de `…/fullpad-releases/releases/download/`. Se a API falhar ou faltar o arquivo, o link continua indo para a página da versão no GitHub. Nada de versão fixa no código. "Ver outras versões" leva à lista de releases (`fullpad-releases/releases`) (lá ficam o `.rpm`, o pacote do Arch e as versões anteriores).

Testar local: `python3 -m http.server -d site 8000`.

Publicar: o workflow `.github/workflows/pages.yml` envia a pasta `site` a cada push na `main` que a toque (Settings > Pages > Source: GitHub Actions).

SEO e compartilhamento (no `<head>` do `index.html`): título, descrição, canonical, Open Graph, Twitter Card e JSON-LD (`SoftwareApplication`) usam a URL `https://fullpad.branaos.com.br/` (a mesma está em `robots.txt`, `sitemap.xml` e `CNAME`). A imagem de compartilhamento é `og-image.png` (1200×630) e os ícones saem de `crates/app/icons/fullpad.svg`.
