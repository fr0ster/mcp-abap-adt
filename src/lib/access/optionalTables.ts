/**
 * Which of a tool's optional tables (`OPTIONAL_TABLES`) a call may read: each
 * asked of the access checks as a call that names that table alone, the way a
 * fixed table is checked (`FIXED_TABLES_ARGUMENT`). Where no strategy is
 * configured, every one: the tables are read as `GetApplicationLog` reads its
 * own, without a flag of their own (owner, 2026-12-24). A table refused here
 * never refuses the call: the tool answers without it and says so.
 */
import type { IAccessChecks, IPackageReader } from './accessChecks.js';
import { FIXED_TABLES_ARGUMENT, OPTIONAL_TABLES } from './checkedArguments.js';

/**
 * The context field of a call of `tool` (`HandlerContext.readableTables`):
 * for a tool with optional tables, the question asked once, when the tool
 * first asks it — a call that reads none asks the checks nothing and makes
 * no package reader (`reader` is called then); for any other tool, nothing.
 */
export function readableTablesField(
  tool: string,
  checks: IAccessChecks | undefined,
  reader: () => IPackageReader,
): { readonly readableTables?: () => Promise<readonly string[]> } {
  if (!OPTIONAL_TABLES.has(tool)) return {};
  let asked: Promise<readonly string[]> | undefined;
  return {
    readableTables: () => {
      asked ??= readableTablesOf(tool, checks, reader());
      return asked;
    },
  };
}

/** The optional tables of `tool` the call may read, in the order the tool states them. */
export async function readableTablesOf(
  tool: string,
  checks: IAccessChecks | undefined,
  reader: IPackageReader,
): Promise<readonly string[]> {
  const tables = OPTIONAL_TABLES.get(tool) ?? [];
  if (checks === undefined) return tables;
  const readable: string[] = [];
  for (const table of tables) {
    const verdict = await checks.check(
      {
        tool,
        dispatch: undefined,
        packages: [],
        requests: [],
        tables: [{ argument: FIXED_TABLES_ARGUMENT, value: table }],
        packageCreate: false,
      },
      reader,
    );
    if (verdict.allowed) readable.push(table);
  }
  return readable;
}
