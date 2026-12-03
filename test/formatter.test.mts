import test from 'ava';
import type { ExecutionContext } from 'ava';
import { format } from 'prettier';

import * as plugin from '../src/index.mts';
import { readDbmlFixture } from './helper/dbml.mts';

async function pretty(t: ExecutionContext, string: string, options: object) {
  const func1 = (input: string) =>
    format(input, {
      // @ts-expect-error -----------------
      plugins: [plugin],
      ...options,
    });

  const result1 = await func1(string);

  t.not(result1, string, 'formatting should change the unformatted input');

  const result2 = await func1(result1);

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
