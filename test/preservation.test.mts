import test from 'ava';
import { Parser } from '@dbml/core';
import { format } from 'prettier';

import * as plugin from '../src/index.mts';
import { readDbmlFixture } from './helper/dbml.mts';

async function formatDbml(input: string) {
  return format(input, {
    parser: 'dbml',
    // @ts-expect-error -----------------
    plugins: [plugin],
  });
}

test('preserves syntax dropped by @dbml/core', async (t) => {
  const expected = await formatDbml(readDbmlFixture('preserved.dbml'));
  const message = 'preserved DBML';

  t.snapshot(expected, { formatAsCodeBlock: 'plain' }, message);
  t.is(await formatDbml(expected), expected);
});

test('handles BOM and CRLF front matter', async (t) => {
  const input =
    '\u{FEFF}---\r\ntitle: bom\r\n---\r\n\r\nTable t {\r\n  id int\r\n}\r\n';
  const output = await formatDbml(input);
  const normalized = output
    .replace(/^\u{FEFF}/u, '')
    .replaceAll(/\r\n?/g, '\n');

  t.true(normalized.startsWith('---\ntitle: bom\n---'));
  t.is(await formatDbml(output), output);
});

test('does not treat comment-like text inside strings as comments', async (t) => {
  const input = `Project p {
  Note: '''
  // not a comment
  '''
}
// real comment
Table t {
  id int
}
`;
  const output = await formatDbml(input);

  t.is(output.match(/\/\/ not a comment/g)?.length ?? 0, 1);
  t.true(output.includes('// real comment'));
  t.is(await formatDbml(output), output);
});

test('restores source-only syntax only when source is attached', (t) => {
  const source = readDbmlFixture('preserved.dbml');
  const ast = new Parser().parse(source, 'dbmlv2');
  const withoutSource = plugin.ast2dbml(ast);

  t.false(withoutSource.includes('title: preserved syntax'));

  Object.assign(ast, { source });

  t.true(plugin.ast2dbml(ast).includes('title: preserved syntax'));
});
