# prettier-plugin-dbml

A [prettier] plugin for [DBML].

[prettier]: https://prettier.io/
[dbml]: https://www.dbml.org/

[![npm][npm-badge]][npm-url]
[![github][github-badge]][github-url]
![node][node-badge]

[npm-url]: https://www.npmjs.com/package/prettier-plugin-dbml
[npm-badge]: https://img.shields.io/npm/v/prettier-plugin-dbml.svg?style=flat-square&logo=npm
[github-url]: https://github.com/nice-move/prettier-plugin-dbml
[github-badge]: https://img.shields.io/npm/l/prettier-plugin-dbml.svg?style=flat-square&colorB=blue&logo=github
[node-badge]: https://img.shields.io/node/v/prettier-plugin-dbml.svg?style=flat-square&colorB=green&logo=node.js

## Installation

```bash
npm install prettier-plugin-dbml --save-dev
```

## Usage

```sh
prettier --write *.dbml
```

## Known Issues

Formatting is powered by `@dbml/core`. When formatting through Prettier, most
syntax dropped by its parser/exporter is restored from the original source,
with a few limitations:

- `TablePartial` definitions are preserved, but their `~name` references are
  still inlined into the tables that use them.
- Only standalone comments at the start of a line are preserved; inline
  comments are dropped.
- Preserved blocks are copied back verbatim rather than reformatted.
- Comments are moved to the top of the file because the parser does not retain
  their positions.

## Compatibility Workarounds

The parser/exporter needs a small amount of post-processing before the result
is valid or stable DBML:

- It quotes every identifier and writes `Ref:` without a following space. The
  plugin removes quotes around identifiers, keeps quoted string values (such
  as index names) and backtick expressions untouched, and restores the space
  after `Ref:`.
- It resolves table aliases to their original table names in `Ref` lines. The
  plugin restores aliases with word boundaries so suffix matches such as
  `users` inside `old_users` are not rewritten.
- It omits front matter, `TablePartial`, `DiagramView`, enum aliases, and
  top-level `Records`. The plugin keeps their original text and reattaches it
  around the exported body, which also avoids exporting enum record values as
  `null` when formatting through Prettier. Direct calls can pass the source as
  `ast2dbml(ast, { source })`; otherwise `ast.source` is used when present.
  BOM and CRLF in the provided source are normalized automatically.

## Related

- [@nice-move/prettier-config](https://github.com/nice-move/nice-move/tree/master/packages/prettier-config)
- [@nice-move/prettier-plugin-package-json](https://github.com/nice-move/prettier-plugin-package-json)
- [@nice-move/prettier-plugin-ssh-config](https://github.com/nice-move/prettier-plugin-ssh-config)
