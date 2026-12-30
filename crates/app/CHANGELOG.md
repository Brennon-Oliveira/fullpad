# Histórico de versões

Uma seção por versão, da mais nova para a mais antiga. A skill `gerar-versao` acrescenta a versão nova no topo; o app embute este arquivo (Ajuda > "Histórico de versões…"). As versões até a 2.0.0 foram reconstruídas das mensagens das tags.

## 4.15.0 · 2026-12-30

### Novidades

- Abrir arquivos pelo terminal: depois de instalar, `fullpad arquivo.md` abre o arquivo no Fullpad (se ele já estiver aberto, usa a mesma janela). É uma opção do instalador no Windows, marcada por padrão: ela adiciona o Fullpad ao PATH do seu usuário, e vale em terminais abertos depois da instalação.

## 4.14.0 · 2026-12-26

### Novidades

- "Abrir com Fullpad" no botão direito de qualquer arquivo, como o "Abrir com Code". No Windows 11 ele fica em "Mostrar mais opções". É uma opção do instalador, marcada por padrão, e some ao desinstalar.

## 4.13.0 · 2026-12-25

### Novidades

- Blocos de código no Markdown ganharam um botão de copiar: passe o mouse sobre o bloco e clique no ícone no canto de cima. Copia só o código, sem as crases.
- O código em linha também tem o botão: ele aparece acima do trecho ao passar o mouse.

## 4.12.0 · 2026-12-22

### Novidades

- Renomeie o arquivo direto pela aba: botão direito > "Renomear…". Nunca sobrescreve outro arquivo.
- Um destaque na tela mostra onde fica o renomear a quem ainda não conhece.

### Melhorias

- O aviso de versão nova não aparece mais no meio da tela: surge o botão "Atualizar para X" na barra de menus, e você atualiza quando quiser.

### Correções

- Os botões da barra de menus não quebram mais o texto em janelas estreitas.

## 4.11.0 · 2026-12-13

### Novidades

- **O Ctrl+Z continua depois de fechar o Fullpad**: cada aba pode reabrir com o desfazer e o refazer de onde você parou, até 100 passos. Liga e desliga em Editar > "Lembrar o desfazer ao fechar"; desligar apaga o histórico guardado.
- **Aviso de novidade**: ao abrir, o Fullpad apresenta o recurso e pergunta se você quer usar. "Agora não" deixa para depois e ele volta a perguntar na 3ª abertura seguinte.

## 4.10.0 · 2026-12-11

### Melhorias

- As versões agora são compiladas e publicadas automaticamente, e só saem depois de passar por todos os testes, no Windows e no Linux.

## 4.9.0 · 2026-12-09

### Novidades

- **Planilhas**: arquivos XLSX, XLSM, XLS (Excel) e ODS (LibreOffice) abrem numa aba só de leitura, com as abas da planilha embaixo, ordenar, filtrar, estatísticas e copiar. As fórmulas mostram o valor salvo no arquivo, sem recalcular, e o arquivo nunca é alterado.
- **Exportar aba como CSV**: cada aba da planilha pode ser salva em CSV (UTF-8 com BOM, para o Excel mostrar os acentos certos).
- **Abrir com**: o instalador do Windows associa as extensões de planilha ao Fullpad.

## 4.8.0 · 2026-12-08

### Novidades

- **Imagens**: arquivos PNG, JPEG, GIF, WebP, BMP, ICO e AVIF abrem numa aba só de leitura, com zoom, arrastar e "Copiar imagem".
- **Ver HTML e SVG**: o resultado aparece ao lado do código. A visão é segura e por isso mais limitada: no HTML não rodam scripts e nada é buscado na internet.
- **Bug ou sugestão**: o botão novo, à direita da barra de menus, abre no navegador um formulário para relatar um problema ou pedir um recurso, já com a versão preenchida.

### Correções

- Segurança: uma imagem apontando para um caminho de rede, escrita num markdown ou JSON, não é mais carregada, pois o Windows poderia entregar sua credencial a esse servidor.
- Segurança: um livro EPUB malformado não consegue mais inserir conteúdo próprio por meio do estilo do capítulo.

## 4.7.1 · 2026-12-04

### Novidades

- **Abrir documentos**: arquivos DOCX, ODT e OTT abrem numa aba só de leitura, com sumário, zoom, busca, citação e a posição lembrada. Um `.wps` que por dentro é um DOCX também abre; os `.wps` binários mostram um aviso.
- **Páginas**: nos documentos há miniaturas na lateral e dá para ir a uma página com Ctrl+G ou clicando nela na barra de status. A divisão das páginas é aproximada e pode diferir da do programa de origem.
- **Exportar entre formatos**: markdown, DOCX, ODT e OTT se convertem entre si pelo menu **Exportar**, e o aviso de conclusão tem o botão **Abrir**. Vão texto, títulos, listas, tabelas, imagens e links; cores, fontes, margens, cabeçalhos e páginas não vão.

## 4.6.0 · 2026-12-03

### Novidades

- **Referência DBMLX para IA**: num arquivo DBML, o menu **DBML > "Referência DBMLX (para IA)"** abre uma nota com o guia da linguagem (sintaxe, extensões do DBMLX e o que o Fullpad aceita), pronta para copiar para um agente de IA ou salvar como `.md`.

### Correções

- A barra de localizar não fica mais por cima dos menus e das janelinhas do app.

## 4.5.0 · 2026-12-02

### Novidades

- **Copiar o arquivo da aba**: o botão direito na aba ganha o submenu **Copiar** — "Copiar caminho", "Copiar nome" e "Copiar arquivo", que põe o arquivo na área de transferência como um Ctrl+C no Explorer, pronto para colar numa pasta, num chat ou num e-mail.
- **Mostrar no Explorer**: também no botão direito da aba, abre a pasta do arquivo com ele já selecionado. As duas novidades valem também para abas de PDF e EPUB; em notas sem arquivo, os itens ficam desabilitados.

## 4.4.1 · 2026-11-21

### Novidades

- **Diagrama DBML mais compacto**: o posicionamento automático agrupa as tabelas em blocos (grupos e famílias ligadas) e os empacota numa proporção próxima de 3 por 2, em vez de uma coluna enorme.
- **Destaque ao passar o mouse**: no cabeçalho de uma tabela, acendem as relações dela e o resto esmaece. Numa coluna, acende só a ligação daquela coluna, as duas colunas das pontas e as duas tabelas.
- **Alfinete em tabelas e enums**: fixa o destaque (mais forte que o do mouse) para acompanhar várias tabelas ao mesmo tempo.
- **Zoom na tabela**: clicar no cabeçalho aproxima a vista dela com animação. Clicar numa moldura de grupo destaca as tabelas e as ligações dele; clicar no fundo desmarca.
- **O código acompanha o "Ver"**: ao ver só um arquivo incluído, o código dele aparece na mesma aba, só para leitura, com um botão para voltar. Ctrl+clique no `!include` troca a visão sem abrir outra aba.

### Correções

- Destaque das relações também funciona em tabelas vindas de arquivos incluídos.
- Trocar de aba não redesenha mais o diagrama com o texto da aba anterior.
- Ao trocar o que se vê em "Ver", o diagrama enquadra o que passou a aparecer.

## 4.4.0 · 2026-11-19

### Novidades

- **Colar imagem no markdown**: copie um print (ou uma imagem de um site), use Ctrl+V e a imagem entra no texto. O arquivo é guardado numa pasta `imagens/` ao lado do seu arquivo (numa nota solta, na pasta de dados do Fullpad) e um Ctrl+Z desfaz a colagem. Colar a mesma imagem de novo reaproveita o arquivo, sem duplicar.
- **Arrastar imagem para o editor**: solte um arquivo de imagem do Explorer sobre um markdown e ela entra no ponto onde caiu. Enquanto arrasta, o aviso mostra a linha, a pasta e se a imagem já existe.
- **Imagens aparecem no markdown**: no texto e no painel renderizado, inclusive com caminho relativo ao arquivo. Um giro aparece enquanto carregam. Ao passar o mouse há botões para **copiar** a imagem e para **remover** do texto (o arquivo fica no disco); o botão direito tem as mesmas ações.
- **Exportar leva as imagens**: HTML, PDF e "copiar como HTML" embutem as imagens do arquivo, e o HTML continua funcionando em qualquer lugar.
- **Menu Ajuda**: mostra a versão instalada no fim e ganhou "Código-fonte no GitHub" e "Outras versões".

## 4.3.0 · 2026-11-19

### Novidades

- **CSV pergunta o separador quando não consegue descobrir**: o arquivo abre no código e uma faixa em cima oferece vírgula, ponto e vírgula, tab, barra vertical ou um caractere à sua escolha (por exemplo `+`). Ao escolher, a tabela abre. A escolha fica lembrada para aquele arquivo: fechou e abriu de novo, já vem certo.
- **DBMLX com `!include`**: esquemas divididos em vários arquivos agora abrem. As tabelas e as relações entre os arquivos aparecem no mesmo diagrama, e um erro dentro de um arquivo incluído aparece na linha do `!include`. As anotações de migração (`[add]`, `[drop]`, `[modify: …]`) e o `DiagramView` também são aceitos, e renomear não apaga nenhuma delas.
- **Ctrl+clique no `!include` abre o arquivo**: o caminho vira link. O arquivo aberto mostra uma faixa "← Voltar para" o arquivo principal e entende as relações com os outros arquivos, sem dar erro de tabela que não existe.
- **Escolher o que ver no diagrama**: o botão "Ver" mostra tudo, só um arquivo ou só um grupo de tabelas. O que fica de fora não é desenhado, e as tabelas que ficam mostram "↗ N ext." com quantas relações externas têm.

### Correções

- Arquivos DBMLX com `!include` não dão mais o erro "Expect an identifier".
- CSV muito grande: a pergunta do separador não aparece mais antes de carregar, e a tabela deixa de ficar em branco depois de carregar.

## 4.2.0 · 2026-11-17

### Novidades

- **Tabelas no Markdown**: as tabelas (`| a | b |`) agora aparecem como tabela de verdade, no próprio texto, no painel renderizado e na exportação. Passou o cursor por cima, o código aparece para editar.
- **Edição direto na tabela**: clique numa célula e digite. Enter grava e desce, Tab anda para a próxima (na última, abre uma linha nova), as setas passam à célula vizinha e Shift+Enter quebra a linha dentro da célula. A tabela é reescrita sempre alinhada no texto, e Ctrl+Z desfaz cada edição.
- **Botões + ao passar o mouse**: na borda direita para adicionar uma coluna, embaixo para adicionar uma linha, e entre linhas e colunas para inserir no meio.
- **Botão direito na tabela**: inserir e apagar linha e coluna, mover coluna, alinhar (esquerda, centro, direita) e copiar a tabela como CSV.
- **Colar CSV, TSV ou planilha vira tabela**: texto copiado do Excel ou de um CSV vira uma tabela do Markdown ao colar (Ctrl+Shift+V cola como texto, Ctrl+Z desfaz). Colar uma grade dentro de uma célula preenche as células vizinhas. No menu Markdown há também "Inserir tabela" e "Colar CSV/TSV como tabela", e "Tabela" na barra de formatação.

## 4.1.0 · 2026-11-17

### Novidades

- **Arquivos gigantes**: arquivos de texto acima de 20 MB (um CSV de 15 GB, um log de centenas de MB, Markdown, JSON...) abrem sem ser lidos por inteiro. Dá para rolar pelo arquivo todo, ir a qualquer linha (Ctrl+G), buscar no disco (Ctrl+F) e editar, sem travar o app nem gastar a memória da máquina.
- **Abrir não carrega**: a aba de um arquivo grande mostra o nome e o tamanho, e o arquivo só é lido quando você clica em **Carregar arquivo** (reabrir o Fullpad não lê arquivos de GB). **Abrir direto na linha** pergunta o número da linha e vai direto para ela: a tela aparece na hora e o índice de linhas segue em segundo plano.
- **CSV gigante vira tabela editável**: a primeira coluna é a linha do arquivo, dá para editar célula por célula e a tabela rola junto com o código. Ordenar e filtrar não valem nesses arquivos.
- **Desfazer em todo o arquivo**: Ctrl+Z e Ctrl+Y valem também nos trechos que já saíram da tela: o Fullpad volta até lá, desfaz e mostra onde foi. Nada se perde ao fechar o app.
- **Salvar arquivo gigante com escolha**: trocar um valor por outro do mesmo tamanho grava no lugar, na hora. Se o tamanho mudou, uma janela explica e recomenda entre **salvar com segurança** (monta o arquivo novo ao lado, só troca o original no fim, dá para cancelar e mostra o andamento) e **salvar direto** (regrava só do ponto editado em diante, sem espaço extra e sem proteção contra queda).

### Correções

- Na tabela do CSV, editar uma célula logo depois de outra edição agora espera a tabela atualizar, em vez de recusar com "A tabela está atualizando; tente de novo".

## 4.0.0 · 2026-11-16

### Novidades

- **Fullpad para Linux**: agora há pacotes **AppImage**, **.deb** e **.rpm**, com as mesmas funções do Windows: abas arrastáveis entre janelas, notas rápidas (post-it), manter no topo, leitores de PDF e EPUB, diagramas e tudo o mais. O app se atualiza sozinho também no Linux e aparece em "Abrir com" nos arquivos de texto. Em sessões Wayland ele roda via XWayland, para o posicionamento de janelas e o atalho global Ctrl+Alt+N funcionarem.
- **Nota no enum do DBML**: `Note: '…'` (ou `Note { … }`) no corpo de um enum deixa de ser erro. O diagrama mostra o ícone de documento no cabeçalho do enum, e passar o mouse sobre ele exibe o texto.

## 3.1.3 · 2026-11-16

### Novidades

- **Tema escolhido por você**: Visualizar > Tema tem Claro, Escuro e Sistema. O padrão agora é o **escuro**, mesmo que o sistema esteja no claro, e a escolha é lembrada e vale para todas as janelas.

## 3.1.2 · 2026-11-15

### Novidades

- **"Somente diagrama"** no menu de visão dos arquivos DBML e Mermaid (Visualizar e botão "Visão" da barra de status): o editor some e o diagrama ocupa o painel inteiro. O código continua lá, escondido, com o texto e o histórico de desfazer.

## 3.1.1 · 2026-11-15

### Novidades

- **Notas no diagrama DBML**: tabela ou coluna com nota ganha um ícone de documento. Passe o mouse para ler a nota (com as quebras de linha) e clique no ícone para editá-la numa caixa de várias linhas; Ctrl+Enter salva e deixar vazio tira a nota. O botão direito no nome da tabela também tem "Nota…".
- **Caixa "Editar" na barra de status** (ao lado da visão, em DBML e DBMLX): desmarcada, o diagrama fica só para ver, sem arrastar tabelas e grupos, renomear, editar colunas ou notas. O código continua editável. Vem marcada por padrão e a escolha é lembrada.

## 3.1.0 · 2026-11-15

### Novidades

- **Notas adesivas (post-its)**: janelas pequenas, sem moldura e sempre no topo para anotar rápido. Abra pelo atalho global **Ctrl+Alt+N** (vale com o Fullpad aberto, mesmo minimizado) ou por Arquivo > "Nova nota rápida". Cada nota nasce ao lado das outras, sem cobri-las, e posição, tamanho e "no topo" são lembrados. O alfinete da barra amarela fixa e solta do topo; Esc ou o × fecham e a nota volta para a janela principal como aba.
- **Enviar uma aba para nota adesiva**: botão direito na aba > "Enviar para nota adesiva". Em Visualizar > "Notas adesivas" há também "Trazer todas para o topo".
- **Manter janela no topo** (Visualizar e menu da aba) para qualquer janela, lembrado ao reabrir.
- **Diagrama DBML editável** (arquivos `.dbmlx`): arraste tabelas e grupos pelo diagrama e as posições e o enquadramento ficam guardados num arquivo ao lado, no formato da extensão dbmlx do VS Code. O botão "Ver layout" mostra e edita esse JSON, e as alterações só valem ao salvar.
- **Renomear no DBML** (F2 ou duplo clique no nome no diagrama): tabela (também como `esquema.tabela`), coluna, enum, valor e grupo, trocando também todos os usos.
- **Editar a coluna pelo diagrama** (botão direito): tipo, chave primária, não nulo, único e nota.

### Melhorias

- Clicar numa tabela, coluna, enum ou grupo do diagrama leva o código até a declaração, e o duplo clique deixa de mudar o zoom.

## 3.0.0 · 2026-11-11

### Novidades

- **O Fullpad agora é código aberto**, sob a licença MIT: qualquer pessoa pode ver o código, usar, modificar e contribuir.

### Melhorias

- O instalador agora traz a licença do Fullpad e os avisos de licença das bibliotecas que ele usa, na pasta de instalação.

## 2.1.0 · 2026-11-04

### Novidades

- **Equações (LaTeX)** no markdown: `$...$` e `$$...$$` aparecem desenhadas, e com o cursor dentro vê-se o código. Valem também no painel renderizado e na exportação (HTML, PDF e copiar como HTML). Na barra de formatação há o botão **√x** (Ctrl+Shift+M).
- **Arquivos `.tex`**: abrem com destaque de sintaxe e, ao lado do código, as equações soltas do arquivo, uma por cartão (passe o mouse para ver o trecho, clique para ir até ele).
- **Diagramas Mermaid**: um bloco ` ```mermaid ` vira o diagrama no markdown e na exportação. Arquivos `.mmd` e `.mermaid` abrem com o diagrama ao lado do código, com zoom, arrastar, exportar em SVG e o erro de sintaxe numa faixa.
- **Histórico de versões** (Ajuda): o changelog completo do app. Depois de atualizar pulando versões, a nota mostra tudo o que entrou desde a sua.
- **Busca no sumário lateral**: a lupa do sumário fixa a lista e filtra só os títulos dela.

### Correções

- **Arquivo alterado fora do Fullpad**: o app percebe a mudança. Sem edições suas, a aba recarrega sozinha (Ctrl+Z volta); com edições, uma faixa pergunta se recarrega ou mantém o seu. Salvar não grava mais por cima de uma mudança externa sem perguntar. Novo: Arquivo > "Recarregar do disco" (F5 ou Ctrl+R).
- A nota de versão não aceita mais edição.

## 2.0.0 · 2026-11-04

### Novidades

- **Ctrl+P**: busca arquivos pelo nome entre as abas abertas, as fechadas e as abertas recentemente. Digite `:42` (ou Ctrl+G) para ir a uma linha, `arquivo:42` para abrir já na linha, `@` para pular para um título e `>` (Ctrl+Shift+P) para os comandos.
- **Barra de formatação** no markdown: ao selecionar um texto aparece uma barra com tipo de bloco, negrito, itálico, tachado, código, link e limpar formatação (Ctrl+B, Ctrl+I, Ctrl+K).
- **Sumário lateral**: barrinhas na borda que mostram os títulos ao passar o mouse, ou fixo ao lado do arquivo (Visualizar > Sumário, à esquerda ou à direita).
- **Buscar em todas as abas** (Ctrl+Shift+F), com substituir em todas, e um localizar e substituir novo, com contador de resultados.
- **YAML e TOML** abrem com árvore ao lado do código, como o JSON, e mostram o erro de sintaxe.
- **Mais linguagens coloridas** nos arquivos de texto (C, Java, Go, Ruby, Lua, XML, Dockerfile e outras), com o seletor "Lang" na barra de status.
- **Abas**: fixar, fechar outras, todas ou só as salvas, salvar todos, fechar com o botão do meio e rolar a barra com a roda do mouse.

### Correções

- No markdown renderizado, o clique agora cai na linha certa.

## 1.1.0 · 2026-11-03

- **Tabela para CSV e TSV**: abra arquivos `.csv` e `.tsv` como uma tabela editável. Você escolhe entre só a tabela (padrão), só o código ou os dois lado a lado. O texto do arquivo continua sendo a única fonte: editar uma célula muda só os caracteres dela.
- **Editar na tabela**: duplo clique, F2 ou digitar. Dá para colar um bloco de células de qualquer formato (inclusive do Excel), renomear colunas, inserir, apagar e mover linhas e colunas, e ordenar o arquivo de verdade. Tudo desfaz com Ctrl+Z.
- **Separador automático**: o app descobre se o arquivo usa vírgula, ponto e vírgula, tab ou barra vertical, e você pode escolher na mão (a escolha nunca é trocada depois). O separador decimal é o ponto, ou a vírgula se você preferir.
- **Ordenar, filtrar e somar**: clique no cabeçalho para ordenar, filtre pela caixa acima da tabela e veja soma, média, mínimo, máximo e contagem no rodapé. Colunas coloridas também no modo código.
- **Números de linha no código**: uma margem à parte mostra o número de cada linha em qualquer tipo de arquivo. Visualizar > "Números de linha" liga e desliga.

- A tabela lê o arquivo por faixas e abre arquivos de dezenas de MB; acima de 50 milhões de caracteres uma faixa avisa que só o código está disponível.

## 1.0.0 · 2026-11-03

- **Leitor de PDF**: abra PDFs dentro do Fullpad, só para ler. O arquivo só é lido quando você clica em "Carregar", então abrir continua instantâneo. Tem texto selecionável, links, zoom (Ctrl+roda e Ctrl+/-) e página X de Y.
- **Leitor de EPUB**: livros com sumário ao lado, imagens e o estilo do livro adaptado ao tema claro ou escuro, com zoom do texto.
- **Volta de onde parou**: o PDF e o EPUB reabrem na página ou no capítulo em que você estava, mesmo depois de fechar a aba ou mover o arquivo de pasta.
- **Copiar como citação**: selecione um trecho e use Ctrl+Shift+C (ou o botão direito) para copiar em markdown com o nome do livro e a página ou o capítulo, pronto para colar numa nota.
- **Busca no PDF e no EPUB** (Ctrl+F): ignora maiúsculas e acentos, mostra "3 de 17" e destaca o trecho.
- **Arraste arquivos** do Explorer para a janela do Fullpad para abri-los, com um aviso na tela.

- PDFs e EPUBs são abertos com proteção: scripts nunca rodam, e arquivos feitos para travar o programa (bombas de compressão) são recusados com um aviso. O arquivo original nunca é alterado.

## 0.6.0 · 2026-11-02

- Links clicáveis em qualquer tipo de arquivo (e no markdown renderizado): o cursor vira mão e o link ganha destaque ao passar o mouse; um clique só seleciona, duplo clique ou Ctrl+clique abre no navegador, e o botão direito oferece "Copiar link".
- Zoom de 25% a 500%: Ctrl + roda do mouse (de 5 em 5%), Ctrl+= e Ctrl+- (de 10 em 10%) e Ctrl+0 para voltar a 100%. Também está em Visualizar > Zoom e na barra de status, com lupas para diminuir e aumentar e o valor atual, que abre a lista de tamanhos prontos. O zoom fica lembrado.
- O menu "JSON" agora muda conforme o arquivo: JSON, Markdown (exportar e copiar como HTML), DBML ou Texto, cada um com as ações que fazem sentido para ele.

- O PDF exportado não mostra mais o endereço interno do app no rodapé: cada página traz o nome "Fullpad".

## 0.5.0 · 2026-11-02

- O Fullpad ganhou um ícone novo: uma folha com um cursor de texto, no azul do app. Ele aparece no executável, no instalador, na barra de tarefas e nos atalhos.

- O diálogo de atualização não repete mais o título "Novidades" no começo das notas.

## 0.4.0 · 2026-11-02

- Arquivos JSON (`.json`, `.jsonc`, `.geojson`) abrem com uma árvore ao lado do texto: listas e objetos se expandem e recolhem, e Ctrl+clique abre tudo abaixo do nó. Para JSON colado numa nota, escolha Linguagem > JSON.
- Na árvore, links abrem no navegador, cores como `#ff8800` ou `rgb(10,120,200)` ganham um quadradinho colorido e imagens (por link ou arquivo do seu computador) aparecem numa miniatura ao passar o mouse.
- Passar o mouse num item da árvore mostra a linha dele no texto, e o cursor do texto destaca o item na árvore. O caminho do item (como `$.lista[0].nome`) aparece na barra de status.
- Novo menu "JSON": formatar o documento ou a seleção (Alt+Shift+F), minificar, ordenar chaves e escolher a indentação. Também está no botão direito, no texto e em cada item da árvore, com copiar caminho, chave e valor.
- Erros de sintaxe no JSON ficam sublinhados no texto, com a mensagem ao passar o mouse, e o texto ganha cores e blocos que dobram.

- Formatar o JSON não altera números nem chaves repetidas (por exemplo, `12345678901234567890` continua igual). Se houver comentários, o Fullpad avisa em vez de apagá-los.
- Em JSONs muito grandes (mais de 300 mil itens) a árvore não é montada, mas o texto continua editável.

## 0.3.0 · 2026-11-02

- Depois de atualizar, o Fullpad abre esta nota de versão para mostrar o que mudou.
- Ajuda > "Ver nota de versão" abre a nota de novo quando quiser.
- Fechar a nota de versão não a guarda no histórico de abas fechadas.

## 0.2.1 · 2026-11-02

Versão de teste da atualização automática.
