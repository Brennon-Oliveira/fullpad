# Build de Windows após cada ajuste

O produto roda no Windows, mas o desenvolvimento acontece no WSL. **O build do dia a dia é o de desenvolvimento** ([build-dev.md](build-dev.md): `scripts/dev-windows.sh`, outro `.exe`, outra pasta de dados, ícone vermelho; convive com o app instalado), e o que está abaixo em "Como" é o build solto de **produção**, para quando for preciso conferir o binário real. Por isso, **ao terminar qualquer ajuste** (feature, correção, mudança de docs que afete o app não conta), rode `scripts/dev-windows.sh` (compila, fecha o DEV aberto e abre o novo) antes de dar a tarefa por concluída e diga no relatório final se passou ou falhou e a que horas o app DEV foi reaberto.

## Como

Na raiz do repositório:

```sh
pnpm --dir ui build
cargo xwin build --release --target x86_64-pc-windows-msvc -p fullpad --features tauri/custom-protocol
```

- Saída: `target/x86_64-pc-windows-msvc/release/fullpad.exe` (**produção**: nunca o abra por cima do instalado sem saber, ele usa os mesmos dados).
- `--features tauri/custom-protocol` é obrigatório: sem ele o `.exe` carrega o servidor de dev (`localhost:1420`) em vez do front embutido. O `cargo tauri build` injeta isso sozinho; o `cargo xwin` não.
- Isso gera só o `.exe` solto (verificação rápida). O instalador é a seção abaixo.
- Se o `cargo-xwin` falhar com "Failed to setup clang-cl symlink", o link velho em `~/.cache/cargo-xwin/clang-cl` aponta para um lugar que não existe mais: apague-o e rode de novo.
- Os avisos `LNK4099` (pdb de `libcmt`/`libvcruntime` não encontrado) são inofensivos.
- Pré-requisitos no WSL: `cargo-xwin`, alvo `x86_64-pc-windows-msvc` (`rustup target add`) e as ferramentas LLVM (`llvm`, `lld`, `clang`; o `tauri-winres` precisa de `llvm-rc`): `sudo apt-get install -y llvm lld clang`.

## Checagem automática

`scripts/check-build-windows.sh` imprime só `ok` ou `pendencia de build` (pendência = algum arquivo que entra no app, em `crates/` ou `ui/src`, é mais novo que o `fullpad.exe` **de desenvolvimento** (`target/dev/…`), ou o `.exe` não existe; não depende do git, então pega também mudança commitada sem build). Rode-o ao concluir qualquer ajuste: se disser `pendencia de build`, faça o build acima antes de dar por encerrado.

Um hook `Stop` (`.claude/settings.json`, modo `--hook` do mesmo script) faz essa checagem sozinho: com pendência, impede o agente de encerrar o turno e manda rodar `scripts/dev-windows.sh`. Ele bloqueia **uma vez** por encerramento (`stop_hook_active`), para não prender o agente num laço se o build falhar; nesse caso relate o erro, conforme as regras abaixo.

## Regras

- Falhou o build: o ajuste **não** está concluído. Conserte ou relate o erro com a saída; não pule a etapa.
- Sem as ferramentas no ambiente: diga explicitamente que o build de Windows não foi feito e por quê. Nunca declare "buildado" sem ter rodado.
- Mudanças só em `docs/` ou em arquivos que não entram no app não exigem o build.
- O `.exe` não é commitado (`target/` já é ignorado).

## Instalador (NSIS)

Configurado em `crates/app/tauri.conf.json` (`bundle`): só NSIS, instalação por usuário (`currentUser`, sem pedir administrador), em português, WebView2 baixado se faltar. A versão vem do `crates/app/Cargo.toml` (o `tauri.conf.json` não tem `version`).

A integração com o Windows **não** usa o `fileAssociations` do Tauri (ele sempre associa, grava "Open with Fullpad" em inglês e não registra `OpenWithProgids`, então o app sumia do "Abrir com" quando não era o padrão). Ela fica em:

- `crates/app/windows/installer.nsi`: cópia do template do `tauri-bundler` 2.10.4 com as linhas marcadas `FULLPAD` (inclui os ganchos depois das variáveis do Tauri, acrescenta a página e lê as escolhas no `.onInit`). **Ao atualizar o Tauri**, compare com o template novo e reaplique só essas linhas.
- `crates/app/windows/fullpad.nsh` (`installerHooks`): página "Integração com o Windows" com duas opções, as duas marcadas por padrão:
  - abrir `.md`/`.markdown`/`.dbml`/`.dbmlx` com o Fullpad por padrão (ProgIDs `Fullpad.md`/`Fullpad.dbml`, `Capabilities` + `RegisteredApplications`). O Windows não deixa um instalador passar por cima de um programa que o usuário já escolheu (`UserChoice`); nesse caso o instalador oferece abrir `ms-settings:defaultapps?registeredAppUser=Fullpad`;
  - mostrar o Fullpad em "Abrir com" nos arquivos de texto (`OpenWithProgids` numa lista de extensões e `SystemFileAssociations\text\OpenWithList`), sem mudar o padrão deles.
  - sempre junto da opção acima: `.docx`, `.odt` e `.ott` (ProgID `Fullpad.docx`) e as planilhas `.xlsx`, `.xlsm`, `.xls` e `.ods` (ProgID `Fullpad.sheet`) no "Abrir com" (`FP_EACH_READER`), nunca como padrão.
  - "Abrir com Fullpad" no botão direito de **qualquer arquivo** (`HKCU\Software\Classes\*\shell\Fullpad`, `AssocContext`, marcada por padrão), como o "Abrir com Code". É uma entrada só de registro: no Windows 11 aparece no menu clássico ("Mostrar mais opções" ou Shift+F10), não no menu novo; para o menu novo seria preciso um `IExplorerCommand` (DLL COM) mais um pacote MSIX esparso assinado.
- As escolhas ficam em `HKCU\Software\Fullpad` (`AssocDefault`, `AssocOpenWith`, `AssocContext`): a atualização automática (modo passivo, sem páginas) reaplica o que foi escolhido. Reinstalar refaz a integração do zero, e desinstalar a remove (devolvendo o padrão anterior de cada extensão). Também limpa a associação gravada pelo instalador 0.1.0 (ProgIDs `Markdown`, `Texto`, `DBML`).

```sh
cd crates/app && cargo tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
```

- Saída: `target/x86_64-pc-windows-msvc/release/bundle/nsis/Fullpad_<versão>_x64-setup.exe` (e o `.sig` da atualização).
- Sem `TAURI_SIGNING_PRIVATE_KEY` o build falha no fim (`createUpdaterArtifacts`); use `scripts/release.sh` (abaixo), que a configura.
- Pré-requisitos extras no WSL: `cargo install tauri-cli --version "^2" --locked` e `makensis` (`sudo apt-get install -y nsis`).
- Neste `cargo-tauri` os comandos `beforeDevCommand`/`beforeBuildCommand` rodam em `crates/`, por isso o `--dir ../ui`.
- Os dados do usuário ficam em `%APPDATA%\fullpad`; o desinstalador só apaga `%APPDATA%\dev.brennon.fullpad` (a opção "apagar dados do aplicativo"), então **as notas sobrevivem à desinstalação**. Não mude o nome da pasta de dados sem rever isso.
- Sem assinatura de código: o SmartScreen avisa "editor desconhecido" na primeira execução.

## Atualização automática e publicar uma versão

O app usa o `tauri-plugin-updater` (só do lado do Rust: `check_update`, `download_update`, `install_update`). A janela principal procura versão nova 5 s depois de abrir e pelo menu Ajuda > "Verificar atualizações…"; se houver, pergunta, baixa, **grava todas as janelas** e roda o instalador em modo passivo, que fecha e reabre o app.

- O código é **público** (`Brennon-Oliveira/fullpad`, aceita contribuições). As versões ficam nos Releases de um repositório separado, `Brennon-Oliveira/fullpad-releases` (só instaladores e `latest.json`, sem código), onde **só o mantenedor tem permissão de escrita**: é dali que o app instalado baixa as atualizações. Endpoint: `releases/latest/download/latest.json`.
- As atualizações são assinadas com uma chave própria do updater (não é assinatura de código do Windows). A pública está no `tauri.conf.json` (`plugins.updater.pubkey`); a **privada fica em `~/.tauri/fullpad.key`, fora do repositório, sem senha**. Sem ela não dá para publicar uma versão que os apps já instalados aceitem: guarde uma cópia em lugar seguro. Quem fizer um fork e quiser distribuir o próprio instalador precisa trocar a chave pública, o endpoint e o `REPO` do `scripts/release.sh` pelos seus: a chave do mantenedor nunca sai da máquina dele, e um app assinado por outra chave não é aceito pelas instalações oficiais.
- Os avisos de licença das bibliotecas (`THIRD_PARTY_LICENSES.md`) e a `LICENSE` do projeto entram no instalador (`bundle.resources`) e na pasta de instalação. Regenere o arquivo com `scripts/gerar-licencas.py` sempre que mudar uma dependência (veja [licencas.md](licencas.md)).

Para publicar, use a skill `gerar-versao` ([../skills/gerar-versao/SKILL.md](../skills/gerar-versao/SKILL.md)): ela calcula a versão pelos commits, escreve as notas, sobe a versão numa PR (a `main` só muda por PR) e mescla. **O merge da PR da versão dispara o GitHub Action `.github/workflows/versao.yml`** (push na `main` que mexe no `crates/app/Cargo.toml`, ou à mão pelo Run workflow), que vê se a versão do `Cargo.toml` ainda não tem tag, roda os testes (`testes.yml`), compila e assina o instalador de Windows (runner Windows, sem `cargo-xwin`) e os pacotes de Linux (Ubuntu 22.04), cria a tag `v<versão>` e publica com o mesmo `scripts/release.sh` (`BUILD=0`, `WIN_BUNDLE`/`LINUX_BUNDLE` apontando para os arquivos dos runners). A chave privada vai no secret `TAURI_SIGNING_PRIVATE_KEY` (conteúdo do `~/.tauri/fullpad.key`; é a mesma chave, então quem já instalou continua atualizando) e a escrita no `fullpad-releases` no secret `FULLPAD_RELEASES_TOKEN` (token fine-grained só desse repositório, Contents: Read and write). Mesclar outras PRs não gera versão. O caminho local abaixo continua valendo como plano B. Por baixo:

1. Suba `version` em `crates/app/Cargo.toml` (o updater só oferece versão maior).
2. Escreva as notas em `crates/app/release-notes.md` (markdown; vão embutidas no app como a nota de versão que abre depois de atualizar).
3. `scripts/release.sh`: gera o instalador assinado, monta o `latest.json` e cria o release `v<versão>` com os dois arquivos. `PUBLISH=0` só gera.
