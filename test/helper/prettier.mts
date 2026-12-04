import { format } from 'prettier';
import type { Options, Plugin } from 'prettier';

import * as plugin from '../../src/index.mts';

export function formatDbml(input: string, options: Options = {}) {
  const parser = options.parser ?? (options.filepath ? undefined : 'dbml');

  return format(input, {
    parser,
    ...options,
    plugins: [plugin as unknown as Plugin],
  });
}
