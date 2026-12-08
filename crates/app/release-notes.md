## Novidades

- **Imagens**: arquivos PNG, JPEG, GIF, WebP, BMP, ICO e AVIF abrem numa aba só de leitura, com zoom, arrastar e "Copiar imagem".
- **Ver HTML e SVG**: o resultado aparece ao lado do código. A visão é segura e por isso mais limitada: no HTML não rodam scripts e nada é buscado na internet.
- **Bug ou sugestão**: o botão novo, à direita da barra de menus, abre no navegador um formulário para relatar um problema ou pedir um recurso, já com a versão preenchida.

## Correções

- Segurança: uma imagem apontando para um caminho de rede, escrita num markdown ou JSON, não é mais carregada, pois o Windows poderia entregar sua credencial a esse servidor.
- Segurança: um livro EPUB malformado não consegue mais inserir conteúdo próprio por meio do estilo do capítulo.
