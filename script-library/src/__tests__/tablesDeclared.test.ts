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
        tablesInCode(script.code),
        `${script.group}/${script.set}/${script.name}`,
      );
    }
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
});
