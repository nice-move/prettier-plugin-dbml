import { Parser } from '@dbml/core';
import type { Database } from '@dbml/core';
import type { AstPath } from 'prettier';
import { ast2dbml } from './lib.mts';

export { ast2dbml, normalize } from './lib.mts';

const name = 'dbml';

export const languages = [
  {
    name: 'DBML',
    parsers: [name],
    extensions: ['.dbml'],
    aceMode: 'text',
    tmScope: 'source.dbml',
  },
];

export const parsers = {
  [name]: {
    astFormat: name,
    parse: (data: string) => {
      const source = data.replace(/^\u{FEFF}/u, '').replaceAll(/\r\n?/g, '\n');
      const ast = new Parser().parse(source, 'dbmlv2');

      (ast as Database & { source?: string }).source = source;

      return ast;
    },
  },
};

export const printers = {
  [name]: {
    print: (path: AstPath<Database>) => {
      const ast = path.node;

      return ast2dbml(ast);
    },
  },
};
