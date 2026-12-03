import { readFileSync } from 'node:fs';

export function readDbmlFixture(path: string) {
  return readFileSync(new URL(`../fixtures/${path}`, import.meta.url), 'utf8');
}
