---
name: gerar-versao
description: "Gera e publica uma versão do Fullpad: lê os commits desde a última tag, usa a versão pedida (argumento ou --bug/--minor/--major) ou pergunta qual, escreve as notas, sobe a versão, roda os testes, abre uma PR com a versão e mescla; o merge dispara o GitHub Action de versão (.github/workflows/versao.yml), que roda os testes, compila e assina o instalador de Windows e os pacotes de Linux e publica o release no repositório público de releases (de onde a atualização automática baixa). Use quando pedirem para gerar, lançar ou publicar uma versão."
metadata:
  short-description: "Gera e publica uma versão do Fullpad (notas, PR da versão, build, release)"
---

Instruções completas, fonte única: @../../../docs/skills/gerar-versao/SKILL.md

Leia esse arquivo e siga-o integralmente.
