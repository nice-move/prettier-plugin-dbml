import { ModelExporter } from '@dbml/core';
import type { Database } from '@dbml/core';

type DbmlAst = Database & {
  aliases?: {
    kind: string;
    name: string;
    value: {
      schemaName?: string;
      tableName: string;
    };
  }[];
};

const quotedToken =
  /'''[\s\S]*?'''|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"/g;
const quotedIdentifier = /^"\w+"$/;
const settingName = /(?:^|[\s[,])[\w-]+:\s*$/;

function isSettingValue(source: string, offset: number) {
  const before = source.slice(0, offset);

  return (
    before.lastIndexOf('[') > before.lastIndexOf(']') &&
    settingName.test(before)
  );
}

export function normalize(data: string) {
  return data.replaceAll(
    quotedToken,
    (match: string, offset: number, source: string) => {
      return !quotedIdentifier.test(match) || isSettingValue(source, offset)
        ? match
        : match.slice(1, -1);
    },
  );
}

function normalizeIdentifier(name: string) {
  return /^\w+$/.test(name) ? name : `"${name}"`;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function restoreAliases(data: string, ast: DbmlAst) {
  const entries =
    ast.aliases
      ?.filter((item) => item.kind === 'table')
      .map(({ name, value }) => {
        const tableName = [value.schemaName, value.tableName]
          .filter((part): part is string => Boolean(part))
          .map((part) => normalizeIdentifier(part))
          .join('.');

        return [tableName, normalizeIdentifier(name)] as const;
      }) ?? [];

  if (entries.length === 0) {
    return data;
  }

  const aliases = new Map(entries);
  const tableNames = aliases
    .keys()
    .toArray()
    .toSorted((a, b) => b.length - a.length);
  const pattern = new RegExp(
    String.raw`(?:${tableNames.map((tableName) => escapeRegExp(tableName)).join('|')})\.`,
    'g',
  );

  return data.replaceAll(
    /^Ref(?: ([^:\s]+))?: (.+)$/gm,
    (_line: string, name: string | undefined, reference: string) => {
      const aliasedReference = reference.replace(
        pattern,
        (match: string, offset: number, source: string) => {
          const previous = source[offset - 1];

          return previous && /[\w.]/.test(previous)
            ? match
            : `${aliases.get(match.slice(0, -1))}.`;
        },
      );

      return `Ref${name ? ` ${name}` : ''}: ${aliasedReference}`;
    },
  );
}

export function ast2dbml(ast: DbmlAst) {
  const exportedBody = ModelExporter.export(ast, 'dbml', {
    isNormalized: true,
  });
  const normalizedBody = normalize(exportedBody);
  const formattedBody = normalizedBody.replaceAll(
    /(\n)(Ref(?: [^:\s]+)?):\s*(\S)/g,
    '$1$2: $3',
  );
  const body = restoreAliases(formattedBody, ast);

  return body;
}
