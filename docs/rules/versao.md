# Versão do app: só a `gerar-versao` mexe

Mesclar na `main` uma mudança na `version` do `crates/app/Cargo.toml` **publica uma versão**: o [`versao.yml`](../../.github/workflows/versao.yml) lê esse número, cria a tag `v<versão>` e publica o release no `fullpad-releases`, para todo mundo que tem o app. Por isso estes arquivos têm dono:

- a linha `version` do `[package]` em `crates/app/Cargo.toml` (e a entrada do pacote `fullpad` no `Cargo.lock`);
- `crates/app/release-notes.md`;
- `crates/app/CHANGELOG.md`.

## Quem muda

- **Só a skill [gerar-versao](../skills/gerar-versao/SKILL.md)**, numa PR só da versão (`versao/v<nova>`, commit `chore(versao): <nova>`).
- Quem implementa uma correção ou um recurso **não** sobe a versão nem escreve nota ou changelog: isso sai dos commits na hora da versão ([commits.md](commits.md)). O resto do `Cargo.toml` (dependências etc.) segue livre; mesclar isso não publica nada, porque a versão já tem tag.

## Antes de mexer (a `gerar-versao`)

1. Atualize com a `main` antes de tudo: `git fetch origin` e crie a branch da versão a partir de `origin/main` atualizada. Nunca a partir de uma branch de feature ou de uma `main` local parada.
2. Confira que o número novo é maior que o último publicado e que a tag dele não existe (`git tag -l v<nova>`, `gh release list -R Brennon-Oliveira/fullpad-releases --limit 1`).
3. A PR leva só a versão (e os commits do `--commit`). Mescle assim que os testes passarem, sem esperar nem juntar outras mudanças: quanto menos tempo aberta, menos chance de conflito.
4. Se a `main` andou enquanto a PR esperava: atualize a branch com a `main` (`git rebase origin/main`) e confira de novo os passos 1 e 2 antes de mesclar. Se outra versão saiu nesse meio-tempo, recalcule o número e as notas.

## Para os outros agentes

- Sua PR conflitou nesses arquivos depois que saiu uma versão: atualize com a `main` (`git pull --rebase origin main`) e fique com o que está na `main` nessas linhas. **Nunca volte o número** nem apague a seção de uma versão do `CHANGELOG.md`.
- Mudou algo nesses arquivos sem ser a `gerar-versao`: desfaça antes de abrir a PR.
