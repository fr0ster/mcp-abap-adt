/**
 * The read operations compact gained for issue #259: data and a package's
 * contents (search and where-used are `HandlerSystem`'s actions, pinned in
 * `handlerSystem.test.ts`). Each is a routing onto a core reader; these pin
 * which reader and with which arguments, and what the facade adds of its own.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import * as sqlQuery from '../../../src/handlers/system/readonly/handleGetSqlQuery';
import * as tableContents from '../../../src/handlers/table/readonly/handleGetTableContents';

const calls: Array<{ tool: string; args: ToolArgs }> = [];

// The data reader doubles pin routing alone; package contents below uses the
// real handler over a fixture connection to exercise both answer channels.
const record =
  (tool: string) => async (_context: HandlerContext, args: ToolArgs) => {
    calls.push({ tool, args });
    return { isError: false, content: [{ type: 'text', text: '{}' }] };
  };
mock.method(
  tableContents,
  'handleGetTableContents',
  record('GetTableContents'),
);
mock.method(sqlQuery, 'handleGetSqlQuery', record('GetSqlQuery'));

import {
  defineTool,
  type HandlerContext,
  type ToolArgs,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetPackageContents,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { assertRejects } from '../../../src/__tests__/helpers/assertions';
import { recordingConnection } from '../../../src/__tests__/helpers/recordingConnection';
import { checkedAnswer } from '../../../src/__tests__/unit/structuredAnswers/checkAnswer';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../src/lib/batch/availability';
import { isJsonObject } from '../../../src/lib/json';
import { declareSystemKind } from '../../../src/lib/systemKind';
import {
  TOOL_DEFINITION as CompactGet,
  handleHandlerGet,
} from '../handlers/handleHandlerGet';
import {
  TOOL_DEFINITION as GetData_Tool,
  handleHandlerGetData,
} from '../handlers/handleHandlerGetData';

// The process declares its system type, as every launcher requires: the
// type argument is checked against the declared variant's projection.
process.env.SAP_SYSTEM_TYPE = 'onprem';

const context = { connection: recordingConnection() };
declareSystemKind(context.connection, 'onprem');

beforeEach(() => {
  calls.length = 0;
});
describe('HandlerGetData', () => {
  it('runs the SELECT when one is given', async () => {
    await handleHandlerGetData(context, {
      sql_query: 'SELECT * FROM ZT WHERE A = 1',
      max_rows: 5,
    });
    assert.deepStrictEqual(calls, [
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: 'SELECT * FROM ZT WHERE A = 1',
          row_number: 5,
          detail: 'terse',
        },
      },
    ]);
  });

  it('reads every column of the object otherwise', async () => {
    await handleHandlerGetData(context, { object_name: 'ZT', max_rows: 9 });
    assert.deepStrictEqual(calls, [
      {
        tool: 'GetTableContents',
        args: { table_name: 'ZT', max_rows: 9, detail: 'terse' },
      },
    ]);
  });

  // No bound of the server's (#391): max_rows is required, and handed on as
  // given, 0 included.
  it('refuses a call without max_rows, and forwards a given one as given', async () => {
    assert.equal(
      GetData_Tool.inputSchema.safeParse({ object_name: 'ZT' }).success,
      false,
    );
    await handleHandlerGetData(context, { object_name: 'ZT', max_rows: 0 });
    assert.deepStrictEqual(calls, [
      {
        tool: 'GetTableContents',
        args: { table_name: 'ZT', max_rows: 0, detail: 'terse' },
      },
    ]);
  });

  // The level asked reaches the read it routes to, as that tool takes it.
  for (const detail of ['medium', 'full', 'raw'] as const) {
    it(`forwards detail ${detail} to the read it routes to`, async () => {
      await defineTool(GetData_Tool, handleHandlerGetData).call(context, {
        object_name: 'ZT',
        max_rows: 5,
        detail,
      });
      await defineTool(GetData_Tool, handleHandlerGetData).call(context, {
        sql_query: 'SELECT * FROM ZT',
        max_rows: 5,
        detail,
      });
      assert.deepStrictEqual(
        calls.map((call) => [call.tool, call.args.detail]),
        [
          ['GetTableContents', detail],
          ['GetSqlQuery', detail],
        ],
      );
    });
  }

  it('refuses with neither, asking nothing: its schema holds the rule', async () => {
    await assertRejects(
      defineTool(GetData_Tool, handleHandlerGetData).call(context, {
        max_rows: 5,
      }),
      'object_name or sql_query is required',
    );
    assert.equal(calls.length, 0);
  });
});

describe('HandlerRead PACKAGE part contents', () => {
  const rows = Array.from(
    { length: 150 },
    (_, i) =>
      `<SEU_ADT_REPOSITORY_OBJ_NODE><OBJECT_TYPE>CLAS/OC</OBJECT_TYPE><OBJECT_NAME>OBJECT_${i}</OBJECT_NAME><TECH_NAME>OBJECT_${i}</TECH_NAME><OBJECT_URI>/sap/bc/adt/oo/classes/object_${i}</OBJECT_URI></SEU_ADT_REPOSITORY_OBJ_NODE>`,
  ).join('');
  const document = `<asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT>${rows}</TREE_CONTENT></DATA></asx:values></asx:abap>`;
  const full = defineTool(
    READ_DEFINITIONS.GetPackageContents,
    handleGetPackageContents,
  );
  const compact = defineTool(CompactGet, handleHandlerGet);
  function fresh() {
    const connection = recordingConnection([{ data: document }]);
    declareSystemKind(connection, 'onprem');
    const batchAvailability = createBatchAvailability();
    batchAvailability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
    return { connection, batchAvailability };
  }

  for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
    it(`answers what GetPackageContents answers at detail ${detail}, every member`, async () => {
      const a = fresh();
      const b = fresh();
      const args = {
        package_name: 'PACKAGE',
        include_descriptions: false,
        detail,
      };
      const expected = await full.call(b, args);
      const actual = await compact.call(a, {
        ...args,
        object_type: 'PACKAGE',
        part: 'contents',
        max_results: 3,
      });
      assert.notEqual(actual.isError, true, JSON.stringify(actual));
      assert.deepEqual(actual.content, expected.content);
      assert.equal(actual.isError, expected.isError);
      assert.deepEqual(a.connection.requests, b.connection.requests);
      assert.equal(a.connection.requests.length, 1);
      const answer = expected.structuredContent?.answer;
      assert.ok(answer !== undefined && isJsonObject(answer));
      assert.deepEqual(actual.structuredContent, {
        answer: { ...answer, operation: 'PACKAGE.contents' },
      });
      // HandlerRead serves routes with no structured form, so it declares no
      // output schema; the direct read's schema holds the answer.
      assert.equal(compact.toolDefinition.outputSchema, undefined);
      assert.ok(full.toolDefinition.outputSchema);
      await checkedAnswer(full.toolDefinition.outputSchema, expected);
    });
  }

  it('is refused for a type that has no contents, naming what it offers', async () => {
    const answered = await handleHandlerGet(context, {
      object_type: 'CLASS',
      part: 'contents',
      class_name: 'OBJECT',
    });
    assert.equal(answered.isError, true);
    assert.ok(
      answered.content?.[0]?.text?.includes('part=contents is not available'),
    );
    assert.equal(calls.length, 0);
  });
});
