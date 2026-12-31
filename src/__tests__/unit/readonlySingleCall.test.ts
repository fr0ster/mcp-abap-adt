/**
 * The single-call reads, searches and listings (task 12): fifteen handlers
 * that make exactly one client call (or, for the two that walk a tree,
 * exactly one call PER LEVEL of `fetchNodeStructure` — see
 * `handleGetObjectsList.ts`/`handleGetObjectInfo.ts`'s own comments), none of
 * them a `read`+`readMetadata` pair — that shape is task 11's, tested in
 * `readHandlersSuccessMapping.test.ts`/`readHandlersSurfaceErrors.test.ts`.
 *
 * As in every other file that uses `fakeClientOf`/`refusingClient`: the
 * doubles ignore the factory argument, so no assertion here proves a handler
 * injected `resultsFor(xDocuments)`/`ourUtils` — `tsc` guards that (see
 * `domainLow.test.ts`). Said once, here, rather than fifteen times.
 *
 * Two of the fifteen do not fit the shared `it.each` below and are tested on
 * their own, with the reason given at each:
 *
 *  - `handleGetEnhancements` — one call per host kind, each on its own
 *    factory (`getClass`, `getProgram`, `getFunctionGroup`, `getInclude`),
 *    and the include's after a metadata read; asserted per kind below.
 *  - `resolveVersionedObject` — a synchronous resolver, not a handler; it
 *    makes no call of its own.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import { handleGetBehaviorDefinition } from '../../handlers/behavior_definition/high/handleGetBehaviorDefinition';
import { handleGetBehaviorImplementation } from '../../handlers/behavior_implementation/high/handleGetBehaviorImplementation';
import { handleGetClass } from '../../handlers/class/high/handleGetClass';
import { handleGetLocalDefinitions } from '../../handlers/class/high/handleGetLocalDefinitions';
import { handleGetLocalMacros } from '../../handlers/class/high/handleGetLocalMacros';
import { handleGetLocalTestClass } from '../../handlers/class/high/handleGetLocalTestClass';
import { handleGetLocalTypes } from '../../handlers/class/high/handleGetLocalTypes';
import { handleGetObjectVersionDiff } from '../../handlers/common/readonly/handleGetObjectVersionDiff';
import { resolveVersionedObject } from '../../handlers/common/readonly/resolveVersionedObject';
import { handleGetDataElement } from '../../handlers/data_element/high/handleGetDataElement';
import { handleGetDdl } from '../../handlers/ddl/high/handleGetDdl';
import { handleGetDomain } from '../../handlers/domain/high/handleGetDomain';
import { handleGetEnhancements as handleGetEnhancementsOf } from '../../handlers/enhancement/readonly/handleGetEnhancements';
import { handleGetFunctionGroup } from '../../handlers/function_group/high/handleGetFunctionGroup';
import { handleGetFunctionModule } from '../../handlers/function_module/high/handleGetFunctionModule';
import { handleGetInterface } from '../../handlers/interface/high/handleGetInterface';
import { handleGetMessageClass } from '../../handlers/message_class/high/handleGetMessageClass';
import { handleGetMessageClassMessage } from '../../handlers/message_class/high/handleGetMessageClassMessage';
import { handleGetMetadataExtension } from '../../handlers/metadata_extension/high/handleGetMetadataExtension';
import { handleGetPackage } from '../../handlers/package/high/handleGetPackage';
import { handleGetProgram } from '../../handlers/program/high/handleGetProgram';
import { handleGetObjectsByType } from '../../handlers/search/readonly/handleGetObjectsByType';
import { handleGetObjectsList } from '../../handlers/search/readonly/handleGetObjectsList';
import { handleSearchObject } from '../../handlers/search/readonly/handleSearchObject';
import { handleGetServiceBinding } from '../../handlers/service_binding/high/handleGetServiceBinding';
import { handleListServiceBindingTypes } from '../../handlers/service_binding/high/handleListServiceBindingTypes';
import { handleGetServiceDefinition } from '../../handlers/service_definition/high/handleGetServiceDefinition';
import { handleGetStructure } from '../../handlers/structure/high/handleGetStructure';
import { handleGetAdtTypes } from '../../handlers/system/readonly/handleGetAllTypes';
import { handleGetInactiveObjects } from '../../handlers/system/readonly/handleGetInactiveObjects';
import { handleGetObjectInfo } from '../../handlers/system/readonly/handleGetObjectInfo';
import { handleGetObjectNodeFromCache } from '../../handlers/system/readonly/handleGetObjectNodeFromCache';
import { handleGetObjectStructure } from '../../handlers/system/readonly/handleGetObjectStructure';
import { handleGetSqlQuery } from '../../handlers/system/readonly/handleGetSqlQuery';
import { handleGetTable } from '../../handlers/table/high/handleGetTable';
import {
  TOOL_DEFINITION as GetTableContents,
  handleGetTableContents,
} from '../../handlers/table/readonly/handleGetTableContents';
import { handleListTransports } from '../../handlers/transport/readonly/handleListTransports';
import { handleGetCdsUnitTest } from '../../handlers/unit_test/high/handleGetCdsUnitTest';
import { handleGetCdsUnitTestResult } from '../../handlers/unit_test/high/handleGetCdsUnitTestResult';
import { handleGetCdsUnitTestStatus } from '../../handlers/unit_test/high/handleGetCdsUnitTestStatus';
import { handleGetUnitTest } from '../../handlers/unit_test/high/handleGetUnitTest';
import { handleGetUnitTestResult } from '../../handlers/unit_test/high/handleGetUnitTestResult';
import { handleGetUnitTestStatus } from '../../handlers/unit_test/high/handleGetUnitTestStatus';
import * as runTests from '../../handlers/unit_test/shared/runTests';
import { DEFAULT_ADT_HEADERS } from '../../lib/adtHeaders/defaultPairs';
import { createBatchAvailability } from '../../lib/batch/availability';
import * as clients from '../../lib/clients';
import { objectsListCache } from '../../lib/getObjectsListCache';
import { analyseException } from '../../lib/readings';
import { structured, verbatim } from '../../lib/strategies/reading';
import { child, listOf } from '../../lib/thrownValue';
import { corpusBody } from '../helpers/adtCorpus';
import { assertThrows } from '../helpers/assertions';
import {
  fakeClientOf,
  fakeClientOfWithFactory,
  okResponse,
  reading,
  recordAnalyse,
  refusedResponse,
  refusingClient,
} from '../helpers/fakeClient';
import { readsModuleIn } from '../helpers/functionModuleMetadata';
import { nodeLevelOfXml } from '../helpers/nodeLevels';
import { stateSystemKind } from '../helpers/systemKind';

/** handleGetEnhancements at `detail: 'full'`, the answer these cases compare (terse answers, step 3). */
const handleGetEnhancements = (
  context: Parameters<typeof handleGetEnhancementsOf>[0],
  args: Parameters<typeof handleGetEnhancementsOf>[1],
) => handleGetEnhancementsOf(context, { detail: 'full', ...args });

// The declared variant the boundary checks a type argument against.
stateSystemKind('onprem');
mock.method(clients, 'createAdtClient', () => fakeClient);
// The declared variant's client, tagged with it (SearchObject's filter is
// that variant's search names).
mock.method(clients, 'adtClientOf', () => ({
  variant: 'onprem',
  client: fakeClient,
}));

let fakeClient: any;

// The unit-test Get* functions take their runner from `AdtExecutor` (adt-clients
// 24), not from `createAdtClient`: route that door to the same double.
// The unit-test runner from the fake client: `testRunner` on the module that
// defines it (its call inside runTests.ts itself stays the real one).
mock.method(runTests, 'testRunner', () => fakeClient.getClassTestRunner());

const context = { connection: {} as any, logger: undefined };

describe('readonlySingleCall handlers answer through the adapter and surface a refusal', () => {
  for (const [_n, handler, args] of [
    [
      'GetObjectsByType',
      handleGetObjectsByType,
      {
        parent_name: 'ZPKG',
        parent_tech_name: 'ZPKG',
        parent_type: 'DEVC/K',
        node_id: '000001',
      },
    ],
    [
      'GetObjectsList',
      handleGetObjectsList,
      { parent_name: 'ZPKG', parent_tech_name: 'ZPKG', parent_type: 'DEVC/K' },
    ],
    ['SearchObject', handleSearchObject, { object_name: 'ZCL*' }],
    ['GetAdtTypes', handleGetAdtTypes, {}],
    ['GetInactiveObjects', handleGetInactiveObjects, {}],
    [
      'GetObjectInfo',
      handleGetObjectInfo,
      { parent_type: 'DEVC/K', parent_name: 'ZPKG' },
    ],
    [
      'GetObjectStructure',
      handleGetObjectStructure,
      { objectname: 'ZCL_X', objecttype: 'class' },
    ],
    ['GetSqlQuery', handleGetSqlQuery, { sql_query: 'SELECT 1' }],
    ['GetTableContents', handleGetTableContents, { table_name: 'ZT' }],
    ['ListTransports', handleListTransports, { user: 'SOMEONE' }],
    [
      'GetObjectVersionDiff',
      handleGetObjectVersionDiff,
      {
        object_type: 'class',
        object_name: 'ZCL_A',
        version_id_from: '00001',
        version_id_to: '00002',
      },
    ],
  ]) {
    it(
      format('%s answers through the adapter and surfaces a refusal', _n),
      async () => {
        fakeClient = refusingClient('Not found');
        const result: any = await (handler as any)(context as any, args);
        assert.equal(result.isError, true);
        assert.equal(JSON.parse(result.content[0].text).message, 'Not found');
      },
    );
  }
});

/**
 * `refusingClient` answers a refusal for ANY factory and ANY member, so the
 * `it.each` above proves a handler surfaces a refusal without proving it
 * called the right member with the right arguments — a handler pointed at a
 * wrong-but-still-refusing member would pass it too. This is the other half:
 * one row per handler, asserting the member actually called and the
 * identity arguments actually passed, through `recordAnalyse()` (which
 * records both, ignoring only the trailing options object the two
 * `analyse`-carrying calls append — that identity is already covered by "the
 * two members that accept an analyse strategy" below).
 */
describe('readonlySingleCall handlers call the member the brief names, with the arguments the caller gave', () => {
  it('GetMessageClass calls getMessageClass().readMetadata({name})', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetMessageClass(context as any, { message_class_name: 'ZMC' });
    const call = seen.calls.filter((c) => c.member === 'readMetadata').at(-1);
    assert.deepStrictEqual(call?.args[0], { name: 'ZMC' });
  });

  it('GetMessageClassMessage calls getMessageClassMessage().read({className, msgno}, active, ...)', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetMessageClassMessage(context as any, {
      message_class_name: 'ZMC',
      msgno: '001',
    });
    const call = seen.calls.filter((c) => c.member === 'read').at(-1);
    assert.deepStrictEqual(call?.args[0], { className: 'ZMC', msgno: '001' });
    assert.equal(call?.args[1], 'active');
  });

  it('GetObjectsByType calls fetchNodeStructure(parent_type, parent_name, {nodeId, withShortDescriptions})', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetObjectsByType(context as any, {
      parent_name: 'ZPKG',
      parent_tech_name: 'ZPKG',
      parent_type: 'DEVC/K',
      node_id: '000001',
    });
    const call = seen.calls
      .filter((c) => c.member === 'fetchNodeStructure')
      .at(-1);
    assert.deepStrictEqual(call?.args, [
      'DEVC/K',
      'ZPKG',
      {
        headers: DEFAULT_ADT_HEADERS['utils.fetchNodeStructure'],
        nodeId: '000001',
        withShortDescriptions: true,
      },
    ]);
  });

  it('GetObjectsList calls fetchNodeStructure(parent_type, parent_name, {nodeId: "000000", withShortDescriptions})', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetObjectsList(context as any, {
      parent_name: 'ZPKG',
      parent_tech_name: 'ZPKG',
      parent_type: 'DEVC/K',
    });
    // recordAnalyse's client answers an empty NodeLevel (no childNodes), so
    // the recursion makes exactly this one root call.
    const call = seen.calls
      .filter((c) => c.member === 'fetchNodeStructure')
      .at(-1);
    assert.deepStrictEqual(call?.args, [
      'DEVC/K',
      'ZPKG',
      {
        headers: DEFAULT_ADT_HEADERS['utils.fetchNodeStructure'],
        nodeId: '000000',
        // Pass 1 asks no description (the owner's decision).
        withShortDescriptions: false,
      },
    ]);
  });

  // No bound of the server's (#391): none given, none handed on.
  it('SearchObject calls search({query}) when no maxResults is given', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleSearchObject(context as any, { object_name: 'ZCL*' });
    const call = seen.calls.filter((c) => c.member === 'search').at(-1);
    assert.deepStrictEqual(call?.args, [{ query: 'ZCL*' }]);
  });

  // #391, the owner: the consumer states the count; none given, none is
  // handed on, and SAP's own bound applies.
  it('GetAdtTypes calls getAllTypes(undefined, "*", "usedByProvider") when no max_item_count is given', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetAdtTypes(context as any, {});
    const call = seen.calls.filter((c) => c.member === 'getAllTypes').at(-1);
    assert.deepStrictEqual(call?.args, [undefined, '*', 'usedByProvider']);
  });

  it('GetAdtTypes hands max_item_count on as given', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetAdtTypes(context as any, { max_item_count: 500 });
    const call = seen.calls.filter((c) => c.member === 'getAllTypes').at(-1);
    assert.deepStrictEqual(call?.args, [500, '*', 'usedByProvider']);
  });

  it('GetInactiveObjects calls getInactiveObjects() with no arguments', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetInactiveObjects(context as any, {});
    const call = seen.calls
      .filter((c) => c.member === 'getInactiveObjects')
      .at(-1);
    assert.deepStrictEqual(call?.args, []);
  });

  it('GetObjectInfo calls fetchNodeStructure(parent_type, parent_name, {withShortDescriptions}) — no node id at the root', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetObjectInfo(context as any, {
      parent_type: 'DEVC/K',
      parent_name: 'ZPKG',
    });
    // enrich defaults true, so `search` is also called (best-effort
    // enrichment) — this checks fetchNodeStructure specifically.
    const call = seen.calls
      .filter((c) => c.member === 'fetchNodeStructure')
      .at(-1);
    assert.deepStrictEqual(call?.args, [
      'DEVC/K',
      'ZPKG',
      {
        headers: DEFAULT_ADT_HEADERS['utils.fetchNodeStructure'],
        // include_descriptions defaults to false.
        withShortDescriptions: false,
      },
    ]);
  });

  it('GetObjectStructure calls getObjectStructure(objectType, objectName)', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetObjectStructure(context as any, {
      objectname: 'ZCL_X',
      objecttype: 'class',
    });
    const call = seen.calls
      .filter((c) => c.member === 'getObjectStructure')
      .at(-1);
    assert.deepStrictEqual(call?.args, ['CLAS/OC', 'ZCL_X']);
  });

  it('GetObjectStructure terse leaves the include of each component out; medium keeps it', async () => {
    const document = {
      'projectexplorer:objectstructure': {
        'projectexplorer:node': [
          {
            '@': {
              nodeid: '000002',
              parentid: '000001',
              objecttype: 'CLAS/OM',
              objectname: 'ZCL_X=========CM001',
              description: 'RUN',
            },
          },
        ],
      },
    };
    fakeClient = fakeClientOf({
      getObjectStructure: async () => okResponse(reading(document, '<x/>')),
    });
    const terse: any = await handleGetObjectStructure(context as any, {
      objectname: 'ZCL_X',
      objecttype: 'class',
    });
    const medium: any = await handleGetObjectStructure(context as any, {
      objectname: 'ZCL_X',
      objecttype: 'class',
      detail: 'medium',
    });
    assert.equal(
      terse.content[0].text,
      'tree:\n- class: ZCL_X\n  - CLAS/OM: RUN\n',
    );
    assert.equal(
      medium.content[0].text,
      'tree:\n- class: ZCL_X\n  - CLAS/OM: RUN (ZCL_X=========CM001)\n',
    );
  });

  // No row bound of the server's (#391): the required row_number, as given.
  it('GetSqlQuery calls getSqlQuery({sql_query, row_number}) with the row_number given', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetSqlQuery(context as any, {
      sql_query: 'SELECT 1',
      row_number: 3,
    });
    const call = seen.calls.filter((c) => c.member === 'getSqlQuery').at(-1);
    assert.deepStrictEqual(call?.args, [
      { sql_query: 'SELECT 1', row_number: 3 },
      { headers: DEFAULT_ADT_HEADERS['utils.getSqlQuery'] },
    ]);
  });

  it('GetTableContents calls getSqlQuery({sql_query: SELECT * FROM <table>, row_number: max_rows}), never getTableContents', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleGetTableContents(
      context as any,
      GetTableContents.inputSchema.parse({ table_name: 'ZT', max_rows: 7 }),
    );
    const call = seen.calls.filter((c) => c.member === 'getSqlQuery').at(-1);
    assert.deepStrictEqual(call?.args, [
      { sql_query: 'SELECT * FROM ZT', row_number: 7 },
      { headers: DEFAULT_ADT_HEADERS['utils.getSqlQuery'] },
    ]);
    assert.equal(
      seen.calls.some((c) => c.member === 'getTableContents'),
      false,
    );
  });

  it('ListTransports lists once, by the user asked for', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;
    await handleListTransports(context as any, {
      user: 'someone',
      modifiable_only: false,
    });

    // One request: the query by user, and no saved search configuration.
    assert.deepStrictEqual(
      seen.calls.map((c) => c.member),
      ['list'],
    );
    assert.deepStrictEqual(seen.calls.at(-1)?.args, [
      {
        user: 'SOMEONE',
        requestStatus: ['D', 'R'],
        requestType: ['K', 'W', 'T'],
      },
    ]);
  });

  it('GetObjectVersionDiff calls getVersions once, then getVersionSource once per version, by its list entry', async () => {
    const calls: Array<[string, unknown]> = [];
    const address = (id: string) =>
      `/sap/bc/adt/oo/classes/zcl_a/includes/main/versions/20260101000000/${id}/content`;
    fakeClient = {
      getClass: () => ({
        getVersions: async (config: unknown) => {
          calls.push(['getVersions', config]);
          return okResponse({
            document: '',
            versions: ['00002', '00001'].map((versionId) => ({
              versionId,
              contentUri: address(versionId),
            })),
          });
        },
        getVersionSource: async (uri: unknown) => {
          calls.push(['getVersionSource', uri]);
          return okResponse('');
        },
      }),
    };
    await handleGetObjectVersionDiff(context as any, {
      object_type: 'class',
      object_name: 'ZCL_A',
      version_id_from: '00001',
      version_id_to: '00002',
    });
    assert.deepStrictEqual(calls, [
      ['getVersions', { className: 'ZCL_A' }],
      ['getVersionSource', address('00001')],
      ['getVersionSource', address('00002')],
    ]);
  });
});

describe('GetEnhancements', () => {
  /**
   * The elements are read by the host's adt-clients member
   * (`readEnhancementElements`), with `analyseException` — not a request of
   * the handler's own.
   */
  for (const [object_type, object_name, factory, args] of [
    ['class', 'ZCL_X', 'getClass', [{ className: 'ZCL_X' }]],
    ['program', 'ZPROG', 'getProgram', [{ programName: 'ZPROG' }]],
    [
      'function_group',
      'ZFG',
      'getFunctionGroup',
      [{ functionGroupName: 'ZFG' }],
    ],
    ['program', 'SAPLZFG', 'getFunctionGroup', [{ functionGroupName: 'ZFG' }]],
  ] as const) {
    it(
      format(
        'a %s (%s) reads its elements through %s().readEnhancementElements',
        object_type,
        object_name,
        factory,
      ),
      async () => {
        const seen = recordAnalyse();
        fakeClient = seen.client;
        const result: any = await handleGetEnhancements(context as any, {
          object_name,
          object_type,
        });
        assert.equal(result.isError, false);
        assert.deepStrictEqual(seen.calls, [
          {
            member: 'readEnhancementElements',
            factory,
            analyse: analyseException,
            carriedAnalyse: true,
            args,
          },
        ]);
      },
    );
  }

  it('an include reads its elements through getInclude(), naming its main program', async () => {
    const seen = recordAnalyse({
      readMetadata: () =>
        '<include:abapInclude><include:contextRef adtcore:uri="/sap/bc/adt/functions/groups/svim" adtcore:type="FUGR/F" adtcore:name="SVIM"/></include:abapInclude>',
    });
    fakeClient = seen.client;
    const result: any = await handleGetEnhancements(context as any, {
      object_name: 'LSVIMTOP',
      object_type: 'include',
    });
    assert.equal(result.isError, false);
    assert.deepStrictEqual(
      seen.calls.map((c) => [c.factory, c.member]),
      [
        ['getInclude', 'readMetadata'],
        ['getInclude', 'readEnhancementElements'],
      ],
    );
    const elements = seen.calls[1];
    assert.equal(elements?.analyse, analyseException);
    assert.deepStrictEqual(elements?.args, [
      { includeName: 'LSVIMTOP' },
      { context: 'SAPLSVIM' },
    ]);
    assert.equal(
      JSON.parse(result.content[0].text).context,
      '/sap/bc/adt/functions/groups/svim',
    );
  });

  it('a refusal is the JSON failure payload, with step read enhancements', async () => {
    fakeClient = refusingClient('No authorization', {
      response: { status: 403, data: '' },
    } as any);
    const result: any = await handleGetEnhancements(context as any, {
      object_name: 'ZFOO',
      object_type: 'program',
    });
    assert.equal(result.isError, true);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.message, 'No authorization');
    assert.equal(payload.step, 'read enhancements');
  });
});

describe('resolveVersionedObject', () => {
  // Not a handler — a synchronous resolver with no call of its own. Tested on
  // its own contract: which client factory it picks per object_type, the
  // identity it binds to the history read, and its failure shape (a
  // function_module with no group name throws).
  const calls: Array<[string, unknown]> = [];
  const versionable = (factory: string) => () => ({
    getVersions: async (config: unknown) => {
      calls.push([factory, config]);
      return {
        ok: true,
        getResult: () => ({ value: { versions: [], document: '' } }),
      };
    },
    getVersionSource: async () => ({
      ok: true,
      getResult: () => ({ value: '' }),
    }),
  });
  const client = {
    getClass: versionable('getClass'),
    getProgram: versionable('getProgram'),
    getInterface: versionable('getInterface'),
    // A function module's history is read after its metadata names the
    // group given (#2): the document names ZFG.
    getFunctionModule: () => ({
      ...versionable('getFunctionModule')(),
      readMetadata: async (config: unknown) => {
        calls.push(['getFunctionModule.readMetadata', config]);
        return readsModuleIn('ZFG', 'ZFM')();
      },
    }),
    getTable: versionable('getTable'),
    getStructure: versionable('getStructure'),
    getDdl: versionable('getDdl'),
    getBehaviorDefinition: versionable('getBehaviorDefinition'),
    getMetadataExtension: versionable('getMetadataExtension'),
    getInclude: versionable('getInclude'),
  } as any;
  // The declared variant's client, tagged with it: an include's versions
  // are read on premise only.
  const served = { variant: 'onprem' as const, client };
  beforeEach(() => {
    calls.length = 0;
  });

  it('resolves an include by includeName on premise', async () => {
    const resolved = resolveVersionedObject(served, 'include', 'zinc');
    await resolved.getVersions({ analyse: analyseException });
    assert.deepStrictEqual(calls, [['getInclude', { includeName: 'ZINC' }]]);
  });

  it('refuses an include on a cloud client before anything is sent', () => {
    assert.throws(
      () =>
        resolveVersionedObject({ variant: 'cloud', client }, 'include', 'zinc'),
      (error: unknown) =>
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'serverRefusal') === 'variant_not_served',
    );
    assert.deepStrictEqual(calls, []);
  });

  it('resolves a class by className', async () => {
    const resolved = resolveVersionedObject(served, 'class', 'zcl_x');
    await resolved.getVersions({ analyse: analyseException });
    assert.deepStrictEqual(calls, [['getClass', { className: 'ZCL_X' }]]);
  });

  it('resolves a function_module, given its group', async () => {
    const resolved = resolveVersionedObject(
      served,
      'function_module',
      'zfm',
      'zfg',
    );
    await resolved.getVersions({ analyse: analyseException });
    assert.deepStrictEqual(calls, [
      [
        'getFunctionModule.readMetadata',
        { functionGroupName: 'ZFG', functionModuleName: 'ZFM' },
      ],
      [
        'getFunctionModule',
        { functionGroupName: 'ZFG', functionModuleName: 'ZFM' },
      ],
    ]);
  });

  it('resolves a function_module from GROUP|FM_NAME with no explicit group', async () => {
    const resolved = resolveVersionedObject(
      served,
      'function_module',
      'zfg|zfm',
    );
    await resolved.getVersions({ analyse: analyseException });
    assert.deepStrictEqual(calls, [
      [
        'getFunctionModule.readMetadata',
        { functionGroupName: 'ZFG', functionModuleName: 'ZFM' },
      ],
      [
        'getFunctionModule',
        { functionGroupName: 'ZFG', functionModuleName: 'ZFM' },
      ],
    ]);
  });

  it('throws for a function_module with no group name reachable', () => {
    assertThrows(
      () => resolveVersionedObject(served, 'function_module', 'zfm'),
      /function_group_name is required/,
    );
  });

  // An unknown object_type no longer reaches it: the kind is typed by the
  // version tools' projection (`VersionedKind`), so a domain does not compile
  // (`src/__tests__/typecheck/adtBoundary.typecheck.ts`).
});

describe('the members that accept an analyse strategy, which one is deliberately withheld, and the rest that never had one', () => {
  // Verified against the installed declarations, not the brief's list:
  // `AdtMessageClass.readMetadata` takes one and gets one; `AdtUtils.search`
  // (the one member the brief itself names) does NOT when reached through
  // the typed contract `getUtils(ourUtils)` hands back — see
  // `handleSearchObject.ts`'s own comment — and none of `getObjectStructure`,
  // `getAllTypes`, `getInactiveObjects`, `getSqlQuery`, `getTableContents`,
  // `fetchNodeStructure`, `getRequest().list()` or `getVersionSource` take
  // options at all. `scripts/check-analyse.ts` finds zero analyse-eligible
  // calls in every directory this task touched except `message_class/readonly`
  // (2, since fix round 1 — see below) and `table/readonly` (2, pre-existing)
  // — quoted in the task report.
  //
  // `AdtMessageClassMessage.read` is the one exception, and NOT because its
  // signature refuses `analyse` — `IAdtOperationOptions<E>` is right there in
  // its type. It is one of only two read-shaped members in the whole
  // distribution that ship their own default strategy (confirmed against the
  // shipped `AdtMessageClassMessage.js`): `options?.analyse ?? ((verdict,
  // answer) => { ... checks whether msgno is actually in the parsed class
  // document ...})`. Fix round 1, task 18 review: this file's original
  // `{ analyse: analyseException }` REPLACED that check — `analyseException`
  // only reads an `exc:exception` element, which a missing-msgno answer never
  // carries (ADT answers 200 with the unrelated whole-class document) — so a
  // request for a message that does not exist used to answer `success: true`
  // with that document, silently ignoring the `msgno` it echoed.
  // `parseMessageClass`, which the default's check is built from, is an
  // internal of the messageClass module and not part of this package's
  // public surface, so it cannot be composed with `analyseException` from
  // here; passing nothing and letting the shipped default stand is the fix,
  // in `GetMessageClassMessage.ts`.
  it('GetMessageClass hands getMessageClass().readMetadata its own analyse', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;

    await handleGetMessageClass(context as any, {
      message_class_name: 'zmc',
    });

    assert.equal(seen.countOf('readMetadata'), 1);
    assert.equal(seen.last?.carriedAnalyse, true);
    assert.equal(seen.last?.analyse, analyseException);
  });

  it('GetMessageClassMessage carries its msgno check into getMessageClassMessage().read — adt-clients 23 applies none of its own', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;

    await handleGetMessageClassMessage(context as any, {
      message_class_name: 'zmc',
      msgno: '001',
    });

    assert.equal(seen.countOf('read'), 1);
    assert.equal(seen.last?.carriedAnalyse, true);
    // `analyseMessageClassMessage(msgno)` builds a strategy per message.
    assert.equal(typeof seen.last?.analyse, 'function');
    assert.notEqual(seen.last?.analyse, analyseException);
  });

  it('SearchObject carries analyseException into search — interfaces-adt 11 gave every util member one', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;

    await handleSearchObject(context as any, { object_name: 'ZCL*' });

    assert.equal(seen.countOf('search'), 1);
    assert.equal(seen.last?.carriedAnalyse, true);
    assert.equal(seen.last?.analyse, analyseException);
  });
});

describe('GetObjectsByType, mapped from a real captured node-structure document', () => {
  // `read-object-tree-structure--02-nodestructure` is a real
  // `SEU_ADT_REPOSITORY_OBJ_NODE` document (a single BDEF terminal leaf) — see
  // `tests/fixtures/adt/README.md`. `nodeLevel` is `ourUtils`'s own `node`
  // reading (`packageWalk.ts`), applied here the way the real client applies
  // it, so this exercises the handler against the actual shape the reading
  // produces rather than a hand-built `NodeLevel` that might not match it.
  it('answers a real object under the requested node', async () => {
    const body = corpusBody('read-object-tree-structure--02-nodestructure');
    const level = nodeLevelOfXml(body);
    fakeClient = fakeClientOf({
      fetchNodeStructure: async () => okResponse(level),
    });

    const result: any = await handleGetObjectsByType(context as any, {
      parent_name: 'ZMCP_SHR_I_ROOT',
      parent_tech_name: 'ZMCP_SHR_I_ROOT',
      parent_type: 'BDEF/BDO',
      node_id: '000032',
    });

    assert.equal(result.isError, false);
    assert.ok(result.content[0].text.includes('ZMCP_SHR_I_ROOT'));
    assert.ok(result.content[0].text.includes('BDEF/BDO'));
  });
});

describe('GetObjectsByType and GetObjectsList agree on the objectsListCache row shape', () => {
  // The bug this guarded (round 1): the two handlers wrote different key
  // CASINGS, so `handleGetObjectNodeFromCache` found nothing either wrote.
  // The bug found in round 2's re-review: fixed the casing but then dropped
  // `TECH_NAME`/`OBJECT_URI` entirely rather than reading them — `ourUtils`'s
  // `node` reading (`nodeLevel`, `packageWalk.ts`) carries both; they were
  // never traded away, only the description was added. `nodeLevel` fed real
  // bytes here (`read-object-tree-structure--05-nodestructure`, a function
  // group) rather than a hand-built level, because it is the one captured
  // fixture where the technical name genuinely differs from the object name
  // — `ZMCP_SHR_FGRP` / `SAPLZMCP_SHR_FGRP` — the exact case a fabricated or
  // absent `TECH_NAME` cannot round-trip.
  const level = nodeLevelOfXml(
    corpusBody('read-object-tree-structure--05-nodestructure'),
  );
  // Read straight from the fixture body, NOT off `level.objects` — deriving
  // the expected URI from the same `nodeLevel()` call under test would make
  // a regression that drops `uri` invisible (both sides go `undefined`
  // together). Verified: reverted this to `level.objects.find(...).uri` and
  // separately deleted `nodeLevel`'s `uri` field — the test still passed.
  const FUGR_URI = '/sap/bc/adt/functions/groups/zmcp_shr_fgrp';

  it('write compatible row shapes, TECH_NAME and OBJECT_URI included, for the same underlying object', async () => {
    fakeClient = fakeClientOf({
      fetchNodeStructure: async () => okResponse(level),
    });

    await handleGetObjectsByType(context as any, {
      parent_name: 'ZMCP_SHR_PKG',
      parent_tech_name: 'ZMCP_SHR_PKG',
      parent_type: 'DEVC/K',
      node_id: '28',
    });
    const byTypeRow = listOf(
      child(objectsListCache.getCache(), 'objects'),
    ).find((o) => child(o, 'OBJECT_NAME') === 'ZMCP_SHR_FGRP');

    await handleGetObjectsList(context as any, {
      parent_name: 'ZMCP_SHR_PKG',
      parent_tech_name: 'ZMCP_SHR_PKG',
      parent_type: 'DEVC/K',
    });
    const listRow = listOf(child(objectsListCache.getCache(), 'objects')).find(
      (o) => child(o, 'OBJECT_NAME') === 'ZMCP_SHR_FGRP',
    );

    const expected = {
      OBJECT_TYPE: 'FUGR/F',
      OBJECT_NAME: 'ZMCP_SHR_FGRP',
      TECH_NAME: 'SAPLZMCP_SHR_FGRP',
      OBJECT_URI: FUGR_URI,
      DESCRIPTION: 'Shared FUGR for include/FM tests',
    };
    assert.deepStrictEqual(byTypeRow, expected);
    // GetObjectsList's pass 1 takes no description (the owner's decision);
    // its identity fields are the same row.
    const { DESCRIPTION: _description, ...identity } = expected;
    assert.deepStrictEqual(listRow, identity);
  });

  it('GetObjectNodeFromCache finds a row either handler wrote, by its real technical name', async () => {
    fakeClient = fakeClientOf({
      fetchNodeStructure: async () => okResponse(level),
    });
    await handleGetObjectsList(context as any, {
      parent_name: 'ZMCP_SHR_PKG',
      parent_tech_name: 'ZMCP_SHR_PKG',
      parent_type: 'DEVC/K',
    });

    const lookupContext = {
      connection: { makeAdtRequest: async () => ({ data: 'stub' }) } as any,
      logger: undefined,
    };
    const result: any = await handleGetObjectNodeFromCache(
      lookupContext as any,
      {
        object_type: 'FUGR/F',
        object_name: 'ZMCP_SHR_FGRP',
        tech_name: 'SAPLZMCP_SHR_FGRP',
      },
    );

    assert.equal(result.content[0].type, 'json');
    assert.equal(result.content[0].json.OBJECT_TYPE, 'FUGR/F');
    assert.equal(result.content[0].json.OBJECT_NAME, 'ZMCP_SHR_FGRP');
    assert.equal(result.content[0].json.OBJECT_URI, FUGR_URI);
  });
});

describe('GetObjectInfo, mapped from a real matched pair of captured node-structure documents', () => {
  // Fixtures 01 and 02 are a real two-step exchange against the SAME
  // package: step 1 queries `parent_type=DEVC/K, parent_name=ZMCP_SHR_PKG`
  // with no node id (the root — its `DATA.OBJECT_TYPES` lists `BDEF/BDO`
  // at `NODE_ID: "000031"`); step 2 re-queries the identical parent with
  // `node_id=31` and answers one BDEF object. This is exactly the two-tier
  // walk `buildTree` runs, so the mock below answers per `nodeId` rather
  // than a single canned response — real bytes for both tiers, not one.
  it('answers the root two-tier tree for a real package', async () => {
    const LEAF_META =
      '<?xml version="1.0" encoding="utf-8"?><adtcore:mainObject xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZMCP_SHR_I_ROOT" adtcore:description="From the leaf metadata"/>';
    const rootBody = corpusBody('read-object-tree-structure--01-nodestructure');
    const bdefBody = corpusBody('read-object-tree-structure--02-nodestructure');
    fakeClient = fakeClientOf({
      fetchNodeStructure: async (...args: any[]) => {
        const options = args[2] as { nodeId?: string } | undefined;
        if (!options?.nodeId) return okResponse(nodeLevelOfXml(rootBody));
        if (options.nodeId === '31') {
          return okResponse(nodeLevelOfXml(bdefBody));
        }
        // The other six type folders fixture 01 lists have no captured
        // response — answered empty rather than invented.
        return okResponse(nodeLevelOfXml(''));
      },
      // Each leaf's metadata: its description, on both paths.
      readMetadata: async () => okResponse(reading(LEAF_META, LEAF_META)),
    });

    // The sequential reads: a destination known to have no communication
    // batch. The leaf descriptions are the leaves' metadata's, as on the
    // batched walk (`unit/batch/packageWalks.test.ts`).
    const notServed = createBatchAvailability();
    notServed.noteOuterStatus(404);
    const read = async (describe: boolean) => {
      const result: any = await handleGetObjectInfo(
        { ...context, batchAvailability: notServed } as any,
        {
          detail: 'full',
          parent_type: 'DEVC/K',
          parent_name: 'ZMCP_SHR_PKG',
          enrich: false, // isolate the tree walk from SearchObject enrichment
          ...(describe ? { include_descriptions: true } : {}),
        },
      );
      assert.equal(result.isError, false);
      const tree = JSON.parse(result.content[0].text);
      assert.equal(tree.OBJECT_TYPE, 'DEVC/K');
      assert.equal(tree.OBJECT_NAME, 'ZMCP_SHR_PKG');
      const bdef = tree.CHILDREN.find(
        (c: any) => c.OBJECT_NAME === 'ZMCP_SHR_I_ROOT',
      );
      assert.notEqual(bdef, undefined);
      assert.equal(bdef.OBJECT_TYPE, 'BDEF/BDO');
      return bdef;
    };

    // Asked for: the leaf's metadata's description, not the node
    // structure's.
    assert.equal(
      (await read(true)).OBJECT_DESCRIPTION,
      'From the leaf metadata',
    );
    // Not asked for: none, though the captured document carries one — the
    // batched path answers none either.
    assert.ok(bdefBody.includes('Shared BDEF'));
    assert.equal('OBJECT_DESCRIPTION' in (await read(false)), false);
  });
});

describe('ListTransports, mapped from a real captured transport list', () => {
  // `read-transport-list-structure--01-cts-transportrequests` is a real
  // `tm:root` response, re-captured 2026-09-16 when the system had one
  // modifiable request in it. The empty shape keeps its coverage in the
  // #168 regression guard (`parseTransportListXml.test.ts`).
  const body = corpusBody(
    'read-transport-list-structure--01-cts-transportrequests',
  );
  // The listing read through the result set the handler passes, as
  // adt-clients reads it: the reading is the handler's choice.
  const listing = () => ({
    getRequest: (set: { list: (answer: unknown) => unknown }) => ({
      list: async () =>
        okResponse(
          set.list({ status: 200, statusText: 'OK', headers: {}, data: body }),
        ),
    }),
  });

  it('answers every request the captured document holds, whoever asked', async () => {
    for (const args of [
      { user: 'SAPUSER01' },
      { user: 'SOMEBODY_ELSE' },
      { user: 'SOMEBODY_ELSE', modifiable_only: false },
    ]) {
      fakeClient = listing();

      const result: any = await handleListTransports(context as any, {
        ...args,
        detail: 'medium',
      });

      assert.equal(result.isError, false);
      const payload = JSON.parse(result.content[0].text);
      assert.deepStrictEqual(payload, {
        success: true,
        count: 1,
        transports: [
          {
            number: 'TRLK900438',
            description: 'adt-clients integration tests',
            type: 'K',
            status: 'D',
            owner: 'SAPUSER01',
            target: '',
          },
        ],
      });
    }
  });
});

/**
 * The high-tier `Get*` handlers (task 18): twenty-nine handlers under each
 * object family's `high` directory. Each answers from one call: `.read()`
 * (the source part), or `.readMetadata()` where v19 dropped `.read()` for a
 * family (`Domain`, `DataElement`, `Package` have no source
 * resource of their own); `part: 'metadata'` is in
 * `readTools/getPartMapping.test.ts`. The six unit-test readers
 * (`GetUnitTest`/`GetCdsUnitTest` and their `Status`/`Result` halves) reach
 * `getStatus`/`getResult` on `AdtUnitTest`/`AdtCdsUnitTest`, not `read` —
 * the v18 convenience `.read({runId})` this family used no longer exists —
 * and neither of those two members takes an options object at all, so they
 * carry no `analyse` (see each handler's own comment).
 *
 * `refusingClient` answers a refusal for any factory and any member, so this
 * proves each handler surfaces a refusal through the adapter without
 * proving which member it called — same limitation the top `it.each` in
 * this file already documents for its own rows.
 */
describe('the high-tier Get*/List* handlers answer through the adapter and surface a refusal', () => {
  for (const [_n, handler, args] of [
    ['GetClass', handleGetClass, { class_name: 'ZCL_X' }],
    ['GetDomain', handleGetDomain, { domain_name: 'ZD' }],
    ['GetTable', handleGetTable, { table_name: 'ZT' }],
    ['GetStructure', handleGetStructure, { structure_name: 'ZS' }],
    ['GetProgram', handleGetProgram, { program_name: 'ZP' }],
    ['GetInterface', handleGetInterface, { interface_name: 'ZIF' }],
    ['GetDdl', handleGetDdl, { ddl_name: 'ZDDL' }],
    ['GetDataElement', handleGetDataElement, { data_element_name: 'ZDE' }],
    ['GetPackage', handleGetPackage, { package_name: 'ZPKG' }],
    ['GetMessageClass', handleGetMessageClass, { message_class_name: 'ZMC' }],
    [
      'GetMessageClassMessage',
      handleGetMessageClassMessage,
      { message_class_name: 'ZMC', msgno: '001' },
    ],
    [
      'GetFunctionGroup',
      handleGetFunctionGroup,
      { function_group_name: 'ZFG' },
    ],
    [
      'GetFunctionModule',
      handleGetFunctionModule,
      { function_module_name: 'ZFM', function_group_name: 'ZFG' },
    ],
    [
      'GetServiceBinding',
      handleGetServiceBinding,
      { service_binding_name: 'ZSB' },
    ],
    ['ListServiceBindingTypes', handleListServiceBindingTypes, {}],
    [
      'GetServiceDefinition',
      handleGetServiceDefinition,
      { service_definition_name: 'ZSD' },
    ],
    [
      'GetMetadataExtension',
      handleGetMetadataExtension,
      { metadata_extension_name: 'ZME' },
    ],
    [
      'GetBehaviorDefinition',
      handleGetBehaviorDefinition,
      { behavior_definition_name: 'ZBD' },
    ],
    [
      'GetBehaviorImplementation',
      handleGetBehaviorImplementation,
      { behavior_implementation_name: 'ZBI' },
    ],
    ['GetLocalTypes', handleGetLocalTypes, { class_name: 'ZCL_X' }],
    ['GetLocalDefinitions', handleGetLocalDefinitions, { class_name: 'ZCL_X' }],
    ['GetLocalMacros', handleGetLocalMacros, { class_name: 'ZCL_X' }],
    ['GetLocalTestClass', handleGetLocalTestClass, { class_name: 'ZCL_X' }],
    ['GetUnitTest', handleGetUnitTest, { run_id: 'r1' }],
    ['GetUnitTestStatus', handleGetUnitTestStatus, { run_id: 'r1' }],
    ['GetUnitTestResult', handleGetUnitTestResult, { run_id: 'r1' }],
    ['GetCdsUnitTest', handleGetCdsUnitTest, { run_id: 'r1' }],
    ['GetCdsUnitTestStatus', handleGetCdsUnitTestStatus, { run_id: 'r1' }],
    ['GetCdsUnitTestResult', handleGetCdsUnitTestResult, { run_id: 'r1' }],
  ]) {
    it(
      format('%s answers through the adapter and surfaces a refusal', _n),
      async () => {
        fakeClient = refusingClient('Not found');
        const result: any = await (handler as any)(context as any, args);
        assert.equal(result.isError, true);
        assert.equal(JSON.parse(result.content[0].text).message, 'Not found');
      },
    );
  }
});

/**
 * Fix round 1: the refusal-only rows above pin only the failure envelope —
 * a handler pointed at a wrong-but-still-refusing member, or one that
 * dropped its strategy entirely, would pass every row above too. This is
 * the bar the sibling read tests already set (`domainLow.test.ts`,
 * `readHandlersSuccessMapping.test.ts`'s own "the two members..." block):
 * one recorded row per handler naming the factory, the member, the
 * identity arguments the caller's own input maps to, and the strategy's
 * identity where the signature accepts one — its deliberate absence where
 * it does not.
 *
 * Handlers whose call is a single, ordinary `read`/`readMetadata` — no
 * bounded polling, no group-verification gate to defeat — are table-driven
 * below. Three that carry the identity in a POSITIONAL argument rather than
 * a config object (`getStatus`, `getServiceBindingTypes`), and the four
 * whose own `readGivenRun` read needs a fake client that actually
 * answers a finished run to ever reach its second call, are each their own
 * `it` further down.
 */
describe('the high-tier Get* handlers call the member the brief names, with the arguments the caller gave', () => {
  const rows: Array<{
    name: string;
    handler: (context: unknown, args: unknown) => Promise<unknown>;
    args: Record<string, unknown>;
    factory: string;
    member: string;
    identity: Record<string, unknown>;
    hasAnalyse: boolean | 'own';
  }> = [
    {
      name: 'GetClass',
      handler: handleGetClass as any,
      args: { class_name: 'zcl_x' },
      factory: 'getClass',
      member: 'read',
      identity: { className: 'ZCL_X' },
      hasAnalyse: true,
    },
    {
      name: 'GetDomain',
      handler: handleGetDomain as any,
      args: { domain_name: 'zd' },
      factory: 'getDomain',
      member: 'readMetadata',
      identity: { domainName: 'ZD' },
      hasAnalyse: true,
    },
    {
      name: 'GetTable',
      handler: handleGetTable as any,
      args: { table_name: 'zt' },
      factory: 'getTable',
      member: 'read',
      identity: { tableName: 'ZT' },
      hasAnalyse: true,
    },
    {
      name: 'GetStructure',
      handler: handleGetStructure as any,
      args: { structure_name: 'zs' },
      factory: 'getStructure',
      member: 'read',
      identity: { structureName: 'ZS' },
      hasAnalyse: true,
    },
    {
      name: 'GetProgram',
      handler: handleGetProgram as any,
      args: { program_name: 'zp' },
      factory: 'getProgram',
      member: 'read',
      identity: { programName: 'ZP' },
      hasAnalyse: true,
    },
    {
      name: 'GetInterface',
      handler: handleGetInterface as any,
      args: { interface_name: 'zif' },
      factory: 'getInterface',
      member: 'read',
      identity: { interfaceName: 'ZIF' },
      hasAnalyse: true,
    },
    {
      name: 'GetDdl',
      handler: handleGetDdl as any,
      args: { ddl_name: 'zddl' },
      factory: 'getDdl',
      member: 'read',
      identity: { ddlName: 'ZDDL' },
      hasAnalyse: true,
    },
    {
      name: 'GetDataElement',
      handler: handleGetDataElement as any,
      args: { data_element_name: 'zde' },
      factory: 'getDataElement',
      member: 'readMetadata',
      identity: { dataElementName: 'ZDE' },
      hasAnalyse: true,
    },
    {
      name: 'GetPackage',
      handler: handleGetPackage as any,
      args: { package_name: 'zpkg' },
      factory: 'getPackage',
      member: 'readMetadata',
      identity: { packageName: 'ZPKG' },
      hasAnalyse: true,
    },
    {
      name: 'GetMessageClass',
      handler: handleGetMessageClass as any,
      args: { message_class_name: 'zmc' },
      factory: 'getMessageClass',
      member: 'readMetadata',
      identity: { name: 'ZMC' },
      hasAnalyse: true,
    },
    {
      name: 'GetMessageClassMessage',
      handler: handleGetMessageClassMessage as any,
      args: { message_class_name: 'zmc', msgno: '001' },
      factory: 'getMessageClassMessage',
      member: 'read',
      identity: { className: 'ZMC', msgno: '001' },
      // Its own strategy — `analyseMessageClassMessage(msgno)`, the msgno
      // check adt-clients 22 applied inside the member.
      hasAnalyse: 'own',
    },
    {
      name: 'GetFunctionGroup',
      handler: handleGetFunctionGroup as any,
      args: { function_group_name: 'zfg' },
      factory: 'getFunctionGroup',
      member: 'read',
      identity: { functionGroupName: 'ZFG' },
      hasAnalyse: true,
    },
    {
      name: 'GetServiceBinding',
      handler: handleGetServiceBinding as any,
      args: { service_binding_name: 'zsb' },
      factory: 'getServiceBinding',
      member: 'read',
      identity: { bindingName: 'ZSB' },
      hasAnalyse: true,
    },
    {
      name: 'GetServiceDefinition',
      handler: handleGetServiceDefinition as any,
      args: { service_definition_name: 'zsd' },
      factory: 'getServiceDefinition',
      member: 'read',
      identity: { serviceDefinitionName: 'ZSD' },
      hasAnalyse: true,
    },
    {
      name: 'GetMetadataExtension',
      handler: handleGetMetadataExtension as any,
      args: { metadata_extension_name: 'zme' },
      factory: 'getMetadataExtension',
      member: 'read',
      identity: { name: 'ZME' },
      hasAnalyse: true,
    },
    {
      name: 'GetBehaviorDefinition',
      handler: handleGetBehaviorDefinition as any,
      args: { behavior_definition_name: 'zbd' },
      factory: 'getBehaviorDefinition',
      member: 'read',
      identity: { name: 'ZBD' },
      hasAnalyse: true,
    },
    {
      name: 'GetBehaviorImplementation',
      handler: handleGetBehaviorImplementation as any,
      args: { behavior_implementation_name: 'zbi' },
      factory: 'getBehaviorImplementation',
      member: 'read',
      identity: { className: 'ZBI' },
      hasAnalyse: true,
    },
    {
      name: 'GetLocalTypes',
      handler: handleGetLocalTypes as any,
      args: { class_name: 'zcl_x' },
      factory: 'getLocalTypes',
      member: 'read',
      identity: { className: 'ZCL_X' },
      hasAnalyse: true,
    },
    {
      name: 'GetLocalDefinitions',
      handler: handleGetLocalDefinitions as any,
      args: { class_name: 'zcl_x' },
      factory: 'getLocalDefinitions',
      member: 'read',
      identity: { className: 'ZCL_X' },
      hasAnalyse: true,
    },
    {
      name: 'GetLocalMacros',
      handler: handleGetLocalMacros as any,
      args: { class_name: 'zcl_x' },
      factory: 'getLocalMacros',
      member: 'read',
      identity: { className: 'ZCL_X' },
      hasAnalyse: true,
    },
    {
      name: 'GetLocalTestClass',
      handler: handleGetLocalTestClass as any,
      args: { class_name: 'zcl_x' },
      factory: 'getLocalTestClass',
      member: 'read',
      identity: { className: 'ZCL_X' },
      hasAnalyse: true,
    },
  ];

  for (const {
    name,
    handler,
    args,
    factory,
    member,
    identity,
    hasAnalyse,
  } of rows) {
    it(`${name} calls the right factory and member, with the caller's own identity, and its strategy exactly where the signature accepts one`, async () => {
      const seen = recordAnalyse();
      fakeClient = seen.client;

      await handler(context as any, args);

      const call = seen.calls.filter((c) => c.member === member).at(-1);
      assert.equal(call?.factory, factory);
      assert.deepStrictEqual(call?.args[0], identity);
      assert.equal(call?.carriedAnalyse, hasAnalyse !== false);
      if (hasAnalyse === true) assert.equal(call?.analyse, analyseException);
      // A strategy of the call's own — `analyseMessageClassMessage(msgno)`.
      if (hasAnalyse === 'own') assert.equal(typeof call?.analyse, 'function');
    });
  }

  it('ListServiceBindingTypes calls getServiceBinding().getServiceBindingTypes() with no arguments at all', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;

    await handleListServiceBindingTypes(context as any, {});

    const call = seen.calls
      .filter((c) => c.member === 'getServiceBindingTypes')
      .at(-1);
    assert.equal(call?.factory, 'getServiceBinding');
    assert.deepStrictEqual(call?.args, []);
    assert.equal(call?.carriedAnalyse, true);
    assert.equal(call?.analyse, analyseException);
  });

  it('GetUnitTestStatus calls getStatus(run_id, with_long_polling) on the class runner', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;

    await handleGetUnitTestStatus(context as any, { run_id: 'r1' });

    const call = seen.calls.filter((c) => c.member === 'getStatus').at(-1);
    assert.equal(call?.factory, 'getClassTestRunner');
    assert.deepStrictEqual(call?.args, ['r1', true]);
    assert.equal(call?.carriedAnalyse, true);
    assert.equal(call?.analyse, analyseException);
  });

  it('GetCdsUnitTestStatus calls getStatus(run_id, with_long_polling) on the class runner', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;

    await handleGetCdsUnitTestStatus(context as any, { run_id: 'r1' });

    const call = seen.calls.filter((c) => c.member === 'getStatus').at(-1);
    assert.equal(call?.factory, 'getClassTestRunner');
    assert.deepStrictEqual(call?.args, ['r1', true]);
    assert.equal(call?.carriedAnalyse, true);
    assert.equal(call?.analyse, analyseException);
  });
});

/**
 * `GetFunctionModule`, mapped from the real captured source: the module's
 * metadata through getFunctionModule() at the group the caller gave, its
 * group checked (#2), then one `read` there, the source under source.
 */
describe('GetFunctionModule, mapped from a real captured source', () => {
  it('reads the metadata, then the source, through getFunctionModule(), and answers the real source under source', async () => {
    const source = corpusBody(
      'read-function-module-source-text--01-read-source',
    );
    const calls: Array<{ member: string; args: unknown[] }> = [];
    const double = fakeClientOfWithFactory({
      readMetadata: async (...args: unknown[]) => {
        calls.push({ member: 'readMetadata', args });
        return okResponse(
          verbatim({
            data: corpusBody(
              'read-metadata-function-module--01-fmodules-zmcpshrfm',
            ),
            status: 200,
          } as any),
        );
      },
      read: async (...args: unknown[]) => {
        calls.push({ member: 'read', args });
        return okResponse(structured({ data: source, status: 200 } as any));
      },
    });
    fakeClient = double.client;

    const result: any = await handleGetFunctionModule(context as any, {
      function_module_name: 'z_mcp_shr_fm',
      function_group_name: 'zmcp_shr_fgrp',
    });

    assert.equal(result.isError, false);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.function_module_name, 'Z_MCP_SHR_FM');
    assert.equal(payload.function_group_name, 'ZMCP_SHR_FGRP');
    // SAP's CRLF line ends answered as LF.
    assert.equal(payload.source, source.split('\r\n').join('\n'));
    assert.equal(double.factory, 'getFunctionModule');

    assert.deepStrictEqual(
      calls.map((c) => c.member),
      ['readMetadata', 'read'],
    );
    assert.deepStrictEqual(calls[1]?.args[0], {
      functionModuleName: 'Z_MCP_SHR_FM',
      functionGroupName: 'ZMCP_SHR_FGRP',
    });
    const readOptions = calls[1]?.args.at(-1) as
      | { analyse?: unknown }
      | undefined;
    assert.equal(readOptions?.analyse, analyseException);
  });
});

/**
 * Fix round 1: two behaviours the failure-envelope rows and the identity
 * table above both let pass unpinned — deleting either one changed nothing
 * in any test that existed before this block.
 */
describe('two behaviours unpinned before fix round 1', () => {
  // Reverting `handleGetPackage.ts` to drop `version` from the
  // call (while still echoing the caller's own `version` in the answer, the
  // way it did before this fix) fails this test with `Expected: "inactive",
  // Received: undefined` — checked before writing it down here.
  it('GetPackage passes the caller-requested version to readMetadata', async () => {
    const seen = recordAnalyse();
    fakeClient = seen.client;

    await handleGetPackage(context as any, {
      package_name: 'zpkg',
      version: 'inactive',
    });

    const call = seen.calls.filter((c) => c.member === 'readMetadata').at(-1);
    const options = call?.args.at(-1) as { version?: string } | undefined;
    assert.equal(options?.version, 'inactive');
  });

  // SAP ignores the group of the address (#2): the module's metadata is read
  // at the group given, its `containerRef` compared, then one `read` there.
  it('GetFunctionModule reads the metadata, then the source, at the group given', async () => {
    const seen = recordAnalyse({
      readMetadata: () => {
        const document = corpusBody(
          'read-metadata-function-module--01-fmodules-zmcpshrfm',
        );
        return { value: document, raw: document, status: 200 };
      },
    });
    fakeClient = seen.client;

    await handleGetFunctionModule(context as any, {
      function_module_name: 'z_mcp_shr_fm',
      function_group_name: 'zmcp_shr_fgrp',
    });

    assert.deepStrictEqual(
      seen.calls.map((c) => c.member),
      ['readMetadata', 'read'],
    );
    for (const call of seen.calls) {
      assert.deepStrictEqual(call.args[0], {
        functionModuleName: 'Z_MCP_SHR_FM',
        functionGroupName: 'ZMCP_SHR_FGRP',
      });
    }
  });
});

/**
 * Fix round 1's main finding: `GetUnitTest`/`GetUnitTestResult`/
 * `GetCdsUnitTest`/`GetCdsUnitTestResult` reconstruct the v18 convenience
 * `.read({runId})` (a long-polled status read, only fetching the result once
 * `<aunit:progress status="FINISHED"/>` is seen) rather than a naive
 * `pair(getStatus, getResult)`. These tests exist to fail if that
 * reconstruction regresses to the naive shape: an empty/refused result
 * silently becoming a success, a not-yet-finished run's result being
 * fetched at all, or a status refusal being discarded once a result call
 * was attempted.
 *
 * `GetUnitTest`/`GetUnitTestStatus`/`GetUnitTestResult` use the two real
 * captured fixtures for a passing run (`unittest-run-passing--02-runs-*`,
 * the status; `--03-results-*`, the result). No fixture in the corpus
 * captures a CDS run or a still-running (non-`FINISHED`) status, so
 * `GetCdsUnitTest*`'s own tests use synthetic markers, named as such rather
 * than presented as corpus evidence. What a reader answers for each status
 * SAP gives — one read each — is `runWait.test.ts`'s, over the real adt-clients.
 */
describe('the unit-test Get* handlers reconstruct poll-then-fetch, never masking a refusal or an unfinished run', () => {
  const passingStatus = corpusBody(
    'unittest-run-passing--02-runs-fa53c505dd7b1fd1abb8599833a05d44',
  );
  const passingResult = corpusBody(
    'unittest-run-passing--03-results-fa53c505dd7b1fd1abb8599833a05d44',
  );

  it('GetUnitTest answers a real finished run from the captured status+result fixtures, and calls both members through the class runner', async () => {
    const getStatus = mock.fn(async () =>
      okResponse(structured({ data: passingStatus, status: 200 } as any)),
    );
    const getResult = mock.fn(async () =>
      okResponse(structured({ data: passingResult, status: 200 } as any)),
    );
    const double = fakeClientOfWithFactory({ getStatus, getResult });
    fakeClient = double.client;

    const result: any = await handleGetUnitTest(context as any, {
      run_id: 'FA53C505DD7B1FD1ABB8599833A05D44',
    });

    assert.equal(result.isError, false);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.finished, true);
    assert.equal(payload.run_id, 'FA53C505DD7B1FD1ABB8599833A05D44');
    assert.ok(JSON.stringify(payload.run_result).includes('TEST_METHOD'));
    // A finished run is read once, without long polling (#3).
    assert.ok(
      getStatus.mock.calls.some((c) =>
        isDeepStrictEqual(c.arguments, [
          'FA53C505DD7B1FD1ABB8599833A05D44',
          false,
          { analyse: analyseException },
        ]),
      ),
    );
    assert.ok(
      getResult.mock.calls.some((c) =>
        isDeepStrictEqual(c.arguments, [
          'FA53C505DD7B1FD1ABB8599833A05D44',
          {
            analyse: analyseException,
          },
        ]),
      ),
    );
    // Read AFTER invoking the handler — `factory` is a getter on the
    // double, and destructuring it eagerly captures `undefined` (the value
    // before any factory was ever accessed).
    assert.equal(double.factory, 'getClassTestRunner');
  });

  it('GetUnitTest surfaces a refused result as an error once the run is confirmed finished, not success with an empty result', async () => {
    const getStatus = mock.fn(async () =>
      okResponse(structured({ data: passingStatus, status: 200 } as any)),
    );
    const getResult = mock.fn(async () =>
      refusedResponse('Result not available'),
    );
    fakeClient = fakeClientOf({ getStatus, getResult });

    const result: any = await handleGetUnitTest(context as any, {
      run_id: 'r1',
    });

    assert.equal(result.isError, true);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.message, 'Result not available');
    assert.ok(!result.content[0].text.includes('"success": true'));
  });

  it('GetUnitTest surfaces a refused status as an error without ever calling getResult', async () => {
    const getStatus = mock.fn(async () =>
      refusedResponse('Status endpoint down'),
    );
    const getResult = mock.fn(async () => {
      throw new Error('must not be called — status itself refused');
    });
    fakeClient = fakeClientOf({ getStatus, getResult });

    const result: any = await handleGetUnitTest(context as any, {
      run_id: 'r1',
    });

    assert.equal(result.isError, true);
    assert.equal(
      JSON.parse(result.content[0].text).message,
      'Status endpoint down',
    );
    assert.equal(getResult.mock.callCount(), 0);
  });

  it('GetUnitTestResult answers the real captured result once the real captured status says FINISHED', async () => {
    const getStatus = mock.fn(async () =>
      okResponse(structured({ data: passingStatus, status: 200 } as any)),
    );
    const getResult = mock.fn(async () =>
      okResponse(structured({ data: passingResult, status: 200 } as any)),
    );
    fakeClient = fakeClientOf({ getStatus, getResult });

    const result: any = await handleGetUnitTestResult(context as any, {
      run_id: 'r1',
    });

    assert.equal(result.isError, false);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.finished, true);
    assert.ok(JSON.stringify(payload.run_result).includes('TEST_METHOD'));
  });

  // CDS variants: `AdtCdsUnitTest extends AdtUnitTest` and inherits both
  // members unchanged, so these exercise the identical `readGivenRun`
  // path through a different factory — synthetic markers throughout, since
  // no CDS run is captured in the corpus.
  const cdsStatus =
    '<?xml version="1.0" encoding="utf-8"?><aunit:run xmlns:aunit="http://www.sap.com/adt/api/aunit"><aunit:progress status="FINISHED" percentage="100"/></aunit:run>';
  const cdsResult =
    '<?xml version="1.0" encoding="utf-8"?><aunit:runResult xmlns:aunit="http://www.sap.com/adt/aunit">CDS RESULT MARKER (no fixture)</aunit:runResult>';

  it('GetCdsUnitTest answers finished:true from a synthetic FINISHED status, and calls both members through the class runner', async () => {
    const getStatus = mock.fn(async () =>
      okResponse(structured({ data: cdsStatus, status: 200 } as any)),
    );
    const getResult = mock.fn(async () =>
      okResponse(structured({ data: cdsResult, status: 200 } as any)),
    );
    const double = fakeClientOfWithFactory({ getStatus, getResult });
    fakeClient = double.client;

    const result: any = await handleGetCdsUnitTest(context as any, {
      run_id: 'r1',
    });

    assert.equal(result.isError, false);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.finished, true);
    // Read AFTER invoking the handler — see the comment on the analogous
    // assertion in `GetUnitTest`'s own test above.
    assert.equal(double.factory, 'getClassTestRunner');
    assert.ok(
      getStatus.mock.calls.some((c) =>
        isDeepStrictEqual(c.arguments, [
          'r1',
          false,
          {
            analyse: analyseException,
          },
        ]),
      ),
    );
    assert.ok(
      getResult.mock.calls.some((c) =>
        isDeepStrictEqual(c.arguments, [
          'r1',
          {
            analyse: analyseException,
          },
        ]),
      ),
    );
  });

  it('GetCdsUnitTestResult answers finished:true from a synthetic finished run', async () => {
    const getStatusFinished = mock.fn(async () =>
      okResponse(structured({ data: cdsStatus, status: 200 } as any)),
    );
    const getResultSpy = mock.fn(async () =>
      okResponse(structured({ data: cdsResult, status: 200 } as any)),
    );
    fakeClient = fakeClientOf({
      getStatus: getStatusFinished,
      getResult: getResultSpy,
    });

    const finished: any = await handleGetCdsUnitTestResult(context as any, {
      run_id: 'r1',
    });
    assert.equal(JSON.parse(finished.content[0].text).finished, true);
  });
});
