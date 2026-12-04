import test from 'ava';

import { formatDbml } from './helper/prettier.mts';

test('formats empty input', async (t) => {
  const output = await formatDbml('', { parser: 'dbml' });

  t.is(output.trim(), '');
});

test('rejects invalid DBML', async (t) => {
  const error = await formatDbml('Table {').catch((error_: unknown) => error_);

  t.truthy(error);
});
