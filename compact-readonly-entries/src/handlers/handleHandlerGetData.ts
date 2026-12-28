import { handlerGetDataWithSqlDefinition } from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  stated,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetSqlQuery,
  handleGetTableContents,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import type * as z from 'zod';

export const TOOL_DEFINITION = {
  name: 'HandlerGetData',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerGetDataWithSqlDefinition(),
  // Both reads write the same listing: the selection's rows.
  listing: READ_DEFINITIONS.GetSqlQuery.listing,
} as const;

/** The two reads' entries: each one's schema parses its call. */
const sqlQuery = defineTool(
  READ_DEFINITIONS.GetSqlQuery,
  handleGetSqlQuery,
).call;
const tableContents = defineTool(
  READ_DEFINITIONS.GetTableContents,
  handleGetTableContents,
).call;

/** `T`'s declared keys: the catchall's index signature left out (it refused every other name). */
type Declared<T> = { [K in keyof T as string extends K ? never : K]: T[K] };

type HandlerGetDataArgs = Declared<
  z.output<typeof TOOL_DEFINITION.inputSchema>
>;

/**
 * `sql_query` when stated, else the table `object_name` names, at the
 * `detail` asked. The schema holds the rule: one of them is stated.
 */
export async function handleHandlerGetData(
  context: HandlerContext,
  args: HandlerGetDataArgs,
) {
  // The consumer's count, required, forwarded as given (#391). The level
  // asked, forwarded: each read answers it as its own tool does.
  const maxRows = args.max_rows;
  const detail = args.detail === undefined ? {} : { detail: args.detail };
  if (stated(args.sql_query)) {
    return sqlQuery(context, {
      sql_query: args.sql_query,
      row_number: maxRows,
      ...detail,
    });
  }
  return tableContents(context, {
    table_name: args.object_name,
    max_rows: maxRows,
    ...detail,
  });
}
