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
const commentToken = /\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const identifier = /^[\p{L}\p{N}_]+$/u;
const quotedIdentifier = /^"[\p{L}\p{N}_]+"$/u;
const settingName = /(?:^|[\s[,])[\p{L}\p{N}_-]+:\s*$/u;
const topRecords = /^Records[ \t][^\n(]+\(/i;
const enumHeader = /^Enum[ \t]+/i;
const openingBrace = /\{[ \t]*$/;

function bracketDelta(text: string) {
  let delta = 0;

  for (const char of text) {
    if (char === '[') {
      delta += 1;
    } else if (char === ']') {
      delta -= 1;
    }
  }

  return delta;
}

export function normalizeSource(data: string) {
  return data.replace(/^\u{FEFF}/u, '').replaceAll(/\r\n?/g, '\n');
}

function maskComments(text: string) {
  return text.replaceAll(commentToken, (match) =>
    match.replaceAll(/[^\n]/g, ' '),
  );
}

function markComments(text: string) {
  return text.replaceAll(commentToken, (match) => '\u{0}'.repeat(match.length));
}

export function normalize(data: string) {
  const comments = markComments(data);
  let cursor = 0;
  let bracketDepth = 0;
  let isSetting = false;

  return data.replaceAll(
    quotedToken,
    (match: string, offset: number, source: string) => {
      const gap = maskComments(source.slice(cursor, offset));

      bracketDepth = Math.max(0, bracketDepth + bracketDelta(gap));
      isSetting = settingName.test(gap) && bracketDepth > 0;
      cursor = offset + match.length;

      if (comments[offset] === '\u{0}') {
        return match;
      }

      return isSetting || !quotedIdentifier.test(match)
        ? match
        : match.slice(1, -1);
    },
  );
}

function normalizeIdentifier(name: string) {
  return identifier.test(name) ? name : `"${name}"`;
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
    ? ([start, end + 1] as const)
    : undefined;
}

function preservedBlocks(source: string, ast: DbmlAst) {
  const frontMatterMatch = /^---\n(?:[^\n]*\n)*?---(?:\n|$)/.exec(source);
  const frontMatter = frontMatterMatch?.[0].trim() ?? '';
  const frontMatterRange = frontMatterMatch
    ? ([0, frontMatterMatch[0].length] as const)
    : undefined;
  const tokenRanges = [
    ...(ast.tablePartials ?? []),
    ...(ast.diagramViews ?? []),
    ...(ast.records ?? []),
  ]
    .map(({ token }) => tokenRange(token))
    .filter((range): range is readonly [number, number] => range !== undefined);
  const ranges = frontMatterRange
    ? [frontMatterRange, ...tokenRanges]
    : tokenRanges;
  const maskedSource = source.replaceAll(quotedToken, (match) =>
    match.replaceAll(/[^\n]/g, ' '),
  );
  const comments = maskedSource
    .matchAll(/^[ \t]*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/gm)
    .filter((match) => {
      const index = match.index ?? -1;

      return ranges.every(([start, end]) => index < start || index >= end);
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
    .filter((block) => topRecords.test(block));

  return {
    prefix: [frontMatter, ...comments, ...partials].filter(
      (block): block is string => block.length > 0,
    ),
    suffix: [...diagrams, ...records].filter(
      (block): block is string => block.length > 0,
    ),
  };
}

function hasTopLevelRecords(ast: DbmlAst, source: string) {
  return (ast.records ?? []).some(({ token }) =>
    topRecords.test(sliceSource(source, token)),
  );
}

function removeExportedRecords(data: string, ast: DbmlAst, source?: string) {
  if (!source || !hasTopLevelRecords(ast, source)) {
    return data;
  }

  const output: string[] = [];
  let isSkipping = false;

  for (const line of data.split('\n')) {
    const cleanLine = maskComments(line).trimEnd();

    if (!isSkipping && topRecords.test(cleanLine)) {
      isSkipping = true;
    } else if (isSkipping) {
      if (cleanLine.trim() === '}') {
        isSkipping = false;
      }
    } else {
      output.push(line);
    }
  }

  return output.join('\n');
}

function isAsKeyword(part: string) {
  return part.toLowerCase() === 'as';
}

function enumAliasFromLine(line: string) {
  const cleanLine = maskComments(line).trimEnd();

  if (!enumHeader.test(cleanLine)) {
    return undefined;
  }

  const header = cleanLine.replace(openingBrace, '');
  const parts = header.split(/[ \t]+/);
  const separator = parts.findIndex((part) => isAsKeyword(part));

  if (separator < 2 || separator === parts.length - 1) {
    return undefined;
  }

  const enumName = normalize(parts.slice(1, separator).join(' '));
  const alias = parts
    .slice(separator + 1)
    .join(' ')
    .trim();

  return enumName && alias ? ([enumName, alias] as const) : undefined;
}

function restoreEnumAliases(data: string, source?: string) {
  if (!source) {
    return data;
  }

  const aliases = new Map<string, string>();

  for (const line of source.split('\n')) {
    const parsed = enumAliasFromLine(line);

    if (parsed) {
      aliases.set(...parsed);
    }
  }

  if (aliases.size === 0) {
    return data;
  }

  return data
    .split('\n')
    .map((line) => {
      const cleanLine = maskComments(line).trimEnd();

      if (
        !enumHeader.test(cleanLine) ||
        !openingBrace.test(cleanLine) ||
        cleanLine.split(/[ \t]+/).some((part) => isAsKeyword(part))
      ) {
        return line;
      }

      const header = cleanLine.replace(openingBrace, '');
      const enumName = normalize(header.replace(enumHeader, '').trim());
      const alias = aliases.get(enumName);

      return alias ? `${header.trimEnd()} as ${alias} {` : line;
    })
    .join('\n');
}

function restorePreservedSyntax(data: string, ast: DbmlAst, source?: string) {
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

export function ast2dbml(ast: DbmlAst, options: { source?: string } = {}) {
  const rawSource = options.source ?? ast.source;
  const source = rawSource ? normalizeSource(rawSource) : undefined;
  const exportedBody = ModelExporter.export(ast, 'dbml', {
    isNormalized: true,
  });
  const normalizedBody = normalize(exportedBody);
  const formattedBody = normalizedBody.replaceAll(
    /(\n)(Ref(?: [^:\s]+)?):\s*(\S)/g,
    '$1$2: $3',
  );
  const aliasedBody = restoreAliases(
    removeExportedRecords(formattedBody, ast, source),
    ast,
  );
  const enumBody = restoreEnumAliases(aliasedBody, source);

  return restorePreservedSyntax(enumBody, ast, source);
}
