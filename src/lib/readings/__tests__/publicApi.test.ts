import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AdtMessage,
  AdtRefusal,
  AdtSourcePoint,
  AdtSourcePosition,
  IAdtActivationFailure,
  IAdtMessageFailure,
  IAdtStillInactive,
} from '../index';
import * as api from '../index';
import type {
  AdtActivationFacts,
  AdtActivationRefusal,
} from '../refusals/read';
import { rawOf } from '../result';
import { assertEqual } from './helpers/assertions';
import { each } from './helpers/eachTitle';

/**
 * The entry point, as the lib's code sees it: the names the server uses.
 *
 * The other files import from the modules directly, which is convenient and
 * proves nothing about the barrel: a name left out of `index.ts` compiles
 * everywhere inside the package and is simply missing from the published one.
 * The failure mode is invisible until somebody installs it.
 */
describe('the index', () => {
  it('exports every strategy and reading the server uses, callable', () => {
    const expected = [
      'ACTIVATION_RUNS_COLLECTION',
      'analyseActivation',
      'analyseCdsTestDoubles',
      'analyseCheck',
      'analyseCheckRun',
      'analyseDebuggeeEnd',
      'analyseDebuggerFreed',
      'analyseDeletion',
      'analyseException',
      'analyseMessageClassMessage',
      'analyseObjectProperties',
      'analysePublication',
      'analyseUnitTest',
      'analyseUnitTestStart',
      'analyseUnsupportedStatus',
      'analyseValidation',
      'answeredObject',
      'asItCame',
      'atcRunStatus',
      'atcStartedRun',
      'atcSystemCheckVariant',
      'atcWaitingRun',
      'atcWorklistId',
      'cloudTableSettings',
      'docuPage',
      'feedDescriptors',
      'feedEntries',
      'feedGatewayErrorDetail',
      'feedGatewayErrors',
      'feedSystemMessages',
      'feedVariants',
      'isIndeterminateWalkAnswer',
      'listedObjects',
      'objectVersions',
      'profilerDbAccesses',
      'profilerHitList',
      'profilerStatements',
      'profilerTraceEntries',
      'profilerTraceFeed',
      'rawOf',
      'readAdtRefusal',
      'readDeletionRefusal',
      'readExceptionRefusal',
      'readExceptionSubType',
      'readNavigationTarget',
      'readObjectOutline',
      'readSearchHits',
      'readStructureElementInfo',
      'readTransportItem',
      'readUnstatedActivation',
      'selectionTexts',
      'stillInactiveAmong',
      'tableSettings',
      'textHeadings',
      'textSymbols',
      'traceSchedulingProfilerId',
      'traceSchedulingRequests',
      'traceSchedulingTypes',
      'transportCreated',
      'transportItem',
      'transportObjectEntryList',
      'transportTree',
      'unitTestRunId',
      'utilActivationRunId',
      'utilDiscoveryAccepts',
      'utilDiscoveryCollections',
      'utilDiscoveryReading',
      'utilDiscoveryTemplates',
      'utilInactiveObjects',
      'utilNamedItems',
      'utilNodeContents',
      'utilSearchHits',
      'utilWhereUsedReferences',
    ];
    assertEqual(Object.keys(api).sort(), expected);
    for (const name of expected.filter(
      (name) => name !== 'ACTIVATION_RUNS_COLLECTION',
    )) {
      assert.equal(typeof (api as Record<string, unknown>)[name], 'function');
    }
    assert.equal(api.ACTIVATION_RUNS_COLLECTION, '/sap/bc/adt/activation/runs');
  });

  /**
   * The types, held to their shape by the compiler rather than by an
   * assertion — this block fails the build if a field is renamed or dropped,
   * which is the only way a type export can be "tested".
   */
  it('keeps the shapes the readings promise', () => {
    const message: AdtMessage = {
      type: 'E',
      text: 'a sentence',
      code: 'MESSAGE(GTH)',
      t100: { id: 'SADT_RESOURCE', no: '026', values: ['x'] },
      object: 'Class ZCL_X, Method GET_VALUE',
      uri: '/sap/bc/adt/oo/classes/zcl_x/source/main',
      position: { line: 15, column: 24, end: { line: 15, column: 50 } },
      line: '15',
    };
    // Published as a string; it stays one (deprecated, `position.line`).
    const deprecatedLine: string | undefined = message.line;
    assert.equal(deprecatedLine?.trim(), '15');
    const point: AdtSourcePoint = { line: 1, column: 0 };
    const position: AdtSourcePosition = { ...point };
    assertEqual(position, point);
    const refusal: AdtRefusal = {
      message: 'a sentence',
      adtType: 'InvalidClifName',
      namespace: 'com.sap.adt',
      messages: [message],
      form: 'exception',
    };
    const failure: IAdtMessageFailure = {
      origin: 'refusal',
      message: refusal.message,
      messages: refusal.messages,
    };

    assert.equal(failure.messages[0].t100?.no, '026');
    assert.equal(refusal.form, 'exception');
  });

  it('keeps the shapes of an activation that did not activate', () => {
    const listed: IAdtStillInactive = {
      uri: '/sap/bc/adt/functions/groups/zfg/source/main',
      type: 'FUGR/I',
      name: 'SAPLZFG',
      parentUri: '/sap/bc/adt/functions/groups/zfg',
    };
    const refusal: AdtActivationRefusal = {
      message: 'Not activated: a sentence',
      messages: [{ type: 'E', text: 'a sentence' }],
      form: 'activation',
      stillInactive: [listed],
    };
    const failure: IAdtActivationFailure = {
      origin: 'refusal',
      message: refusal.message,
      messages: refusal.messages,
      stillInactive: refusal.stillInactive,
    };
    const facts: AdtActivationFacts = {
      named: ['/sap/bc/adt/functions/groups/zfg'],
      inactiveObjects: { data: '', status: 200, statusText: 'OK', headers: {} },
    };

    assert.equal(failure.stillInactive[0]?.parentUri, facts.named[0]);
  });
});

describe('rawOf', () => {
  each(it, [
    ['a string, unchanged', 'CLASS zcl_x.', 'CLASS zcl_x.'],
    ['undefined, as nothing', undefined, ''],
    ['null, as nothing', null, ''],
  ])('%s', (_label, data, expected) => {
    assert.equal(rawOf({ data } as never), expected);
  });

  it('an object, as its JSON — a transport may have parsed the document', () => {
    assert.equal(rawOf({ data: { a: 1 } } as never), '{"a":1}');
  });

  it('a number, as its text', () => {
    assert.equal(rawOf({ data: 42 } as never), '42');
  });

  it('an object that cannot be stringified, as whatever it prints as', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    assert.equal(rawOf({ data: cyclic } as never), '[object Object]');
  });
});
