/**
 * A name in the condition of a freestyle SQL statement.
 *
 * SAP's freestyle read makes a run of blanks inside a quoted text one, so a
 * name with two is never found, and it cuts a statement longer than 255 at a
 * blank or a `>`, inside a quoted text too, and refuses it ("Only one SELECT
 * statement is allowed.") — measured on premise, 2026-12-31. So a name with
 * a run of blanks, and every name of a longer statement, is sent with no
 * blank inside a quoted text; `concat_with_space` is ABAP SQL from 7.51 on.
 */

/** `value` as an ABAP SQL literal: quoted, a quote inside doubled. */
export function sqlLiteral(value: string): string {
  let quoted = "'";
  for (const char of value) quoted += char === "'" ? "''" : char;
  return `${quoted}'`;
}

/** `value` as an SQL expression: its words joined by `concat_with_space`, each run of blanks as its length. */
function spacedText(value: string): string {
  const [first = '', ...rest] = value.trimEnd().split(' ');
  // SQL takes no empty literal in an expression; a blank one is empty to it.
  let text = sqlLiteral(rest.length > 0 && first === '' ? ' ' : first);
  let blanks = 1;
  for (const word of rest) {
    if (word === '') {
      blanks += 1;
      continue;
    }
    text = `concat_with_space( ${text}, ${sqlLiteral(word)}, ${blanks} )`;
    blanks = 1;
  }
  return text;
}

/** The longest statement SAP's freestyle read does not cut. */
const UNCUT = 255;

/** Whether the blanks of a name may stand inside a quoted text of the statement. */
export type SqlBlanks = 'quoted' | 'spelled';

/** The statement `build` writes: with quoted blanks when it is not cut, else with none. */
export function sqlStatement(build: (blanks: SqlBlanks) => string): string {
  const quoted = build('quoted');
  return quoted.length <= UNCUT ? quoted : build('spelled');
}

/**
 * `column` is `name`, where a `*` stands for any characters. With a `*`, or a
 * `>` in a statement SAP cuts, it is a `LIKE`, which takes no expression: a blank and a `>` go as `_`.
 * A `LIKE` finds more than asked: the caller holds the rows to the name.
 */
export function sqlNameCondition(
  column: string,
  name: string,
  blanks: SqlBlanks,
): string {
  const single = !name.startsWith(' ') && !name.includes('  ');
  if (blanks === 'quoted' && single && !name.includes('*')) {
    return `${column} = ${sqlLiteral(name)}`;
  }
  if (!name.includes('*') && !name.includes('>')) {
    return `${column} = ${spacedText(name)}`;
  }
  let pattern = '';
  for (const char of name) {
    pattern += char === '*' ? '%' : char === ' ' || char === '>' ? '_' : char;
  }
  return `${column} LIKE ${sqlLiteral(pattern)}`;
}
