import test from 'ava';
import type { ExecutionContext } from 'ava';
import type { Options } from 'prettier';

import { readDbmlFixture } from './helper/dbml.mts';
import { formatDbml } from './helper/prettier.mts';

async function pretty(t: ExecutionContext, string: string, options: Options) {
  const result1 = await formatDbml(string, options);

  t.not(result1, string, 'formatting should change the unformatted input');

  const result2 = await formatDbml(result1, options);

  t.snapshot(result2, 'prettier');

  t.is(result2, result1);
}

const source = readDbmlFixture('formatter.dbml');
const markdown = `
\`\`\`dbml
${source}
\`\`\`
`;

const cases = [
  ['format by filename', source, { filepath: 'fake.dbml' }],
  ['format by parser', source, { parser: 'dbml' }],
  ['format in markdown', markdown, { filepath: 'fake.md' }],
] as const;

for (const [name, input, options] of cases) {
  test(name, pretty, input, options);
}
