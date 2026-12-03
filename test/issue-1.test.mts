import test from 'ava';
import { format } from 'prettier';

import * as plugin from '../src/index.mts';

async function formatDbml(input: string) {
  return format(input, {
    parser: 'dbml',
    // @ts-expect-error -----------------
    plugins: [plugin],
  });
}

const cases = [
  {
    name: 'keeps index names quoted',
    input: `Table users {
  id int
  email varchar
  indexes {
    email [name: 'users_email_idx']
  }
}
`,
    expected: '[name: "users_email_idx"]',
  },
  {
    name: 'keeps quoted project names',
    input: `Project "my shop" {
  database_type: 'PostgreSQL'
}
Table t {
  id int
}
`,
    expected: 'Project "my shop" {',
  },
  {
    name: 'keeps multiline project notes parseable',
    input: `Project shop {
  Note: '''
  line one
  line two
  '''
}
Table t {
  id int
}
`,
    expected: "'''",
  },
  {
    name: 'escapes single quotes in project notes',
    input:
      "Project shop {\n  Note: 'It\\'s the shop'\n}\nTable t {\n  id int\n}\n",
    expected: "'''It\\'s the shop'''",
  },
  {
    name: 'restores aliases without rewriting suffix matches',
    input: `Table users as U {
  id int
}
Table old_users {
  id int
  user_id int
}
Ref: old_users.user_id > U.id
`,
    expected: 'Ref: U.id < old_users.user_id',
  },
  {
    name: 'keeps double quotes inside expressions',
    input: 'Table t {\n  x text [default: `"x" || \'y\'`]\n}\n',
    expected: '`"x" || \'y\'`',
  },
] as const;

for (const { name, input, expected } of cases) {
  test(name, async (t) => {
    const output = await formatDbml(input);

    t.true(output.includes(expected));
    t.is(await formatDbml(output), output);
  });
}
