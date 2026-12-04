# Referência DBMLX

Guia para pessoas e para agentes de IA escreverem e editarem arquivos `.dbmlx` como o **Fullpad** os entende.

O `.dbmlx` é um superconjunto do [DBML](https://dbml.dbdiagram.io): todo DBML válido é um `.dbmlx` válido. As extensões são `!include`, `DiagramView`, as anotações de migração e um arquivo de layout ao lado.

## Instruções para o agente de IA

- Gere DBML válido; os blocos abaixo mostram a sintaxe aceita.
- Posições das tabelas **não** vão no `.dbmlx`: ficam no arquivo de layout.
- Não invente construções que não estão nesta referência.
- Ao editar um arquivo existente, preserve comentários, anotações de migração e `!include`.
- Renomeou uma tabela, coluna, enum ou grupo? Atualize todos os usos (`Ref`, `[ref: …]`, `Records`, `TableGroup`, índices) e a chave correspondente no arquivo de layout.

## Projeto

```dbml
Project loja {
  database_type: 'PostgreSQL'
  Note: '''
  Texto em várias linhas fica entre três aspas simples.
  '''
}
```

Comentários: `// até o fim da linha` e `/* em bloco */`.

## Tabelas e colunas

```dbml
Table vendas.pedidos as P [headercolor: #4f86c6] {
  id bigint [pk, increment]
  codigo varchar(20) [not null, unique, note: 'Código público']
  total decimal(10,2) [not null, default: 0]
  observacao text [null]
  criado_em timestamptz [not null, default: `now()`]

  indexes {
    codigo [unique, name: 'idx_pedidos_codigo']
    (total, criado_em)
    `lower(codigo)`
  }

  Note: 'Um pedido por compra.'
}
```

- O esquema (`vendas.`) e o apelido (`as P`) são opcionais. Sem esquema, vale `public`.
- `headercolor` é um hexadecimal **sem aspas**.
- Configurações de coluna: `pk` (ou `primary key`), `unique`, `not null`, `null`, `increment`, `default: …`, `note: '…'`, `ref: …`.
- `default` aceita `'texto'`, número, booleano, `null` ou uma expressão entre crases.
- O tipo é livre (`int`, `varchar(80)`, `jsonb`…) ou o nome de um enum.
- Chave primária composta é um índice: `(a, b) [pk]` dentro de `indexes`.

## Relações

```dbml
Table clientes {
  id int [pk]
  tenant int
}
Table pedidos {
  id int [pk]
  cliente_id int [ref: > clientes.id]
  indicado_por int
  tenant int
}
Table perfis {
  cliente_id int [pk]
}

Ref: pedidos.indicado_por >? clientes.id
Ref fk_perfil: perfis.cliente_id - clientes.id [delete: cascade, update: restrict]
Ref: pedidos.(cliente_id, tenant) > clientes.(id, tenant)
```

| Operador | Significado |
|---|---|
| `>` | muitos para um (a chave estrangeira está à esquerda) |
| `<` | um para muitos |
| `-` | um para um |
| `<>` | muitos para muitos |
| `>?`, `<?` | o lado marcado com `?` é opcional |

- A relação pode ser inline (`[ref: > tabela.coluna]`) ou separada (`Ref nome: …`, nome opcional).
- Relação composta só existe na forma separada.
- Ações: `delete:` e `update:` com `cascade`, `restrict`, `set null`, `set default` ou `no action`.

## Enums

```dbml
Enum status_pedido {
  novo [note: 'Recém-criado']
  pago
  cancelado
}

Table pedidos {
  id int [pk]
  status status_pedido [not null, default: 'novo']
}
```

O Fullpad também aceita `Note:` no corpo do enum. Outras ferramentas DBML recusam, então evite se o arquivo for usado fora dele.

## Grupos e notas soltas

```dbml
Table usuarios {
  id int [pk]
}
Table auth.sessoes {
  id int [pk]
}

TableGroup acesso {
  usuarios
  auth.sessoes
}

Note legenda {
  'Anotação solta, que não pertence a uma tabela.'
}
```

## Dados de exemplo (Records)

```dbml
Table idiomas {
  id int [pk]
  codigo char(2)
  nome varchar(40)
}

Records idiomas(id, codigo, nome) {
  1, 'pt', 'Português'
  2, 'en', null
}
```

## Vários arquivos: `!include`

```dbmlx
// esquema.dbmlx
!include "modulos/auth.dbmlx"
!include "modulos/vendas.dbmlx"

Ref: vendas.pedidos.usuario_id > auth.usuarios.id
```

- Uma diretiva por linha, no começo da linha, com o caminho entre aspas, **relativo ao arquivo que inclui**.
- Um arquivo incluído pode incluir outros.
- No Fullpad: só `.dbml`, `.dbmlx` ou `.txt`, sem caminho absoluto nem URL; até 5 MB por arquivo, 20 MB e 200 arquivos no total, 16 níveis. Arquivo repetido ou inclusão circular vale uma vez.
- Um módulo pode depender de tabelas ou enums declarados no arquivo raiz.

## Visões nomeadas: `DiagramView`

```dbmlx
DiagramView cobranca {
  Tables { pedidos, faturas }
  TableGroups { financeiro }
  Schemas { vendas }
}
```

As seções se somam (basta a tabela estar em uma). `Tables { * }` mostra tudo.

**O Fullpad ainda ignora `DiagramView`** (o texto é preservado). Para ver só uma parte, use o botão "Ver" do diagrama: um arquivo incluído ou um `TableGroup`.

## Anotações de migração

Escreva cada coisa **no estado depois da migração**; o estado anterior vai dentro de `modify:`.

```dbmlx
Table pedidos {
  id int [pk]
  status varchar(50)
  valor decimal(10,2) [add]
  total decimal [drop]
  cliente_id int [modify: name="cliente", type="varchar(100)"]
  usuario_id int [not null, add ref: > usuarios.id]
}

Table auditoria [add] {
  id int [pk]
}

Table contas [modify: name="usuarios_antigos"] {
  id int [pk]
}

Table usuarios {
  id int [pk]
}

Ref: pedidos.status > usuarios.id [drop]
```

| Anotação | Onde | Significado |
|---|---|---|
| `add` | coluna, tabela, índice, `Ref` | novo |
| `drop` | coluna, tabela, índice, `Ref` | será removido |
| `modify: …` (ou `before: …`) | coluna, tabela | como era antes |
| `add ref:`, `drop ref:` | coluna | relação inline criada ou removida |

Chaves de `modify` em coluna: `name`, `type`, `default` (texto entre aspas duplas), `pk`, `not_null`, `unique`, `increment` (`true`/`false`). Em tabela, só `name`.

**No Fullpad** as anotações são aceitas, mas o diagrama não as destaca: colunas e tabelas com `drop` continuam aparecendo. Só uma `Ref` com `[drop]` (e o `drop ref:`) deixa de ser desenhada.

## Arquivo de layout

As posições ficam em `esquema.dbmlx.layout.json`, ao lado de `esquema.dbmlx`. O texto do DBML nunca muda por causa do layout, e sem o arquivo o posicionamento é automático.

```json
{
  "version": 1,
  "viewport": { "x": 0, "y": 0, "zoom": 1 },
  "tables": {
    "usuarios": { "x": 40, "y": 40 },
    "vendas.pedidos": { "x": 420, "y": 40 }
  },
  "groups": {
    "financeiro": { "x": 400, "y": 0, "width": 360, "height": 300 }
  }
}
```

- Chave de tabela: `esquema.tabela`, ou só `tabela` quando ela é declarada sem esquema.
- `x` e `y`: canto de cima à esquerda, inteiros. `zoom`: de 0,01 a 100.
- A moldura de um grupo só aumenta a calculada a partir das tabelas dele.
- Chaves desconhecidas (como `hidden`, `color`, `collapsed`, `edges`, `viewSettings`, da extensão dbmlx do VS Code) são preservadas, mas o Fullpad não as aplica.
- Não é preciso criar este arquivo ao gerar um esquema.

## Origem

Baseado na referência da linguagem do projeto [DBMLX](https://github.com/myzenon/dbmlx) (licença MIT, Copyright (c) 2026 DBMLX contributors), reescrita e ajustada ao comportamento do Fullpad.
