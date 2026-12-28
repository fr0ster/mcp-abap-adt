/**
 * The read operations compact gained for issue #259: data and a package's
 * contents (search and where-used are `HandlerSearch`'s actions, pinned in
 * `handlerSearch.test.ts`; a package's contents is its package_tree flat
 * list, proven equal to GetPackageContents below). Each is a routing onto a core reader; these pin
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
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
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
  TOOL_DEFINITION as GetData_Tool,
  handleHandlerGetData,
} from '../handlers/handleHandlerGetData';
import {
  TOOL_DEFINITION as CompactRead,
  handleHandlerRead,
} from '../handlers/handleHandlerRead';
import {
  TOOL_DEFINITION as CompactSearch,
  handleHandlerSearch,
} from '../handlers/handleHandlerSearch';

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

describe("a package's contents: HandlerSearch package_tree flat, not a HandlerRead part", () => {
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
  const search = defineTool(CompactSearch, handleHandlerSearch);
  const read = defineTool(CompactRead, handleHandlerRead);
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
      const expected = await full.call(b, {
        package_name: 'PACKAGE',
        include_descriptions: false,
        detail,
      });
      const actual = await search.call(a, {
        action: 'package_tree',
        package_name: 'PACKAGE',
        flat: true,
        detail,
      });
      assert.notEqual(actual.isError, true, JSON.stringify(actual));
      assert.deepEqual(actual.content, expected.content);
      assert.equal(actual.isError, expected.isError);
      assert.deepEqual(a.connection.requests, b.connection.requests);
      assert.equal(a.connection.requests.length, 1);
      const answer = expected.structuredContent?.answer;
      assert.ok(answer !== undefined && isJsonObject(answer));
      assert.deepEqual(actual.structuredContent, {
        answer: { ...answer, operation: 'package_tree' },
      });
      // HandlerRead serves routes with no structured form, so it declares no
      // output schema; the direct read's schema holds the answer.
      assert.equal(read.toolDefinition.outputSchema, undefined);
      assert.ok(full.toolDefinition.outputSchema);
      await checkedAnswer(full.toolDefinition.outputSchema, expected);
    });
  }

  it('is no part of HandlerRead: refused at part, nothing sent', async () => {
    const a = fresh();
    await assertRejects(
      read.call(a, {
        object_type: 'PACKAGE',
        part: 'contents',
        object_name: 'PACKAGE',
      }),
      /^Input validation error: Invalid arguments for tool HandlerRead: Invalid option: expected one of .* at part$/,
    );
    assert.deepEqual(a.connection.requests, []);
    assert.equal(calls.length, 0);
  });
});

/**
 * HandlerSearch package_tree with `flat` is the flat list of a package's
 * objects: the same request and the same answer, text and structured, as
 * GetPackageContents, the read the former PACKAGE part `contents` routed
 * to, over every recorded package node structure of the corpus and every
 * level (the regroup moves the scripts from contents to it).
 */
describe('HandlerSearch package_tree flat answers what PACKAGE contents answers', () => {
  const CASES = [
    'read-empty-package-contents--01-nodestructure',
    'read-object-tree-structure--01-nodestructure',
    'read-object-tree-structure--02-nodestructure',
    'read-object-tree-structure--03-nodestructure',
    'read-object-tree-structure--04-nodestructure',
    'read-object-tree-structure--05-nodestructure',
    'read-object-tree-structure--06-nodestructure',
    'read-object-tree-structure--07-nodestructure',
    'read-object-tree-structure--08-nodestructure',
  ];
  const get = defineTool(
    READ_DEFINITIONS.GetPackageContents,
    handleGetPackageContents,
  );
  const search = defineTool(CompactSearch, handleHandlerSearch);
  /** A connection answering every request with the recorded body. */
  function fresh(body: string) {
    const connection = recordingConnection(
      Array.from({ length: 8 }, () => ({ data: body })),
    );
    declareSystemKind(connection, 'onprem');
    const batchAvailability = createBatchAvailability();
    batchAvailability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
    return { connection, batchAvailability };
  }

  for (const name of CASES) {
    for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
      it(`${name} at detail ${detail}`, async () => {
        const body = corpusBody(name);
        const a = fresh(body);
        const b = fresh(body);
        const args = { package_name: 'PACKAGE', detail };
        const contents = await get.call(b, {
          ...args,
          include_descriptions: false,
        });
        const flat = await search.call(a, {
          ...args,
          action: 'package_tree',
          flat: true,
        });
        assert.deepEqual(flat.content, contents.content);
        assert.equal(flat.isError, contents.isError);
        assert.deepEqual(a.connection.requests, b.connection.requests);
        const answer = contents.structuredContent?.answer;
        if (answer === undefined || !isJsonObject(answer)) {
          assert.equal(flat.structuredContent, undefined);
          return;
        }
        assert.deepEqual(flat.structuredContent, {
          answer: { ...answer, operation: 'package_tree' },
        });
      });
    }
  }

  it('several packages: one list each, as contents gives them', async () => {
    const body = corpusBody('read-object-tree-structure--01-nodestructure');
    const a = fresh(body);
    const b = fresh(body);
    const args = { package_names: ['PACKAGE_A', 'PACKAGE_B'], detail: 'full' };
    const contents = await get.call(b, {
      ...args,
      include_descriptions: false,
    });
    const flat = await search.call(a, {
      ...args,
      action: 'package_tree',
      flat: true,
    });
    assert.deepEqual(flat.content, contents.content);
    assert.deepEqual(a.connection.requests, b.connection.requests);
  });

  it('refuses debug beside flat, before anything is sent', async () => {
    const a = fresh('');
    await assertRejects(
      search.call(a, {
        action: 'package_tree',
        package_name: 'PACKAGE',
        flat: true,
        debug: true,
      }),
      'debug is not taken with flat',
    );
    assert.deepEqual(a.connection.requests, []);
  });
});
