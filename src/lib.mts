import { ModelExporter, type Database } from '@dbml/core';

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

export function normalize(data: string) {
  return data.replaceAll(
    /'''[\s\S]*?'''|'(?:\\.|[^'\\])*'|"(\w+)"/g,
    (match: string, identifier: string | undefined) => identifier ?? match,
  );
}

function restoreAliases(data: string, ast: DbmlAst) {
  if (!ast.aliases?.length) {
    return data;
  }

  const aliases = new Map(
    ast.aliases
      .filter((item) => item.kind === 'table')
      .map(({ name, value }) => [
        `${value.schemaName ? `${value.schemaName}.` : ''}${value.tableName}`,
        name,
      ]),
  );

  return data.replaceAll(
    /^Ref(?: ([^:\s]+))?: (.+)$/gm,
    (_line: string, name: string | undefined, reference: string) => {
      let aliasedReference = reference;

      for (const [tableName, alias] of aliases) {
        aliasedReference = aliasedReference.replaceAll(
          `${tableName}.`,
          () => `${alias}.`,
        );
      }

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
