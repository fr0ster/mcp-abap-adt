/**
 * Integration tests for GetSqlQuery Handler
 *
 * Tests freestyle SQL query execution via SAP ADT Data Preview API.
 *
 * Enable debug logs:
 *   DEBUG_ADT_TESTS=true       - Test execution logs
 *   DEBUG_ADT_LIBS=true        - Library logs
 *   DEBUG_CONNECTORS=true      - Connection logs
 *
 * Run: npm run test:integration -- src/__tests__/integration/readOnly/system/SqlQueryHandlers.test.ts
 */

import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import * as z from 'zod';
import type { HandlerContext } from '../../../../handlers/interfaces';
import { handleGetSqlQuery } from '../../../../handlers/system/readonly/handleGetSqlQuery';
import { configuredSystemKind } from '../../helpers/configHelpers';
import { createTestLogger } from '../../helpers/loggerHelpers';
import { skipRunningTest } from '../../helpers/runningTest';
import { servedSuite } from '../../helpers/servedHere';
import { headOf, terseOf, terseText } from '../../helpers/terseAnswer';
import { readCaseParams } from '../../helpers/testConfigSchema';
import { LambdaTester } from '../../helpers/testers/LambdaTester';
import type { LambdaTesterContext } from '../../helpers/testers/types';
import { createHandlerContext } from '../../helpers/testHelpers';

/** What this file's cases state, as its tests read them. */
const SqlQueryParams = z.looseObject({
  test_row_number: z.number().optional(),
  test_sql_query: z.string().optional(),
  /**
   * Whether the system ends a statement's line at LF: `false` on one that
   * ends it only at CRLF (SAP_BASIS 751, #363) skips the `lf` case.
   * Absent: `true`.
   */
  lf_line_breaks_read: z.boolean().optional(),
});

/**
 * A first line longer than 255 characters made of conditions that select
 * every client, so adt-clients wraps it (#350); the filtering condition on
 * the second line. Sent as given, the statement selects one client when
 * the system has several, none when it has one: a lost second line, or a
 * line break the system does not end the line at, answers otherwise.
 */
function longStatement(clients: readonly string[]): {
  sql: string;
  expected: number;
} {
  const first = clients[0] ?? '';
  const padding = Array.from(
    { length: 30 },
    (_, i) => `MANDT <> 'Q${String(i).padStart(2, '0')}'`,
  ).join(' AND ');
  const filter =
    clients.length > 1 ? `AND MANDT = '${first}'` : `AND MANDT <> '${first}'`;
  return {
    sql: `SELECT MANDT, MTEXT FROM T000 WHERE ${padding}\n${filter}`,
    expected: clients.length > 1 ? 1 : 0,
  };
}

/**
 * This file's `describe`: the suite runs where the configured system serves
 * every tool it calls, and skips naming the first it does not serve.
 */
const describe = servedSuite(['GetSqlQuery']);

describe('GetSqlQuery Handler Integration', () => {
  let tester: LambdaTester;
  const logger = createTestLogger('sql-query-test');

  before(async () => {
    tester = new LambdaTester(
      'get_sql_query',
      'simple_select',
      'sql-query-test',
    );
    await tester.beforeAll(
      async (_context: LambdaTesterContext) => {
        logger?.info('Setup complete');
      },
      async (_context: LambdaTesterContext) => {
        // No cleanup needed for read-only handler
      },
    );
  });

  after(async () => {
    await tester.afterAll(async (_context: LambdaTesterContext) => {
      logger?.info('Test suite cleanup complete');
    });
  });

  it('should execute SQL query and return results', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const { connection } = context;
      const params = readCaseParams(
        context.params,
        SqlQueryParams,
        'get_sql_query',
      );
      const sqlQuery =
        params?.test_sql_query || 'SELECT MANDT, MTEXT FROM T000';
      const rowNumber = params?.test_row_number || 10;

      logger?.info(`Executing SQL query: ${sqlQuery}`);

      const result = await tester.invokeToolOrHandler(
        'GetSqlQuery',
        { sql_query: sqlQuery, row_number: rowNumber },
        async () => {
          const handlerContext = createHandlerContext({ connection, logger });
          return handleGetSqlQuery(handlerContext, {
            sql_query: sqlQuery,
            row_number: rowNumber,
          });
        },
      );

      assert.equal(result.isError, false, JSON.stringify(result.content));
      assert.ok(result.content !== undefined);
      assert.ok(result.content.length > 0);

      // The terse answer: the total, the column names, a row per record.
      const data = terseOf(terseText(result));
      assert.ok(data.columns.length > 0, data.text);
      assert.ok(data.rows.length <= rowNumber, data.text);
      const total = headOf(data, 'total_rows');
      if (total !== undefined) assert.ok(Number(total) >= data.rows.length);

      logger?.info(
        `Query returned ${data.rows.length} rows, ${data.columns.length} columns`,
      );
    });
  });

  /**
   * #363: a statement longer than 255 characters with its filtering
   * condition on the second line, read with the server's default line break
   * (none passed: adt-clients sends CRLF, which every release reads) and
   * with `lf`. On premise, over `T000`: the clients are read first, so the
   * expected count is the system's own.
   */
  for (const lineBreak of [undefined, 'lf'] as const) {
    const named = lineBreak ?? 'the default (CRLF)';
    it(`a long statement's second line filters, sent with ${named}`, async () => {
      await tester.run(async (context: LambdaTesterContext) => {
        if (configuredSystemKind() === 'cloud') {
          skipRunningTest('T000 is read on premise only');
          return;
        }
        const params = readCaseParams(
          context.params,
          SqlQueryParams,
          'get_sql_query',
        );
        if (lineBreak === 'lf' && params?.lf_line_breaks_read === false) {
          skipRunningTest(
            'lf_line_breaks_read: false — the system ends a line only at CRLF',
          );
          return;
        }
        const handlerContext: HandlerContext = {
          ...createHandlerContext({ connection: context.connection, logger }),
          ...(lineBreak !== undefined && { sqlLineBreak: lineBreak }),
        };
        const clientsAnswer = await handleGetSqlQuery(handlerContext, {
          sql_query: 'SELECT MANDT FROM T000',
          row_number: 1000,
        });
        assert.equal(
          clientsAnswer.isError,
          false,
          JSON.stringify(clientsAnswer.content),
        );
        const clients = terseOf(terseText(clientsAnswer)).rows.map(
          (row) => row.MANDT ?? '',
        );
        assert.ok(clients.length > 0, 'T000 answered no client');

        const { sql, expected } = longStatement(clients);
        assert.ok(sql.indexOf('\n') > 255, 'the first line is longer than 255');
        // The case states its line break on the context: in hard mode too it
        // calls the handler, since the spawned server's setting is its start
        // parameter, not an argument.
        const result = await handleGetSqlQuery(handlerContext, {
          sql_query: sql,
          row_number: 1000,
        });
        assert.equal(result.isError, false, JSON.stringify(result.content));
        const data = terseOf(terseText(result));
        assert.equal(data.rows.length, expected, data.text);
        if (expected === 1) {
          assert.equal(data.rows[0]?.MANDT, clients[0], data.text);
        }
      });
    });
  }

  it('should handle missing sql_query parameter', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const { connection } = context;

      logger?.info('Testing error handling: missing sql_query');

      const result = await tester.invokeToolOrHandler(
        'GetSqlQuery',
        { sql_query: '', row_number: 1 },
        async () => {
          const handlerContext = createHandlerContext({ connection, logger });
          return handleGetSqlQuery(handlerContext, {
            sql_query: '',
            row_number: 1,
          });
        },
      );

      assert.equal(result.isError, true);
      assert.ok(result.content !== undefined);
      assert.ok(result.content.length > 0);

      logger?.info('Error handling validated: missing sql_query');
    });
  });
});
