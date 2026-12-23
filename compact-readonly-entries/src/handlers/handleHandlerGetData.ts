import { handlerGetDataWithSqlDefinition } from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  stated,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetLongText,
  handleGetSqlQuery,
  handleGetTableContents,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import type * as z from 'zod';

export const TOOL_DEFINITION = {
  name: 'HandlerGetData',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerGetDataWithSqlDefinition(),
  // The table and SQL reads write the same listing: the selection's rows.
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
const longText = defineTool(
  READ_DEFINITIONS.GetLongText,
  handleGetLongText,
).call;

type HandlerGetDataArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * The long texts when `text_object` is stated, read as `GetLongText` reads
 * them; else `sql_query` when stated, else the table `object_name` names,
 * at the `detail` asked. The schema holds the rules: one read is stated,
 * `text_name` with `text_object`, `max_rows` with a table or SQL read.
 */
export async function handleHandlerGetData(
  context: HandlerContext,
  args: HandlerGetDataArgs,
) {
  // The consumer's count, required, forwarded as given (#391). The level
  // asked, forwarded: each read answers it as its own tool does.
  if (stated(args.text_object)) {
    return longText(context, {
      object: args.text_object,
      name: args.text_name,
      ...(args.text_id === undefined ? {} : { id: args.text_id }),
      ...(args.text_language === undefined
        ? {}
        : { language: args.text_language }),
    });
  }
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
