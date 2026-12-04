import test from 'ava';

import { formatDbml } from './helper/prettier.mts';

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

test('restores aliases for inline and block refs', async (t) => {
  const input = `Table core.users as U {
  id int
}
Table posts {
  id int
  user_id int [ref: > U.id]
  friend_id int
}
Ref post_info {
  core.users.id - posts.friend_id
}
`;
  const output = await formatDbml(input);
  const refLines = output.split('\n').filter((line) => line.startsWith('Ref'));

  t.true(refLines.length > 0);
  t.true(refLines.every((line) => !line.includes('core.users.')));
  t.true(refLines.some((line) => line.includes('U.id')));
  t.is(await formatDbml(output), output);
});

test('normalizes Unicode identifiers and aliases', async (t) => {
  const input = `Table "订单" as "别名" {
  "编号" int
}
Table 记录 {
  订单编号 int
}
Ref: 记录.订单编号 > 别名.编号
`;
  const output = await formatDbml(input);

  t.true(output.includes('Table 订单 as 别名 {'));
  t.true(output.includes('编号 int'));
  t.false(output.includes('"订单".'));
  t.is(await formatDbml(output), output);
});
