---
name: gerar-versao
description: "Gera e publica uma versão do Fullpad: lê os commits desde a última tag, usa a versão pedida (argumento ou --bug/--minor/--major) ou pergunta qual, escreve as notas, sobe a versão, roda os testes, abre uma PR com a versão e mescla; o merge dispara o GitHub Action de versão (.github/workflows/versao.yml), que roda os testes, compila e assina o instalador de Windows e os pacotes de Linux (AppImage, deb, rpm e o pacote do Arch; a versão só sai se tudo passar) e publica o release no repositório público de releases (de onde a atualização automática baixa). Use quando pedirem para gerar, lançar ou publicar uma versão."
---

# Gerar versão

Publica uma versão nova do Fullpad. Quem já tem o app instalado recebe a versão pela atualização automática (o app lê o `latest.json` do release mais recente). Cada versão leva **Windows e Linux**: o Linux compilar e empacotar é critério para publicar (falhou, nada é publicado). Detalhes do instalador, da chave e do `scripts/release.sh`: [../../rules/build-windows.md](../../rules/build-windows.md) e [../../rules/build-linux.md](../../rules/build-linux.md).

**Quem compila e publica é o GitHub Action** [`.github/workflows/versao.yml`](../../../.github/workflows/versao.yml), disparado quando a PR da versão (a que sobe a `version` do `crates/app/Cargo.toml`) é mesclada na `main`. Esta skill prepara a versão (número, notas, testes locais e a PR), mescla e acompanha o Action; **ninguém cria tag à mão**: o próprio Action cria a `vX.Y.Z` no commit publicado. Mesclar outras PRs **não** gera versão: o [`testes.yml`](../../../.github/workflows/testes.yml) só roda os testes, e o `versao.yml` só segue se a versão do `Cargo.toml` ainda não tem tag. O Action:

1. lê a `version` do `crates/app/Cargo.toml`: se a tag `v<versão>` já existe, não há versão nova e para ali, sem erro. Senão confere a seção da versão no `CHANGELOG.md`, o `release-notes.md`, os secrets e que a versão é maior que a publicada e ainda não existe no `fullpad-releases`;
2. roda os testes (o mesmo `testes.yml`: tsc, vitest, build da UI, `cargo test` do core e do app, licenças);
3. compila e assina, em paralelo, o instalador de Windows (runner Windows) e o AppImage, o `.deb`, o `.rpm` e o pacote do Arch (runner Ubuntu 22.04);
4. cria a tag anotada `v<versão>` (com as notas) no commit mesclado e publica com o próprio `scripts/release.sh` (`BUILD=0`, lendo os arquivos dos runners): `latest.json` e release `v<versão>` no `fullpad-releases`, e confere o `latest.json` publicado.

Secrets do repositório (Settings > Secrets and variables > Actions): `TAURI_SIGNING_PRIVATE_KEY` (conteúdo de `~/.tauri/fullpad.key`, a mesma chave de sempre), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (a chave atual não tem senha, então pode ficar sem) e `FULLPAD_RELEASES_TOKEN` (token fine-grained só do `fullpad-releases`, permissão Contents: Read and write). Sem eles o Action para logo no começo, sem publicar nada.

**Plano B, local**: se o Action não puder rodar, a versão sai como antes, pela máquina do mantenedor (`PUBLISH=0 scripts/release.sh` e `BUILD=0 scripts/release.sh`, com a chave em `~/.tauri/fullpad.key`, `cargo-xwin`, `makensis` e as libs do Linux). Nesse caso crie a tag `v<versão>` à mão depois de publicar. Se o Action rodou e falhou, ele para no passo de conferir enquanto a versão não tiver tag, então prefira rodar de novo os jobs que falharam (passo 8).

- Código: este repositório (público, aberto a contribuições). Tag `v<versão>` no commit que gerou a versão (criada pelo Action).
- Releases: `Brennon-Oliveira/fullpad-releases` (público para ler, mas só o mantenedor publica: instaladores e `latest.json`, sem código). É de lá que o app instalado se atualiza, então ninguém além do mantenedor deve ter permissão de escrita nele.
- Versão: `version` em `crates/app/Cargo.toml` (o `tauri.conf.json` não tem versão).

## Argumentos

```
/gerar-versao [versao] [--bug | --minor | --major] [--commit] [--approve] [--readme]
```

**Qual versão sai** (passo 3):

- `[versao]`: a versão que será a atual, e é a usada. Aceita qualquer formato (`0.5.0`, `v0.5.0`, `V0.5.0`, `v 0.5.0`...): só os três números importam, e ela é normalizada para `x.y.z` (a tag fica `vx.y.z`). Menos de três números: pare e pergunte.
- `--bug`: soma 1 ao último número da última versão (`0.4.2` → `0.4.3`).
- `--minor`: soma 1 ao do meio e zera o último (`0.4.2` → `0.5.0`).
- `--major`: soma 1 ao primeiro e zera os outros dois (`6.4.2` → `7.0.0`).
- Sem versão e sem flag de versão: **não escolha sozinho**. Diga qual é a versão atual (a da última tag) e o que os commits desde ela sugerem (tabela do passo 3), e pergunte qual usar.
- Versão e flag juntas: vale a versão; avise que a flag foi ignorada. Mais de uma flag de versão: pare e pergunte.

**O que pular das perguntas:**

- `--commit`: se a árvore estiver suja, **não pergunta** (passo 1): commita o que houver (seguindo [../../rules/commits.md](../../rules/commits.md)) na branch da versão, que vai na mesma PR (passo 7), e segue com a release. Sem a flag, pergunta. Com a árvore limpa a flag não muda nada.
- `--approve`: **não pede aprovação** das notas de versão (passo 5): mostra as notas no relatório e avança sozinho. Sem a flag, para, mostra como vão ficar e pede para aprovar ou rejeitar.

- `--readme`: depois de publicar, chama a skill [atualizar-readme](../atualizar-readme/SKILL.md) para documentar o que saiu na versão (passo 11). Sem a flag, o README não é tocado.

As flags `--commit` e `--approve` só dispensam a pergunta; os testes, o build e as demais conferências continuam valendo, e qualquer falha ainda para o processo.

## 1. Pré-condições (pare se falhar)

Rode na raiz do repositório:

```sh
git status --porcelain            # precisa estar vazio
git branch --show-current         # main
git fetch origin && git status -sb   # sem divergir de origin/main
gh auth status
gh run list -R Brennon-Oliveira/fullpad --workflow testes.yml --branch main --limit 1   # os testes da main estão verdes?
```

- Árvore suja: **não publique código que não está em commit**. Com `--commit`: crie já a branch da versão (`git switch -c versao/v<nova>`, passo 7), commite o que houver nela (um commit por mudança lógica, [../../rules/commits.md](../../rules/commits.md)) e siga. Sem a flag: mostre o que falta e pergunte se é para commitar antes ou parar.

A `main` é protegida: só muda por PR (sem push direto). Por isso a versão sobe numa PR própria (passo 7), e o merge dela é o que publica.
- Testes da `main` vermelhos no último run: mostre e pergunte antes de seguir (o Action vai falhar nos mesmos testes).
- A chave e o token ficam nos secrets do repositório, não na máquina. Se o Action reclamar de secret faltando, diga ao usuário qual criar (lista acima); **nunca gere outra chave** sem ele saber que isso quebra a atualização de quem já instalou.

## 2. Última versão e commits desde ela

```sh
LAST=$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null)
git log "$LAST"..HEAD --no-merges --format='%h%x09%s%n%b%x1e'
gh release list -R Brennon-Oliveira/fullpad-releases --limit 5
```

- Sem tag `v*` ainda: use o release mais recente do repositório de releases como versão anterior e pergunte ao usuário a partir de qual commit contar (as versões 0.2.0 e 0.2.1 foram publicadas antes de existir esta skill).
- Nenhum commit desde a tag: não há o que publicar; pare.
- Confira que a tag e o release mais recente batem. Se divergirem, mostre e pergunte.

## 3. Próxima versão

Pelos argumentos (veja acima): a versão passada, ou a da flag `--bug`/`--minor`/`--major` aplicada à última versão. **Sem nenhum dos dois, pare e pergunte**, dizendo qual é a versão atual e o que os commits sugerem. A sugestão sai dos commits ([../../rules/commits.md](../../rules/commits.md)), o maior vence:

| Commits | Sobe |
|---|---|
| `!` ou `BREAKING CHANGE` | major (enquanto for `0.x`: minor; o `1.0.0` é decisão do usuário, na PARADA 4 do PLANO) |
| `feat` | minor |
| `fix`, `perf` ou `refactor` | patch |
| só `docs`, `test`, `build`, `ci`, `chore` | patch, mas pergunte antes se vale publicar |

A versão nova precisa ser maior que a do release mais recente: o updater só oferece versão maior. Igual ou menor: pare e diga qual é a atual.

## 4. Notas de versão

Em português, para quem usa o app, não para quem programa. Elas aparecem em três lugares: **no diálogo de atualização**, na **nota de versão** que o app abre depois de atualizar (e em Ajuda > "Ver nota de versão") e na página do release. Seja curto: no máximo uns 8 itens.

Escreva em `crates/app/release-notes.md` (substituindo o conteúdo da versão anterior; o app embute esse arquivo e põe o título "Nota de versão V<versão>" em cima, então não escreva título de primeiro nível):

```markdown
## Novidades

- <o que dá para fazer agora>

## Correções

- <o que deixou de dar errado>

## Melhorias

- <mais rápido, mais estável...>
```

- Fonte: o resumo e o corpo dos commits. **Entra tudo o que muda algo para quem usa, tenha ou não issue**: uma correção feita na conversa, sem `Refs`, entra como qualquer outra. Issue não é critério para a nota. Reescreva para o efeito visível ("Abas arrastadas entre janelas caem no lugar exato"), sem jargão (nada de "refatora", nomes de função ou arquivo).
- Junte commits que tratam da mesma coisa. Omita seções vazias.
- `docs`, `test`, `build`, `ci`, `chore` ficam de fora, a não ser que mudem algo para o usuário (ex.: o instalador ou os pacotes de Linux).
- **Não cite números de issue** (`#12`) nem links do repositório de código nas notas: elas aparecem como texto puro no diálogo de atualização e na página do release, que fica em **outro repositório** (`fullpad-releases`), onde `#12` apontaria para uma issue que não existe ou para outra.
- Mudança incompatível: diga o que muda e o que a pessoa precisa fazer.

**Histórico (`crates/app/CHANGELOG.md`)**: depois de escrever a nota, acrescente a mesma nota **no topo** do `crates/app/CHANGELOG.md`, logo abaixo do texto de abertura e acima da versão anterior, com o cabeçalho `## <nova> · <aaaa-mm-dd>` (data de hoje) e as seções rebaixadas para `###` (`### Novidades`, `### Correções`, `### Melhorias`). O app separa as versões pelo cabeçalho `## x.y.z`, então **nenhum outro `##` pode começar por um número de versão**, e as versões ficam da mais nova para a mais antiga, sem repetir. O arquivo vai embutido no app (Ajuda > "Histórico de versões…") e a nota que abre depois de atualizar mostra tudo o que entrou desde a versão que a pessoa tinha.

O `scripts/release.sh` lê o `release-notes.md` para o release e para o `latest.json` (no diálogo, sem os `#`). O diálogo de atualização mostra o texto como está, **sem acrescentar título**: os títulos (`Novidades`, `Correções`, `Melhorias`) são os das próprias notas.

## 5. Confirmar com o usuário

Publicar é visível para fora (o release é público e os apps instalados vão atualizar). Mostre a versão anterior, a nova, a lista de commits e as notas como vão ficar.

- Sem `--approve`: **espere o ok** (aprovar ou rejeitar) antes de seguir. Rejeitou: ajuste as notas como pedirem e mostre de novo.
- Com `--approve`: não pergunte; deixe as notas no relatório e avance.

## 6. Subir a versão e testar

```sh
sed -i 's/^version = ".*"/version = "<nova>"/' crates/app/Cargo.toml   # só a primeira linha `version`, do [package]
cargo check -p fullpad -q          # atualiza o Cargo.lock
cargo test -p fullpad-core -p fullpad
pnpm --dir ui exec vitest run
```

O build e a assinatura saem no Action (passo 8), não aqui. A versão é **de produção**, nunca a de desenvolvimento ([../../rules/build-dev.md](../../rules/build-dev.md)): o Action não define `TAURI_CONFIG` nem liga a feature `dev-build`. Confira que `git status` não tem `crates/app/tauri.conf.json` alterado.

Confira que a primeira linha `version` do `Cargo.toml` é a do `[package]`. Falhou um teste: pare, desfaça a mudança de versão e as notas (`git checkout crates/app/Cargo.toml Cargo.lock crates/app/release-notes.md crates/app/CHANGELOG.md`) e relate a saída.

## 7. PR da versão e merge

A `main` não aceita push direto, então a versão entra por uma PR. **Mesclar essa PR publica a versão** (o `versao.yml` roda no push da `main` que mexe no `Cargo.toml`). Regras de quem mexe nesses arquivos e de como evitar conflito: [../../rules/versao.md](../../rules/versao.md). A branch sai da `main` atualizada (`git fetch origin` e `git switch -c versao/v<nova> origin/main`, ou a partir da `main` já sincronizada no passo 1):

```sh
git switch -c versao/v<nova>        # se o --commit ainda não criou
git add crates/app/Cargo.toml Cargo.lock crates/app/release-notes.md crates/app/CHANGELOG.md
git commit -m "chore(versao): <nova>" -m "<notas>"   # com as linhas de atribuição da sessão
git push -u origin versao/v<nova>
gh pr create -R Brennon-Oliveira/fullpad --base main --title "chore(versao): <nova>" --body "$(cat crates/app/release-notes.md)"
gh pr checks <n> -R Brennon-Oliveira/fullpad --watch --fail-fast   # os testes (testes.yml) precisam passar
gh pr merge <n> -R Brennon-Oliveira/fullpad --rebase --delete-branch
```

- Merge com `--rebase` (não `--squash`): cada commit entra na `main` como está, então o `chore(versao)` e os commits do `--commit` continuam separados no histórico de onde saem as próximas notas.
- Testes vermelhos na PR: pare e relate; não mescle.
- Mescle assim que os testes passarem. Se a `main` andou enquanto a PR esperava, `git rebase origin/main`, confira de novo que a versão é a próxima (outra pode ter saído) e só então mescle.
- Mescle junto só a versão: outra mudança no `Cargo.toml` mesclada depois, com a mesma versão, não publica de novo (a tag já existe).
- Se o merge for recusado pela proteção da `main`, mostre o link da PR e peça ao usuário para mesclar; continue depois que ele disser que mesclou.

Não crie a tag: o Action cria a `v<nova>` (anotada, com as notas: `git show v<nova>` diz o que entrou em cada versão) no commit mesclado, logo antes de publicar. Ela só aparece se os testes e os dois builds passarem.

## 8. Acompanhar o Action

```sh
gh run list -R Brennon-Oliveira/fullpad --workflow versao.yml --branch main --limit 1   # o run do merge
gh run watch -R Brennon-Oliveira/fullpad <id> --exit-status
```

Ele publica o instalador de Windows, o AppImage, o `.deb`, o `.rpm`, o pacote do Arch e o `latest.json` (com as chaves `windows-x86_64` e `linux-x86_64-appimage`/`-deb`/`-rpm`) como release `v<nova>`. Leva alguns minutos (dois builds completos).

Falhou: leia o log (`gh run view <id> --log-failed`) e relate. Nada foi publicado se a falha veio antes do job "Publicar". Se a correção mudou código, é outra versão (`--bug`, nova PR); se foi só um secret ou uma falha passageira do runner, rode de novo os jobs que falharam (`gh run rerun <id> --failed`) ou o workflow inteiro na `main` (`gh workflow run versao.yml -R Brennon-Oliveira/fullpad --ref main`): enquanto a versão não tem tag, ele publica. Se a tag já existe e o release não, apague a tag antes de rodar de novo.

## 9. Conferir

```sh
curl -sL "https://github.com/Brennon-Oliveira/fullpad-releases/releases/latest/download/latest.json?n=$RANDOM" | grep -E '"version"|"(windows|linux)-x86_64'
```

Precisa mostrar a versão nova (o Action já confere isso no fim; aqui é a confirmação para o relatório).

## 10. Fechar as issues entregues

Esta etapa só trata das issues; **não decide o que entra nas notas** (isso vem de todos os commits, passo 4). Issues citadas por `Refs #n` nos commits desde a última tag (`git log "$LAST"..HEAD --format=%B | grep -oE 'Refs #[0-9]+'`) saíram nesta versão. Para cada uma ainda aberta: feche com comentário citando a versão (o projeto não usa milestones):

```sh
gh issue close <n> -R Brennon-Oliveira/fullpad --reason completed --comment "Entregue na <nova>."
```

Não feche issue que o usuário não citou nos commits; na dúvida, liste e pergunte.

## 11. README (só com `--readme`)

Chame a skill `atualizar-readme` (nunca com `--full`) **já com o contexto** (ela atualiza **os dois READMEs**, o do código e o do repositório de releases): a explicação é montada a partir das notas da versão e dos commits desde a última tag (passo 2), dizendo **o que documentar** (recursos novos, comportamento mudado, o que sai do README por não existir mais), sem número de issue. Se nada do que saiu muda o que o README diz, não chame, e diga isso no relatório.

**`--record` ou não** (decida você; é só para o que muda o que se vê):

- **Sem `--record`**: mudança simples, em que gravar não acrescenta nada: correção de bug que ajusta um comportamento já documentado, texto, desempenho, pacote ou instalação, ajuste pequeno de menu.
- **Com `--record`**: vale mostrar em movimento: **recurso novo de peso**, um fluxo ou visual novo ou bastante mudado, algo que um GIF existente já não representa mais.
- **Na dúvida, pergunte** ao usuário (uma pergunta curta: "isso merece GIF?"), não decida sozinho.

Com `--record`, as exigências da `atualizar-readme` valem (a pessoa dá foco ao app e não mexe no mouse; o app aberto precisa ser a versão nova, que a esta altura já está publicada e foi compilada neste fluxo). O commit do README vai **depois** da tag: ele não faz parte do que foi publicado e não muda a versão. Ele vai numa PR própria (a `main` não aceita push direto), aberta só se `--commit` foi passado; sem a flag, deixe o commit numa branch e diga ao usuário.

Relate ao usuário a versão, o link do release, a tag, as notas e as issues fechadas, e lembre que os apps instalados oferecem a atualização ao abrir (ou em Ajuda > "Verificar atualizações…"). Com `--readme`, diga o que foi documentado e se houve gravação.
