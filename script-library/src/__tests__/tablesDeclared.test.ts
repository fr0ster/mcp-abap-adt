/**
 * `@tables` is what a script's code reads (owner, 2026-12-22): every table a
 * shipped script names after `FROM` or `JOIN` in its SQL — the statements
 * it sends with the SQL read tool and its helper class's, which read the
 * same tables — is declared in its header, and nothing else is; a script
 * that calls no SQL read tool declares none (the parser refuses it). The
 * operator's table lists (`allowed-tables`, `denied-tables`) are written
 * from these declarations, so a table read but not declared would be one an
 * operator cannot see before the run is refused. Plain code over the
 * source, no regular expression.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type LibraryScript, shippedLibrary } from '../index';

/** A character of a table name as the scripts' SQL writes one. */
function nameCharacter(character: string): boolean {
  return (
    (character >= 'a' && character <= 'z') ||
    (character >= 'A' && character <= 'Z') ||
    (character >= '0' && character <= '9') ||
    character === '_' ||
    character === '/'
  );
}

/** The code after the header comment: what runs. */
function bodyOf(code: string): string {
  const end = code.indexOf('*/');
  return end === -1 ? code : code.slice(end + 2);
}

/** Every table `code` names after `FROM ` or `JOIN `, upper-cased, each once. */
function tablesInCode(code: string): readonly string[] {
  const body = bodyOf(code);
  const found = new Set<string>();
  for (const keyword of ['FROM ', 'JOIN ']) {
    let at = body.indexOf(keyword);
    while (at !== -1) {
      let end = at + keyword.length;
      while (end < body.length && nameCharacter(body.charAt(end))) end += 1;
      const name = body.slice(at + keyword.length, end);
      if (name !== '') found.add(name.toUpperCase());
      at = body.indexOf(keyword, end);
    }
  }
  return [...found].sort();
}

/** The character a name of `body` ends at, from `at`. */
function nameEnd(body: string, at: number): number {
  let end = at;
  while (end < body.length && nameCharacter(body.charAt(end))) end += 1;
  return end;
}

/** Whether `body` writes a `FROM ` whose table is a value: `${…}` in a template, `(…)` in ABAP. */
function takesTableFromValue(body: string): boolean {
  let at = body.indexOf('FROM ');
  while (at !== -1) {
    const next = body.charAt(at + 'FROM '.length);
    if (next === '$' || next === '(') return true;
    at = body.indexOf('FROM ', at + 1);
  }
  return false;
}

/** The index after the blanks of `body` from `at`. */
function skipBlanks(body: string, at: number): number {
  let end = at;
  while (end < body.length && ' \n\r\t'.includes(body.charAt(end))) end += 1;
  return end;
}

/** The single-quoted literal of `body` at `at`, with the index after it; undefined when none starts there. */
function literalAt(
  body: string,
  at: number,
): { text: string; end: number } | undefined {
  if (body.charAt(at) !== "'") return undefined;
  const close = body.indexOf("'", at + 1);
  return close === -1
    ? undefined
    : { text: body.slice(at + 1, close), end: close + 1 };
}

/**
 * The table argument of every call of `builder` in `code` whose first two
 * arguments are literals — `read('id', 'TABLE', …)` —, upper-cased, each once.
 * A call of another function of that name (its first argument no literal)
 * is no read.
 */
function builderTables(code: string, builder: string): readonly string[] {
  const body = bodyOf(code);
  const found = new Set<string>();
  const call = `${builder}(`;
  let at = body.indexOf(call);
  while (at !== -1) {
    const before = at === 0 ? ' ' : body.charAt(at - 1);
    const first =
      nameCharacter(before) || before === '.'
        ? undefined
        : literalAt(body, skipBlanks(body, at + call.length));
    if (first !== undefined) {
      const comma = skipBlanks(body, first.end);
      const table =
        body.charAt(comma) === ','
          ? literalAt(body, skipBlanks(body, comma + 1))
          : undefined;
      if (
        table !== undefined &&
        nameEnd(table.text, 0) === table.text.length &&
        table.text !== ''
      )
        found.add(table.text.toUpperCase());
    }
    at = body.indexOf(call, at + call.length);
  }
  return [...found].sort();
}

/**
 * The scripts whose SQL takes its table from a value (`group/name`), and the
 * builder each hands its tables to.
 */
const TABLE_BUILDERS: Readonly<Record<string, string>> = {
  'workaround/read-enhancements': 'read',
};

/** The builder `script` hands its tables to, if it names one. */
function builderOf(script: LibraryScript): string | undefined {
  return TABLE_BUILDERS[`${script.group}/${script.name}`];
}

/** Every table `script`'s code reads: after `FROM`/`JOIN`, and through its builder. */
function tablesRead(script: LibraryScript): readonly string[] {
  const builder = builderOf(script);
  const built =
    builder === undefined ? [] : builderTables(script.code, builder);
  return [...new Set([...tablesInCode(script.code), ...built])].sort();
}

/** The SQL read tools, of both families: a script that calls none reads no table through the server. */
const SQL_READ_TOOLS = ['GetSqlQuery', 'GetTableContents', 'HandlerGetData'];

/** Whether `script`'s header declares calling an SQL read tool, where served or always. */
function readsWithSql(script: LibraryScript): boolean {
  const { calls, callsWhenServed } = script.header;
  return [...calls.map((call) => call.tool), ...callsWhenServed].some((tool) =>
    SQL_READ_TOOLS.includes(tool),
  );
}

describe('@tables of the shipped scripts', () => {
  const { scripts } = shippedLibrary();

  it('declares exactly the tables the code of a script calling the SQL read tool reads', () => {
    const sql = scripts.filter(readsWithSql);
    assert.ok(sql.length > 0, 'some shipped script reads with SQL');
    for (const script of sql) {
      assert.deepEqual(
        [...script.header.tables].sort(),
        tablesRead(script),
        `${script.group}/${script.set}/${script.name}`,
      );
    }
  });

  it('names the builder of every script whose SQL takes its table from a value, and of no other', () => {
    for (const script of scripts.filter(readsWithSql)) {
      const where = `${script.group}/${script.set}/${script.name}`;
      const builder = builderOf(script);
      assert.equal(
        builder !== undefined,
        takesTableFromValue(bodyOf(script.code)),
        `${where}: a FROM whose table is a value needs its builder in TABLE_BUILDERS`,
      );
      if (builder !== undefined)
        assert.ok(
          builderTables(script.code, builder).length > 0,
          `${where}: ${builder}(…) names no table`,
        );
    }
    for (const key of Object.keys(TABLE_BUILDERS))
      assert.ok(
        scripts.some((script) => `${script.group}/${script.name}` === key),
        `${key} is no shipped script`,
      );
  });

  it('is declared by the scripts that read tables, the copies of both families alike', () => {
    const reading = scripts.filter((script) => script.header.tables.length > 0);
    assert.ok(reading.length > 0, 'some shipped script reads tables');
    for (const script of reading) {
      const twin = scripts.find(
        (each) =>
          each.name === script.name &&
          each.group === script.group &&
          each.set !== script.set,
      );
      assert.deepEqual(twin?.header.tables, script.header.tables, script.name);
    }
  });

  it('finds a table after FROM and after JOIN, and nothing in the header', () => {
    assert.deepEqual(
      tablesInCode(
        "/**\n * reads FROM nowhere\n */\nconst q = 'SELECT a FROM dokhl AS h INNER JOIN doktl AS l ON l~id = h~id';",
      ),
      ['DOKHL', 'DOKTL'],
    );
  });

  it('finds the table argument of a builder call, across lines, and no call of another function of the name', () => {
    const code =
      "/**\n * read('x', 'NOPE')\n */\nconst read = (id, table) => [id, table];\nread('a', 'BADI_MAIN', 'F');\nread(\n  'b',\n  'enhobj',\n);\nresult = read(String(x));\nreads.read('c', 'OTHER');\nconst sql = `SELECT a FROM $" +
      '{table}`;';
    assert.deepEqual(builderTables(code, 'read'), ['BADI_MAIN', 'ENHOBJ']);
    assert.equal(takesTableFromValue(bodyOf(code)), true);
    assert.equal(takesTableFromValue('SELECT a FROM dokhl'), false);
  });
});
