import test from 'ava';
import { Parser } from '@dbml/core';

import * as plugin from '../src/index.mts';
import { readDbmlFixture } from './helper/dbml.mts';
import { formatDbml } from './helper/prettier.mts';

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

test('restores source-only syntax through options', (t) => {
  const source = readDbmlFixture('preserved.dbml');
  const ast = new Parser().parse(source, 'dbmlv2');
  const withoutSource = plugin.ast2dbml(ast);

  t.false(withoutSource.includes('title: preserved syntax'));
  t.true(plugin.ast2dbml(ast, { source }).includes('title: preserved syntax'));
});

test('normalizes source passed directly to ast2dbml', (t) => {
  const source = readDbmlFixture('preserved.dbml');
  const ast = new Parser().parse(source, 'dbmlv2');
  const rawSource = `\u{FEFF}${source.replaceAll('\n', '\r\n')}`;
  const output = plugin.ast2dbml(ast, { source: rawSource });

  t.true(output.startsWith('---\ntitle: preserved syntax\n---'));
});

test('preserves tab and repeated whitespace around preserved syntax', async (t) => {
  const input = [
    'Enum\tstatus   as   Status {',
    '  active',
    '}',
    '',
    'Table users {',
    '  id int',
    '  status Status',
    '}',
    '',
    'Records\tusers(id, status) {',
    '  1, Status.active',
    '}',
    '',
  ].join('\n');
  const output = await formatDbml(input);

  t.regex(output, /Enum status as Status \{/);
  t.regex(output, /Records\tusers\(id, status\) \{/);
  t.false(output.includes('1, null'));
  t.is(output.match(/Records[ \t]users\(/g)?.length ?? 0, 1);
  t.is(await formatDbml(output), output);
});

test('does not duplicate comments inside front matter', async (t) => {
  const input = [
    '---',
    'title: // not a comment',
    '// front matter comment',
    '---',
    '',
    'Table t {',
    '  id int',
    '}',
    '',
  ].join('\n');
  const output = await formatDbml(input);

  t.is(output.match(/\/\/ front matter comment/g)?.length ?? 0, 1);
  t.is(await formatDbml(output), output);
});

test('keeps a comment immediately after front matter', async (t) => {
  const input = [
    '---',
    'title: tight',
    '---',
    '// tight comment',
    'Table t {',
    '  id int',
    '}',
    '',
  ].join('\n');
  const output = await formatDbml(input);

  t.true(output.includes('// tight comment'));
  t.is(await formatDbml(output), output);
});

test('preserves lowercase keywords and trailing alias comments', async (t) => {
  const input = [
    'enum status AS Status { // note',
    '  active',
    '}',
    '',
    'Table users {',
    '  id int',
    '  status Status',
    '}',
    '',
    'records users(id, status) {',
    '  1, Status.active',
    '}',
    '',
  ].join('\n');
  const output = await formatDbml(input);

  t.true(output.includes('Enum status as Status {'));
  t.true(output.includes('1, Status.active'));
  t.false(output.includes('1, null'));
  t.is(await formatDbml(output), output);
});

test('preserves empty front matter', async (t) => {
  const input = '---\n---\n\nTable t {\n  id int\n}\n';
  const output = await formatDbml(input);

  t.true(output.startsWith('---\n---'));
  t.is(await formatDbml(output), output);
});
