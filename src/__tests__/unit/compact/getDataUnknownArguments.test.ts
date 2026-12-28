/**
 * HandlerGetData refuses a name it does not declare by name, never drops
 * it (spec §12.3; T24 M-b): every schema it is listed with — the table read
 * with `sql_query`, without it, and the explicit SQL read alone — and each
 * one's in-call twin without `background`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type * as z from 'zod';
import {
  handlerGetDataSqlOnlyDefinition,
  handlerGetDataWithoutSqlDefinition,
  handlerGetDataWithSqlDefinition,
} from '../../../lib/compact/compactSchemas';
import { inCallSchemaOf } from '../../../lib/handlers/argumentRules';

const DEFINITIONS = [
  ['with sql_query', handlerGetDataWithSqlDefinition()],
  ['without sql_query', handlerGetDataWithoutSqlDefinition()],
  ['sql alone', handlerGetDataSqlOnlyDefinition()],
] as const;

/** The issues of `schema` parsing `args`, as their messages. */
function issuesOf(schema: z.ZodType, args: Record<string, unknown>): string[] {
  const parsed = schema.safeParse(args);
  return parsed.success
    ? []
    : parsed.error.issues.map(({ message }) => message);
}

describe('HandlerGetData: an undeclared name is refused by name (T24 M-b)', () => {
  for (const [name, definition] of DEFINITIONS) {
    const inCall = inCallSchemaOf(definition.inputSchema);
    for (const [where, schema] of [
      ['listed', definition.inputSchema],
      ['in the call', inCall],
    ] as const) {
      it(`${name}, ${where}`, () => {
        assert.ok(schema !== undefined, 'an in-call schema is recorded');
        const args = {
          object_name: 'T000',
          sql_query: 'SELECT * FROM t000',
          max_rows: 1,
          table: 'T000',
        };
        assert.ok(
          issuesOf(schema, args).includes(
            'table is not an argument of HandlerGetData',
          ),
          JSON.stringify(issuesOf(schema, args)),
        );
      });
    }
  }
});
