/**
 * GetWhereUsed names the step that reads on where its list leaves the
 * question open (the bench's round 2, 2026-12-22):
 *
 * - a function module's list with no usage — SAP answers no where-used list
 *   for a customer exit, and no list names a call by a name in a variable —
 *   carries `next`: the library script read-callers.js with its `modules`,
 *   at every level, where that script is listed; else nothing is added;
 * - one message of a message class (`MSAG/NN`, `<class>|<number>`, 34.8.0)
 *   is a where-used of its own: SAP's list of that message, answered like
 *   any where-used at every level, with no `next`; a name without its
 *   class or its number is refused before any request, any other number
 *   goes to SAP as given (adt-clients 49.4.4) and SAP answers.
 *
 * A pointer only: the tool reads no table. Replayed over a recording
 * connection: real adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
  handleGetWhereUsed,
  READ_CALLERS_URI,
} from '../../../handlers/system/readonly/handleGetWhereUsed';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../lib/batch/availability';
import type {
  ListedResource,
  ResourceTools,
} from '../../../lib/resources/port';
import { type ViewTool, viewToolOf } from '../../../lib/resources/providerView';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { CALL_EXTRA, type CallExtra } from '../../helpers/callExtra';
import {
  type RecordedRequest,
  recordingConnection,
} from '../../helpers/recordingConnection';
import { TestMcpServer } from '../../helpers/TestMcpServer';

/** SAP's answer for a customer exit: no row, its words a fixture's. */
const NO_USAGE = `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="0" resultDescription="Where-Used List is not supported for Function Module." xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects/></usagereferences:usageReferenceResult>`;

/**
 * SAP's answer for a function module of a customer-exit function group, as
 * measured on premise, 2026-12-30 (a module of each of six such groups alike):
 * it types the object FUGS/FF where another module's list says FUGR/FF.
 */
const NO_LIST = `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="0" resultDescription="Any words." referencedObjectIdentifier="" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:scope><usagereferences:objectIdentifier displayName="XM06 - EXIT_SAPMM06E_012 (Function Module)" globalType="FUGS/FF"/><usagereferences:grade definitions="false" elements="false" indirectReferences="false"/></usagereferences:scope><usagereferences:referencedObjects/></usagereferences:usageReferenceResult>`;

/** The same answer for a module of any other group: a true 0. */
const TRUE_ZERO = NO_LIST.replace('FUGS/FF', 'FUGR/FF');

/** The function module's metadata, read for its group before the list. */
const MODULE = corpusBody('where-used-wdyn-same-names--01-function-module');

/** The module the corpus answers the metadata of, under its group. */
const MODULE_NAME = 'SU_USER|BAPI_USER_GET_DETAIL';

/** What the pointer for the module reads. */
const MODULE_NEXT = `run ${READ_CALLERS_URI} with args { modules: ['BAPI_USER_GET_DETAIL'] }`;

function noBatch() {
  const availability = createBatchAvailability();
  availability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return availability;
}

/** The resource port of a server whose providers list `uris`; nothing else is asked of it. */
function resourcesListing(uris: readonly string[]): ResourceTools {
  const listed: readonly ListedResource[] = uris.map((uri) => ({
    uri,
    kind: 'script',
    scope: 'provider',
    mime_type: 'text/javascript',
    bytes: 0,
  }));
  const unused = () => Promise.reject(new Error('not asked in this test'));
  return {
    read: unused,
    write: unused,
    list: unused,
    listProvided: () => listed,
    ownScripts: unused,
    libraryScripts: () => [],
    setKind: 'core',
    discard: unused,
  };
}

/** One call of GetWhereUsed with `args`, the library listing `uris`, on a connection answering `documents`. */
async function called(
  args: Record<string, unknown>,
  documents: readonly string[],
  uris: readonly string[],
  served?: readonly ViewTool[],
) {
  const connection = recordingConnection(documents.map((data) => ({ data })));
  declareSystemKind(connection, 'onprem');
  const result = await handleGetWhereUsed(
    {
      connection,
      logger: undefined,
      batchAvailability: noBatch(),
      resources: resourcesListing(uris),
      ...(served === undefined
        ? {}
        : {
            servedTools: () => new Map(served.map((tool) => [tool.name, tool])),
          }),
    },
    args,
  );
  return { result, connection };
}

/** The answer's text. */
const textOf = (result: { content: Array<{ text?: string }> }): string =>
  result.content.map((item) => item.text ?? '').join('\n');

describe('GetWhereUsed: a function module with no usage names read-callers.js', () => {
  it('terse: a # next head after the counts, with the module and its args', async () => {
    const { result } = await called(
      { object_name: MODULE_NAME, object_type: 'FUGR/FF' },
      [MODULE, NO_USAGE],
      [READ_CALLERS_URI],
    );
    assert.equal(result.isError, false, textOf(result));
    const next = textOf(result)
      .split('\n')
      .find((line) => line.startsWith('# next '));
    assert.ok(next?.endsWith(MODULE_NEXT), textOf(result));
  });

  it('medium and full: next in the JSON; full: in the structured query too', async () => {
    for (const detail of ['medium', 'full'] as const) {
      const { result } = await called(
        { object_name: MODULE_NAME, object_type: 'FUGR/FF', detail },
        [MODULE, NO_USAGE],
        [READ_CALLERS_URI],
      );
      assert.equal(result.isError, false, textOf(result));
      const answer: { next?: unknown } = JSON.parse(textOf(result));
      assert.ok(String(answer.next).endsWith(MODULE_NEXT), detail);
      if (detail === 'full') {
        const structured: {
          answer: { data: { queries: Array<{ next?: unknown }> } };
        } = JSON.parse(JSON.stringify(result.structuredContent));
        const [query] = structured.answer.data.queries;
        assert.ok(String(query?.next).endsWith(MODULE_NEXT));
      }
    }
  });

  it('several objects: the module has its next in the structured list', async () => {
    const { result } = await called(
      {
        objects: [{ object_name: MODULE_NAME, object_type: 'FUGR/FF' }],
        detail: 'full',
      },
      [MODULE, NO_USAGE],
      [READ_CALLERS_URI],
    );
    assert.equal(result.isError, false, textOf(result));
    const structured: {
      answer: { data: { queries: Array<{ next?: unknown }> } };
    } = JSON.parse(JSON.stringify(result.structuredContent));
    assert.ok(
      String(structured.answer.data.queries[0]?.next).endsWith(MODULE_NEXT),
    );
  });

  it('where the library does not list the script, nothing is added', async () => {
    const { result } = await called(
      { object_name: MODULE_NAME, object_type: 'FUGR/FF', detail: 'medium' },
      [MODULE, NO_USAGE],
      [],
    );
    assert.equal(result.isError, false, textOf(result));
    const answer: { next?: unknown } = JSON.parse(textOf(result));
    assert.equal(answer.next, undefined);
  });

  it('a module with usages, and an object of another type with none, get no next', async () => {
    const usage = `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="1" resultDescription="Where-Used List" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects><usagereferences:referencedObject uri="/sap/bc/adt/programs/programs/zprog" isResult="false" canHaveChildren="true" usageInformation="gradeDirect,includeProductive"><usagereferences:adtObject adtcore:name="ZPROG" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zpkg" adtcore:type="DEVC/K" adtcore:name="ZPKG"/></usagereferences:adtObject></usagereferences:referencedObject></usagereferences:referencedObjects></usagereferences:usageReferenceResult>`;
    const used = await called(
      { object_name: MODULE_NAME, object_type: 'FUGR/FF', detail: 'medium' },
      [MODULE, usage],
      [READ_CALLERS_URI],
    );
    assert.equal(used.result.isError, false, textOf(used.result));
    assert.equal(JSON.parse(textOf(used.result)).next, undefined);
    const other = await called(
      { object_name: 'ZCL_NONE', object_type: 'CLAS/OC', detail: 'medium' },
      [NO_USAGE],
      [READ_CALLERS_URI],
    );
    assert.equal(other.result.isError, false, textOf(other.result));
    assert.equal(JSON.parse(textOf(other.result)).next, undefined);
  });
});

/** A tool as a server registers it, with `fields`. */
const tool = (name: string, fields: z.ZodRawShape): ViewTool =>
  viewToolOf(name, '', z.object(fields), {});

/** What each caller is served, by what it can read the callers with. */
const RUNS_CORE = tool('RunScript', { uri: z.string() });
const RUNS_COMPACT = tool('HandlerScript', { action: z.enum(['run', 'get']) });
const KEEPS_RUNS_COMPACT = tool('HandlerScript', {
  action: z.enum(['run_get', 'run_list']),
});
const SQL_CORE = tool('GetSqlQuery', { sql_query: z.string() });
const SQL_COMPACT = tool('HandlerGetData', { sql_query: z.string() });
const TABLES_COMPACT = tool('HandlerGetData', { object_name: z.string() });

/** The statement that reads the module's callers. */
const CALLERS_SQL = `"SELECT include FROM cross WHERE type = 'F' AND name = 'BAPI_USER_GET_DETAIL'"`;

describe('GetWhereUsed: SAP keeps no where-used list for the object (typed FUGS)', () => {
  const asked = { object_name: MODULE_NAME, object_type: 'FUGR/FF' };

  it('terse: the first line says it is no answer about its users', async () => {
    const { result } = await called(
      asked,
      [MODULE, NO_LIST],
      [READ_CALLERS_URI],
      [RUNS_CORE],
    );
    const [first] = textOf(result).split('\n');
    assert.ok(first?.startsWith('# not_answered '), textOf(result));
    assert.ok(textOf(result).includes(MODULE_NEXT), textOf(result));
  });

  it('medium and full: not_answered is the first field, in the structured query too', async () => {
    for (const detail of ['medium', 'full'] as const) {
      const { result } = await called(
        { ...asked, detail },
        [MODULE, NO_LIST],
        [READ_CALLERS_URI],
        [RUNS_CORE],
      );
      const answer: Record<string, unknown> = JSON.parse(textOf(result));
      assert.equal(Object.keys(answer)[0], 'not_answered', textOf(result));
      assert.ok(String(answer.next).endsWith(MODULE_NEXT), textOf(result));
      if (detail === 'full') {
        const structured: {
          answer: { data: { queries: Array<Record<string, unknown>> } };
        } = JSON.parse(JSON.stringify(result.structuredContent));
        const [query] = structured.answer.data.queries;
        assert.equal(Object.keys(query ?? {})[0], 'not_answered');
      }
    }
  });

  it('several objects, and in_object: said there too, before the count', async () => {
    const several = await called(
      { objects: [asked] },
      [MODULE, NO_LIST],
      [READ_CALLERS_URI],
      [RUNS_CORE],
    );
    const one = await called(
      {
        ...asked,
        in_object: { object_type: 'PROG/P', object_name: 'ZPROG' },
      },
      [MODULE, NO_LIST],
      [READ_CALLERS_URI],
      [RUNS_CORE],
    );
    for (const { result } of [several, one]) {
      const text = textOf(result);
      assert.ok(text.includes('# not_answered '), text);
      assert.ok(text.indexOf('# not_answered ') < text.indexOf('# total '));
      assert.ok(text.includes(MODULE_NEXT), text);
    }
  });

  it('the route is one the caller is served: the script, else the SQL read, else none', async () => {
    const cases: ReadonlyArray<
      readonly [readonly string[], readonly ViewTool[], string | undefined]
    > = [
      [[READ_CALLERS_URI], [RUNS_CORE, SQL_CORE], MODULE_NEXT],
      [[READ_CALLERS_URI], [RUNS_COMPACT], MODULE_NEXT],
      [
        [READ_CALLERS_URI],
        [KEEPS_RUNS_COMPACT, SQL_COMPACT],
        `HandlerGetData with sql_query ${CALLERS_SQL}`,
      ],
      [[], [RUNS_CORE, SQL_CORE], `GetSqlQuery with sql_query ${CALLERS_SQL}`],
      [[READ_CALLERS_URI], [KEEPS_RUNS_COMPACT, TABLES_COMPACT], undefined],
      [[], [], undefined],
    ];
    for (const [uris, served, route] of cases) {
      const { result } = await called(
        { ...asked, detail: 'medium' },
        [MODULE, NO_LIST],
        uris,
        served,
      );
      const answer: { next?: string; not_answered?: string } = JSON.parse(
        textOf(result),
      );
      assert.notEqual(answer.not_answered, undefined, textOf(result));
      if (route === undefined) assert.equal(answer.next, undefined);
      else assert.ok(answer.next?.endsWith(route), textOf(result));
    }
  });

  it('a function group SAP types so: said, with no route', async () => {
    const { result } = await called(
      { object_name: 'XM06', object_type: 'FUGR/F', detail: 'medium' },
      [NO_LIST.replace('FUGS/FF', 'FUGS/I')],
      [READ_CALLERS_URI],
      [RUNS_CORE],
    );
    const answer: Record<string, unknown> = JSON.parse(textOf(result));
    assert.equal(Object.keys(answer)[0], 'not_answered', textOf(result));
    assert.equal(answer.next, undefined);
  });

  it('a true 0 stays 0, whatever the words SAP sends', async () => {
    const { result } = await called(
      { ...asked, detail: 'medium' },
      [MODULE, TRUE_ZERO],
      [],
      [],
    );
    const answer: Record<string, unknown> = JSON.parse(textOf(result));
    assert.equal(answer.total_references, 0);
    assert.equal(answer.not_answered, undefined);
  });
});

describe('GetWhereUsed on a server: the route follows the tools it serves the model', () => {
  type Registered = Record<
    string,
    { handler: (args: unknown, extra: CallExtra) => Promise<unknown> }
  >;
  /** The answer of a server exposing `exposition`, SAP keeping no list for the module. */
  const answeredBy = async (exposition: ('system' | 'data')[]) => {
    const connection = () => {
      const opened = recordingConnection(
        Array.from({ length: 4 }, () => (request: RecordedRequest) => ({
          data: request.url.includes('usageReferences') ? NO_LIST : MODULE,
        })),
      );
      declareSystemKind(opened, 'onprem');
      return opened;
    };
    const server = new TestMcpServer({
      connection: connection(),
      freshConnection: async () => connection(),
      systemType: 'onprem',
      exposition,
    });
    const tools = (server as unknown as { _registeredTools: Registered })
      ._registeredTools;
    const result = (await tools.GetWhereUsed?.handler(
      { object_name: MODULE_NAME, object_type: 'FUGR/FF', detail: 'medium' },
      CALL_EXTRA,
    )) as { content: Array<{ text?: string }> };
    const answer: { not_answered?: string; next?: string } = JSON.parse(
      textOf(result),
    );
    return answer;
  };

  it('with the data tools the SQL read is named, without them it is not', async () => {
    const withData = await answeredBy(['system', 'data']);
    assert.ok(withData.next?.includes('GetSqlQuery with sql_query'));
    const without = await answeredBy(['system']);
    assert.notEqual(without.not_answered, undefined);
    assert.equal(without.next, undefined);
  });
});

/** SAP's where-used list of one message: two programs' includes use it. */
const MESSAGE_USES = `<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="2" resultDescription="Where-Used List: FE 752 (Message)" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects><usagereferences:referencedObject uri="/sap/bc/adt/packages/zpkg" isResult="false" canHaveChildren="true"><usagereferences:adtObject adtcore:name="ZPKG" adtcore:type="DEVC/K" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zpkg" adtcore:type="DEVC/K" adtcore:name="ZPKG"/></usagereferences:adtObject></usagereferences:referencedObject><usagereferences:referencedObject uri="/sap/bc/adt/programs/includes/zprog_f01" parentUri="/sap/bc/adt/packages/zpkg" isResult="true" canHaveChildren="false" usageInformation="gradeDirect,includeProductive"><usagereferences:adtObject adtcore:name="ZPROG_F01" adtcore:type="PROG/I" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zpkg" adtcore:type="DEVC/K" adtcore:name="ZPKG"/></usagereferences:adtObject></usagereferences:referencedObject><usagereferences:referencedObject uri="/sap/bc/adt/programs/programs/zother" parentUri="/sap/bc/adt/packages/zpkg" isResult="true" canHaveChildren="false" usageInformation="gradeDirect,includeProductive"><usagereferences:adtObject adtcore:name="ZOTHER" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zpkg" adtcore:type="DEVC/K" adtcore:name="ZPKG"/></usagereferences:adtObject></usagereferences:referencedObject></usagereferences:referencedObjects></usagereferences:usageReferenceResult>`;

/** The address SAP's where-used is asked of for message FE 752. */
const MESSAGE_URI = '/sap/bc/adt/messageclass/fe/messages/752';

/** Whether a recorded request is a where-used list asked of the object at `uri`. */
function asksOf(request: { url: string }, uri: string): boolean {
  const url = new URL(request.url, 'http://sap.invalid');
  return (
    url.pathname ===
      '/sap/bc/adt/repository/informationsystem/usageReferences' &&
    url.searchParams.get('uri') === uri
  );
}

describe('GetWhereUsed: one message of a message class (MSAG/NN, CLASS|NUMBER)', () => {
  it('the request asks SAP of the message, its number padded to three digits', async () => {
    for (const name of ['FE|752', 'fe|752']) {
      const { result, connection } = await called(
        { object_name: name, object_type: 'MSAG/NN' },
        [MESSAGE_USES],
        [READ_CALLERS_URI],
      );
      assert.equal(result.isError, false, textOf(result));
      assert.equal(connection.requests.length, 1, name);
      const [request] = connection.requests;
      assert.ok(
        request !== undefined && asksOf(request, MESSAGE_URI),
        JSON.stringify(connection.requests),
      );
    }
    const short = await called(
      { object_name: 'FE|7', object_type: 'msag/nn' },
      [MESSAGE_USES],
      [],
    );
    assert.equal(short.result.isError, false, textOf(short.result));
    const [request] = short.connection.requests;
    assert.ok(
      request !== undefined &&
        asksOf(request, '/sap/bc/adt/messageclass/fe/messages/007'),
      JSON.stringify(short.connection.requests),
    );
  });

  it('terse: the uses as rows, no next', async () => {
    const { result } = await called(
      { object_name: 'FE|752', object_type: 'MSAG/NN' },
      [MESSAGE_USES],
      [READ_CALLERS_URI],
    );
    assert.equal(result.isError, false, textOf(result));
    const lines = textOf(result).split('\n');
    assert.ok(lines.includes('# total 2'), textOf(result));
    assert.ok(
      lines.some((line) => line.startsWith('PROG/I\tZPROG_F01')),
      textOf(result),
    );
    assert.ok(
      lines.some((line) => line.startsWith('PROG/P\tZOTHER')),
      textOf(result),
    );
    assert.equal(
      lines.some((line) => line.startsWith('# next ')),
      false,
    );
  });

  it("medium and full: the references in the JSON, no next; raw: SAP's document", async () => {
    for (const detail of ['medium', 'full'] as const) {
      const { result } = await called(
        { object_name: 'FE|752', object_type: 'MSAG/NN', detail },
        [MESSAGE_USES],
        [READ_CALLERS_URI],
      );
      assert.equal(result.isError, false, textOf(result));
      const answer: { next?: unknown; references?: unknown } = JSON.parse(
        textOf(result),
      );
      assert.equal(answer.next, undefined, detail);
      const names = JSON.stringify(answer.references);
      assert.ok(names.includes('ZPROG_F01'), `${detail}: ${names}`);
      assert.ok(names.includes('ZOTHER'), `${detail}: ${names}`);
    }
    const raw = await called(
      { object_name: 'FE|752', object_type: 'MSAG/NN', detail: 'raw' },
      [MESSAGE_USES],
      [],
    );
    assert.equal(raw.result.isError, false, textOf(raw.result));
    assert.ok(textOf(raw.result).includes('ZPROG_F01'), textOf(raw.result));
  });

  it('in objects: the message beside a class, each its own list', async () => {
    const { result, connection } = await called(
      {
        objects: [{ object_name: 'FE|752', object_type: 'MSAG/NN' }],
        detail: 'full',
      },
      [MESSAGE_USES],
      [READ_CALLERS_URI],
    );
    assert.equal(result.isError, false, textOf(result));
    assert.ok(
      connection.requests.some((request) => asksOf(request, MESSAGE_URI)),
      JSON.stringify(connection.requests),
    );
    const structured: {
      answer: { data: { queries: Array<{ next?: unknown; items?: unknown }> } };
    } = JSON.parse(JSON.stringify(result.structuredContent));
    const [query] = structured.answer.data.queries;
    assert.equal(query?.next, undefined);
    assert.ok(JSON.stringify(query?.items).includes('ZPROG_F01'));
  });

  it('a name that is no message is refused before any request', async () => {
    for (const name of ['FE', 'FE|', '|752']) {
      const { result, connection } = await called(
        { object_name: name, object_type: 'MSAG/NN' },
        [],
        [READ_CALLERS_URI],
      );
      assert.equal(result.isError, true, name);
      assert.deepEqual(connection.requests, [], name);
    }
  });

  it('any other number goes to SAP as given, and SAP answers', async () => {
    for (const [name, uri] of [
      ['FE|7520', '/sap/bc/adt/messageclass/fe/messages/7520'],
      ['FE|7a', '/sap/bc/adt/messageclass/fe/messages/7a'],
      ['FE|7|5', '/sap/bc/adt/messageclass/fe/messages/7%7C5'],
    ] as const) {
      const { connection } = await called(
        { object_name: name, object_type: 'MSAG/NN' },
        [MESSAGE_USES],
        [READ_CALLERS_URI],
      );
      assert.ok(
        connection.requests.some((request) => asksOf(request, uri)),
        `${name}: ${JSON.stringify(connection.requests)}`,
      );
    }
  });

  it('the main type MSAG names a class and a message: refused naming both codes, nothing sent', async () => {
    const { result, connection } = await called(
      { object_name: 'FE', object_type: 'MSAG' },
      [],
      [],
    );
    assert.equal(result.isError, true);
    const text = textOf(result);
    assert.ok(text.includes('MSAG/N') && text.includes('MSAG/NN'), text);
    assert.deepEqual(connection.requests, []);
  });

  it('a message class by its name alone is still its where-used list', async () => {
    const { result, connection } = await called(
      { object_name: 'FE', object_type: 'MSAG/N', detail: 'medium' },
      [MESSAGE_USES],
      [READ_CALLERS_URI],
    );
    assert.equal(result.isError, false, textOf(result));
    assert.ok(
      connection.requests.some((request) =>
        asksOf(request, '/sap/bc/adt/messageclass/fe'),
      ),
      JSON.stringify(connection.requests),
    );
  });
});
