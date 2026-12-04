import test from 'ava';
import { Parser } from '@dbml/core';

import { ast2dbml, normalize } from '../src/lib.mts';
import { readDbmlFixture } from './helper/dbml.mts';

function modulePath(path: string) {
  return `/module-system/${path}`;
}

test('normalize', (t) => {
  t.snapshot(
    normalize(readDbmlFixture('lib/normalize.dbml').trim()),
    { formatAsCodeBlock: 'plain' },
    'normalized DBML',
  );
});

test('ast2dbml', (t) => {
  const ast = new Parser().parse(
    readDbmlFixture('lib/ast2dbml.dbml'),
    'dbmlv2',
  );

  t.snapshot(ast2dbml(ast), { formatAsCodeBlock: 'plain' }, 'exported DBML');
});

test('known lossy DBML syntax', (t) => {
  const ast = new Parser().parse(
    readDbmlFixture('lib/known-lossy.dbml'),
    'dbmlv2',
  );

  t.snapshot(
    ast2dbml(ast),
    { formatAsCodeBlock: 'plain' },
    'front matter and DiagramView are omitted, TablePartial and enum alias are expanded or dropped, enum record values become null',
  );
});

test('mixed-level dependency blocks are rejected', (t) => {
  const parser = new Parser();

  let diagnostics: { message: string; code: number }[] = [];

  try {
    parser.parse(readDbmlFixture('lib/mixed-level-dep.dbml'), 'dbmlv2');
  } catch (error) {
    if (
      typeof error !== 'object' ||
      error === null ||
      !('diags' in error) ||
      !Array.isArray(error.diags)
    ) {
      throw error;
    }

    diagnostics = error.diags
      .filter(
        (
          diagnostic: unknown,
        ): diagnostic is { message: string; code: number } =>
          typeof diagnostic === 'object' &&
          diagnostic !== null &&
          'message' in diagnostic &&
          typeof diagnostic.message === 'string' &&
          'code' in diagnostic &&
          typeof diagnostic.code === 'number',
      )
      .map(({ message, code }) => ({ message, code }));
  }

  t.deepEqual(diagnostics, [
    {
      message:
        'All edges in a Dep block must be at the same level (all table-level or all column-level)',
      code: 5006,
    },
  ]);
});

test('module system', (t) => {
  const parser = new Parser();

  const fixtures = [
    'base.dbml',
    'shared.dbml',
    'selected_shared.dbml',
    'main.dbml',
    'all.dbml',
    'schema.dbml',
  ];

  for (const fixture of fixtures) {
    parser.setDbmlSource(
      modulePath(fixture),
      readDbmlFixture(`module-system/${fixture}`),
    );
  }

  for (const [entrypoint, message] of [
    ['main.dbml', 'selective imports'],
    ['all.dbml', 'wildcard imports'],
    ['schema.dbml', 'schema imports'],
  ] as const) {
    const ast = parser.parseDbmlProject(modulePath(entrypoint));

    t.snapshot(ast2dbml(ast), { formatAsCodeBlock: 'plain' }, message);
  }
});

test('normalize ignores brackets inside comments', (t) => {
  const input = 'Table t {\n  x text // ]\n  y text [team: "core"]\n}\n';

  t.true(normalize(input).includes('[team: "core"]'));
});

test('normalize supports Unicode identifiers', (t) => {
  const input = 'Table "订单" {\n  "café" text\n}\n';

  t.is(normalize(input), 'Table 订单 {\n  café text\n}\n');
});

test('normalize preserves quoted tokens inside comments', (t) => {
  const input = 'TablePartial p {\n  // "id" must be unique\n  id int\n}\n';

  t.is(normalize(input), input);
});

test('normalize preserves quoted tokens inside block comments', (t) => {
  const input =
    'Table t {\n  /* [x] "id" must be unique */\n  y text [team: "core"]\n}\n';

  t.true(normalize(input).includes('/* [x] "id" must be unique */'));
  t.true(normalize(input).includes('[team: "core"]'));
});

test('normalize supports Unicode setting names', (t) => {
  const input = 'Table t {\n  x text [备注: "值"]\n}\n';

  t.true(normalize(input).includes('[备注: "值"]'));
});

test('ast2dbml handles AST without aliases', (t) => {
  const ast = new Parser().parse('Table t {\n  id int\n}', 'dbmlv2');

  delete (ast as { aliases?: unknown }).aliases;

  t.true(ast2dbml(ast).includes('Table t'));
});
