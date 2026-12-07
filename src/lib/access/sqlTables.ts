/**
 * The tables a free SQL query reads (#443), for the table lists: the query
 * parsed by abaplint as the data preview sends it — a `SELECT` or `WITH`
 * with no `INTO` and no period — completed to one ABAP statement,
 * `<query> INTO TABLE @DATA(r).`, after a `REPORT` line.
 *
 * The parse runs abaplint's newest release (`Release.Newest`, its default)
 * in the normal ABAP language, not the Cloud one: the widest syntax abaplint
 * knows, without the restrictions of ABAP for Cloud Development, so a query
 * either system accepts is read and nothing is refused for its language
 * version alone. No registry, no configuration: one file through the parser.
 *
 * Every `DatabaseTable` node of the statement is a table read — `FROM`,
 * joins, subqueries, CTE bodies, `UNION` branches; a CTE's name (`+x`) is
 * not one. Fail closed: the query is unreadable when it does not parse as
 * exactly one `SELECT` / `WITH` statement (a query carrying its own `INTO`
 * or period does not), when it names no table, when a source is dynamic,
 * when a path expression (`\_assoc`) reads an association's target the lists
 * cannot name, or when a table found is not one name.
 */
import {
  ABAPParser,
  Comment,
  Expressions,
  LanguageVersion,
  MemoryFile,
  Release,
  Statements,
} from '@abaplint/core';
import { objectNameCharacters } from './accessLists.js';

/** What a query reads: its tables, upper-cased, in source order; or nothing readable. */
export type SqlTables =
  | { readonly readable: true; readonly tables: readonly string[] }
  | { readonly readable: false };

const UNREADABLE: SqlTables = { readable: false };

/** The parse: abaplint's newest release, the normal ABAP language. */
const PARSER_OPTIONS = {
  release: Release.Newest,
  languageVersion: LanguageVersion.Normal,
};

/** The expressions that read what no table name in the query states. */
const UNNAMED_READS = [
  Expressions.Dynamic,
  Expressions.SQLPathSegment,
  Expressions.SQLPathForEntity,
  Expressions.SQLPathForColumn,
  // `USING CLIENTS IN T000` reads T000 for the client list; no `USING`
  // addition is read for its tables, so each is refused.
  Expressions.SQLClient,
];

/**
 * The query with every CR LF and lone CR made LF: the ADT client sends a
 * CR as a line break, while abaplint's lexer drops it, so both read the
 * same lines.
 */
function withLineFeeds(query: string): string {
  return query.split('\r\n').join('\n').split('\r').join('\n');
}

/** The tables `query` reads, or `{ readable: false }`. */
export function sqlTablesOf(query: string): SqlTables {
  const file = new MemoryFile(
    'zq.prog.abap',
    `REPORT zq.\n${withLineFeeds(query)} INTO TABLE @DATA(r).`,
  );
  const parsed = new ABAPParser(PARSER_OPTIONS).parse([file]).output[0];
  if (parsed === undefined) return UNREADABLE;
  // A comment ended by a line break is no statement of the query.
  const statements = parsed
    .getStatements()
    .filter((node) => !(node.get() instanceof Comment));
  if (statements.length !== 2) return UNREADABLE;
  const [report, statement] = statements;
  if (
    report === undefined ||
    statement === undefined ||
    !(report.get() instanceof Statements.Report)
  ) {
    return UNREADABLE;
  }
  const kind = statement.get();
  if (!(kind instanceof Statements.Select || kind instanceof Statements.With)) {
    return UNREADABLE;
  }
  if (statement.findAllExpressionsMulti(UNNAMED_READS, true).length > 0) {
    return UNREADABLE;
  }
  const tables = statement
    .findAllExpressionsRecursive(Expressions.DatabaseTable)
    .map((node) => node.concatTokens().toUpperCase());
  if (tables.length === 0) return UNREADABLE;
  if (tables.some((name) => name === '' || !objectNameCharacters(name))) {
    return UNREADABLE;
  }
  return { readable: true, tables };
}
