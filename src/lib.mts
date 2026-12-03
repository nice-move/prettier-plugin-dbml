import { ModelExporter } from '@dbml/core';
import type { Database } from '@dbml/core';

type SourceToken = {
  start?: { offset?: number };
  end?: { offset?: number };
};

type DbmlAst = Database & {
  source?: string;
  aliases?: {
    kind: string;
    name: string;
    value: {
      schemaName?: string;
      tableName: string;
    };
  }[];
  tablePartials?: { token?: SourceToken }[];
  diagramViews?: { token?: SourceToken }[];
  records?: { token?: SourceToken }[];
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

function sliceSource(source: string, token?: SourceToken) {
  const start = token?.start?.offset;
  const end = token?.end?.offset;

  return typeof start === 'number' && typeof end === 'number'
    ? source.slice(start, end + 1).trim()
    : '';
}

function tokenRange(token?: SourceToken) {
  const start = token?.start?.offset;
  const end = token?.end?.offset;

  return typeof start === 'number' && typeof end === 'number'
    ? ([start, end] as const)
    : undefined;
}

function preservedBlocks(source: string, ast: DbmlAst) {
  const frontMatter =
    /^---\n[\s\S]*?\n---(?:\n|$)/.exec(source)?.[0].trim() ?? '';
  const ranges = [
    ...(ast.tablePartials ?? []),
    ...(ast.diagramViews ?? []),
    ...(ast.records ?? []),
  ]
    .map(({ token }) => tokenRange(token))
    .filter((range): range is readonly [number, number] => range !== undefined);
  const maskedSource = source.replaceAll(quotedToken, (match) =>
    match.replaceAll(/[^\n]/g, ' '),
  );
  const comments = maskedSource
    .matchAll(/^[ \t]*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/gm)
    .filter((match) => {
      const index = match.index ?? -1;

      return ranges.every(([start, end]) => index < start || index > end);
    })
    .map((match) => {
      const index = match.index ?? 0;

      return source.slice(index, index + match[0].length).trim();
    })
    .toArray();
  const slice = (token?: SourceToken) => normalize(sliceSource(source, token));
  const partials = (ast.tablePartials ?? [])
    .map(({ token }) => slice(token))
    .filter((block): block is string => block.length > 0);
  const diagrams = (ast.diagramViews ?? [])
    .map(({ token }) => slice(token))
    .filter((block): block is string => block.length > 0);
  const records = (ast.records ?? [])
    .map(({ token }) => slice(token))
    .filter((block) => block.startsWith('Records '));

  return {
    prefix: [frontMatter, ...comments, ...partials].filter(
      (block): block is string => block.length > 0,
    ),
    suffix: [...diagrams, ...records].filter(
      (block): block is string => block.length > 0,
    ),
  };
}

function removeExportedRecords(data: string, ast: DbmlAst) {
  const { source } = ast;

  if (!source) {
    return data;
  }

  const hasRecords = (ast.records ?? []).some(({ token }) =>
    sliceSource(source, token).startsWith('Records '),
  );

  return (
    (hasRecords &&
      data.replaceAll(/^Records [^\n]*\{\n(?:[^\n]*\n)*?\}\n?/gm, '')) ||
    data
  );
}

function restoreEnumAliases(data: string, source?: string) {
  if (!source) {
    return data;
  }

  const aliases = new Map<string, string>();

  for (const [, enumName, alias] of source.matchAll(
    /^Enum\s+(\S+)\s+as\s+(\S+)/gm,
  )) {
    if (enumName && alias) {
      aliases.set(normalize(enumName), alias);
    }
  }

  if (aliases.size === 0) {
    return data;
  }

  return data.replaceAll(/^Enum (.+)\{$/gm, (line: string, rawName: string) => {
    const alias = aliases.get(normalize(rawName.trim()));

    return alias && !/\s+as\s+/.test(line)
      ? line.replace(/\s*\{$/, () => ` as ${alias} {`)
      : line;
  });
}

function restorePreservedSyntax(data: string, ast: DbmlAst) {
  const { source } = ast;

  if (!source) {
    return data;
  }

  const { prefix, suffix } = preservedBlocks(source, ast);
  const body = data.trim().replaceAll(/\n{3,}/g, '\n\n');
  const parts = [...prefix, body, ...suffix].filter(
    (part): part is string => part.length > 0,
  );

  return `${parts.join('\n\n')}\n`;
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
  const aliasedBody = restoreAliases(
    removeExportedRecords(formattedBody, ast),
    ast,
  );
  const enumBody = restoreEnumAliases(aliasedBody, ast.source);

  return restorePreservedSyntax(enumBody, ast);
}
