import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ADT_NO_FAILURE,
  type IAdtAnalyseContext,
  type IAdtError,
} from '@mcp-abap-adt/interfaces-adt';
import {
  ADT_SESSION_ERROR,
  type IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import {
  analyseActivation,
  analyseAny,
  analyseCheck,
  analyseCheckRun,
  analyseDebuggeeEnd,
  analyseDebuggerFreed,
  analyseDeletion,
  analyseException,
  analysePublicationLock,
  analyseUnitTest,
  analyseUnitTestStart,
  analyseUnsupportedStatus,
  analyseValidation,
  type IAdtActivationFailure,
  type IAdtMessageFailure,
} from '../refusals/analyse';
import { readExceptionSubType, stillInactiveAmong } from '../refusals/read';
import { asItCame } from '../result';
import { answerFor, stepsOf, stepTagged } from './corpus';
import {
  assertCompare,
  assertContains,
  assertEqual,
  assertLength,
} from './helpers/assertions';
import { each } from './helpers/eachTitle';

/**
 * Every assertion is a pair: the recorded refusal, and the recorded success it
 * has to be told apart from. That pairing is the method, and it is not
 * ceremony — on most of these endpoints the refusal and the success share a
 * status, so a reading that fires on both looks correct and recognises nothing.
 *
 * One row was wrong when this file was first written: a table was listed under
 * validation, and a table answers `400` with an exception document rather than
 * `<SEVERITY>ERROR</SEVERITY>`. Only DDL sources and function groups use that
 * shape. The corpus said so on the first run.
 */

const failed = (
  verdict: IAdtError | typeof ADT_NO_FAILURE,
): IAdtMessageFailure => {
  assert.notEqual(verdict, ADT_NO_FAILURE);
  return verdict as IAdtMessageFailure;
};

describe('each strategy separates its refusal from its success', () => {
  each(it, [
    [
      'activation',
      analyseActivation,
      'refusal-activation-fails',
      'activation-success-verdict',
    ],
    [
      'check run, findings',
      analyseCheck,
      'refusal-syntax-check',
      'check-success-verdict',
    ],
    [
      'check run, never ran',
      analyseCheck,
      'refusal-check-nonexistent-object',
      'check-success-verdict',
    ],
    [
      'check run read for whether it ran, never ran',
      analyseCheckRun,
      'refusal-check-nonexistent-object',
      'check-success-verdict',
    ],
    ['deletion', analyseDeletion, 'refusal-delete-refused', 'delete-success'],
    [
      'deletion check',
      analyseDeletion,
      'refusal-deletion-check-refuses',
      'deletion-check-allows',
    ],
    [
      'validation, DDL',
      analyseValidation,
      'refusal-validation-name-taken-ddl',
      'validation-name-free-ddl',
    ],
    [
      'validation, function group',
      analyseValidation,
      'refusal-validation-name-taken-functiongroup',
      'validation-name-free-ddl',
    ],
  ])('%s', (_label, analyse, refused, allowed) => {
    assert.notEqual(
      analyse(ADT_NO_FAILURE, answerFor(refused)),
      ADT_NO_FAILURE,
    );
    assert.equal(analyse(ADT_NO_FAILURE, answerFor(allowed)), ADT_NO_FAILURE);
  });

  it('reads the messages out, which is what a throw used to cost', () => {
    const verdict = failed(
      analyseActivation(ADT_NO_FAILURE, answerFor('refusal-activation-fails')),
    );
    assert.equal(verdict.origin, 'refusal');
    assertCompare(verdict.messages.length, '>', 0);
    assert.equal(
      verdict.messages.some((m) => m.type === 'E'),
      true,
    );
    assertCompare(verdict.messages[0].text.length, '>', 0);
  });

  it('keeps the T100 key where the carrier supplies one', () => {
    const verdict = failed(
      analyseException(
        ADT_NO_FAILURE,
        answerFor('refusal-validation-name-taken-class'),
      ),
    );
    assert.equal(verdict.adtType, 'InvalidClifName');
    assert.equal(
      verdict.messages.some((m) => m.t100?.id),
      true,
    );
  });

  it('calls a check that never ran a refusal, though it carries no messages', () => {
    // The trap: `notProcessed` and a clean check are both 200 with zero
    // `checkMessage` elements. Only the status attribute separates them.
    const verdict = failed(
      analyseCheck(
        ADT_NO_FAILURE,
        answerFor('refusal-check-nonexistent-object'),
      ),
    );
    assertCompare(verdict.messages.length, '>', 0);
  });

  it('reports a check that ran and found errors, read for whether it ran', () => {
    // The pair the shared table cannot hold: the findings `analyseCheck`
    // refuses are the answer here (fr0ster/mcp-abap-adt#351).
    assert.notEqual(
      analyseCheck(ADT_NO_FAILURE, answerFor('refusal-syntax-check')),
      ADT_NO_FAILURE,
    );
    assert.equal(
      analyseCheckRun(ADT_NO_FAILURE, answerFor('refusal-syntax-check')),
      ADT_NO_FAILURE,
    );
  });

  it('names why a check did not run, read for whether it ran', () => {
    const verdict = failed(
      analyseCheckRun(
        ADT_NO_FAILURE,
        answerFor('refusal-check-nonexistent-object'),
      ),
    );
    assert.equal(verdict.origin, 'refusal');
    assertCompare(verdict.messages.length, '>', 0);
  });

  it('reads a failing unit test run', () => {
    // Three steps: the POST, the status, then the result. The alerts are in
    // the last one.
    const steps = stepsOf('refusal-unittest-run-failing');
    const results = steps[steps.length - 1];
    assert.equal(
      failed(analyseUnitTest(ADT_NO_FAILURE, results)).origin,
      'refusal',
    );

    const passing = stepsOf('unittest-run-passing');
    assert.equal(
      analyseUnitTest(ADT_NO_FAILURE, passing[passing.length - 1]),
      ADT_NO_FAILURE,
    );
  });
});

describe('the dispatcher', () => {
  each(it, [
    'refusal-activation-fails',
    'refusal-syntax-check',
    'refusal-check-nonexistent-object',
    'refusal-delete-refused',
    'refusal-deletion-check-refuses',
    'refusal-validation-name-taken-ddl',
    'refusal-validation-name-taken-functiongroup',
    'refusal-validation-name-taken-class',
    'refusal-validation-name-taken-domain',
    'refusal-validation-name-taken-table',
    'refusal-object-not-found',
    'refusal-lock-held-by-other',
    'refusal-write-not-locked',
    'refusal-package-not-found-tree',
  ])('recognises %s', (name) => {
    assert.notEqual(
      analyseAny(ADT_NO_FAILURE, answerFor(name)),
      ADT_NO_FAILURE,
    );
  });

  each(it, [
    'activation-success-verdict',
    'check-success-verdict',
    'delete-success',
    'deletion-check-allows',
    'validation-name-free-class',
    'validation-name-free-ddl',
    'validation-name-free-table',
    'lock-success',
    'read-class-source-text',
    'read-metadata-class',
  ])('leaves %s alone', (name) => {
    assert.equal(analyseAny(ADT_NO_FAILURE, answerFor(name)), ADT_NO_FAILURE);
  });
});

describe('a verdict the library already reached', () => {
  it('is enriched from the document, never replaced', () => {
    const answer = answerFor('refusal-lock-held-by-other');
    const libraryVerdict: IAdtError = {
      origin: 'connection',
      message: 'Request failed with status code 403',
    };

    const verdict = failed(analyseException(libraryVerdict, answer));
    assert.equal(verdict.origin, 'connection');
    assert.equal(verdict.message, libraryVerdict.message);
    assertCompare(verdict.messages.length, '>', 0);
  });

  it('still carries messages when the document says nothing', () => {
    const verdict = failed(
      analyseException(
        { origin: 'connection', message: 'no answer at all' },
        undefined,
      ),
    );
    assertEqual(verdict.messages, [{ type: 'E', text: 'no answer at all' }]);
  });
});

describe('asItCame', () => {
  it('hands back XML unchanged', () => {
    const answer = answerFor('read-metadata-class');
    assert.equal(asItCame(answer), answer.data);
  });

  it('hands back source text unchanged', () => {
    const answer = answerFor('read-class-source-text');
    const text = asItCame(answer);
    assert.equal(text, answer.data);
    assertContains(text, 'CLASS');
  });

  it('answers an empty string where the server sent nothing', () => {
    assert.equal(asItCame({ data: undefined } as never), '');
  });
});

describe('the request the failure carries', () => {
  /**
   * **`request`, which is where `adt-clients` puts it.** This read `config`
   * alone — axios's field, and the one the repository this came from used. The
   * contract declares `IAdtWireResponse.request`, `withRequestTrace` writes
   * there, and so every failure this package built carried no request at all:
   * a refusal in a chain of six calls could not be located, which is the one
   * thing the field exists for.
   *
   * The first version of this test asserted the `config` shape and passed,
   * which is how a test locks a bug in place.
   */
  it('comes from the contract field the library writes', () => {
    const verdict = failed(
      analyseException(ADT_NO_FAILURE, {
        data: answerFor('refusal-lock-held-by-other').data,
        status: 403,
        request: { method: 'POST', url: '/sap/bc/adt/oo/classes/zcl_x' },
      } as never),
    );
    assertEqual(verdict.request, {
      method: 'POST',
      url: '/sap/bc/adt/oo/classes/zcl_x',
    });
  });

  it('falls back to config for a transport nothing wrapped', () => {
    const verdict = failed(
      analyseException(ADT_NO_FAILURE, {
        data: answerFor('refusal-lock-held-by-other').data,
        status: 403,
        config: { method: 'GET', url: '/sap/bc/adt/oo/classes/zcl_y' },
      } as never),
    );
    assertEqual(verdict.request, {
      method: 'GET',
      url: '/sap/bc/adt/oo/classes/zcl_y',
    });
  });

  it('prefers the contract field when an answer carries both', () => {
    const verdict = failed(
      analyseException(ADT_NO_FAILURE, {
        data: answerFor('refusal-lock-held-by-other').data,
        status: 403,
        request: { method: 'POST', url: '/the/traced/one' },
        config: { method: 'GET', url: '/the/transport/one' },
      } as never),
    );
    assert.equal(verdict.request?.url, '/the/traced/one');
  });

  it('is absent when the answer carries no config', () => {
    const verdict = failed(
      analyseException(ADT_NO_FAILURE, answerFor('refusal-lock-held-by-other')),
    );
    assert.equal(verdict.request, undefined);
  });
});

describe('analysePublicationLock', () => {
  const libraryVerdict = (status: number): IAdtError => ({
    origin: 'connection',
    message: `Request failed with status code ${status}`,
  });

  it('lets the 403 of a binding someone is editing through', () => {
    assert.equal(
      analysePublicationLock(
        libraryVerdict(403),
        answerFor('refusal-lock-held-by-other'),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('passes a granted lock as it came', () => {
    assert.equal(
      analysePublicationLock(ADT_NO_FAILURE, answerFor('lock-success')),
      ADT_NO_FAILURE,
    );
  });

  it('reads every other refusal as analyseException does', () => {
    const answer = answerFor('refusal-write-not-locked');
    const verdict = failed(analysePublicationLock(libraryVerdict(423), answer));
    assertEqual(verdict, analyseException(libraryVerdict(423), answer));
  });

  it('does not take a failure without an answer for a 403', () => {
    failed(
      analysePublicationLock(
        { origin: 'connection', message: 'timeout of 45000ms exceeded' },
        undefined,
      ),
    );
  });
});

describe('analyseDebuggeeEnd', () => {
  // The debugger's own recordings: a step that ran the program to its end, a
  // terminate on request, and a step refused because no session was attached.
  const programFinished = stepTagged('debugger-run-to-line', 'stepcontinue');
  const terminated = stepTagged('debugger-terminate', 'terminate-debuggee');
  const noSession = stepTagged('debugger-conversation', 'stepcontinue');
  const refusedWith = (answer: IAdtWireResponse): IAdtError => ({
    origin: 'connection',
    message: `Request failed with status code ${answer.status}`,
    response: answer,
  });
  /** The finished-program recording with its subtype entry's text replaced. */
  const withSubTypeText = (text: string): IAdtWireResponse => {
    const body = String(programFinished.data);
    const recorded = '>debuggeeEnded</entry>';
    assert.ok(body.includes(recorded));
    return {
      ...programFinished,
      data: body.replace(recorded, `>${text}</entry>`),
    };
  };

  it('reads the subtype of each recorded exception', () => {
    assert.equal(readExceptionSubType(programFinished.data), 'debuggeeEnded');
    assert.equal(readExceptionSubType(terminated.data), 'terminateDebuggee');
    assert.equal(readExceptionSubType(noSession.data), 'noSessionAttached');
  });

  it('has no subtype for a document that is not an exception', () => {
    assert.equal(
      readExceptionSubType(answerFor('check-success-verdict').data),
      undefined,
    );
    assert.equal(readExceptionSubType(''), undefined);
    assert.equal(readExceptionSubType(undefined), undefined);
  });

  it('has no subtype for an exception without that entry', () => {
    assert.equal(
      readExceptionSubType(
        stepTagged('debugger-conversation', 'stepruntoline-no-uri').data,
      ),
      undefined,
    );
  });

  it('has no subtype for an empty entry', () => {
    assert.equal(readExceptionSubType(withSubTypeText('').data), undefined);
    const selfClosed = String(programFinished.data).replace(
      '>debuggeeEnded</entry>',
      '/>',
    );
    assert.equal(readExceptionSubType(selfClosed), undefined);
  });

  it('answers a finished program and a terminate as no failure', () => {
    for (const answer of [programFinished, terminated]) {
      assert.equal(answer.status, 500);
      assert.equal(
        analyseDebuggeeEnd(refusedWith(answer), answer),
        ADT_NO_FAILURE,
      );
    }
  });

  it('reads any other subtype as analyseException does', () => {
    for (const answer of [withSubTypeText('somethingElse'), noSession]) {
      const verdict = refusedWith(answer);
      const read = failed(analyseDebuggeeEnd(verdict, answer));
      assert.deepEqual(read, analyseException(verdict, answer));
      assert.equal(
        read.adtType,
        answer === noSession ? 'ExceptionInvalidData' : 'AdiFailed',
      );
    }
  });

  it('leaves no failure as no failure', () => {
    assert.equal(
      analyseDebuggeeEnd(ADT_NO_FAILURE, programFinished),
      ADT_NO_FAILURE,
    );
  });
});

describe('analyseDebuggerFreed', () => {
  const answer = (
    status: number,
    data: unknown,
    contentType?: string,
  ): IAdtWireResponse =>
    ({
      status,
      data,
      headers: contentType ? { 'Content-Type': contentType } : {},
    }) as unknown as IAdtWireResponse;
  const verdictFor = (status: number): IAdtError => ({
    origin: 'connection',
    message: `Request failed with status code ${status}`,
    response: { status } as IAdtError['response'],
  });
  const document = (prefix: string | null) => {
    const tag = prefix ? `${prefix}:exception` : 'exception';
    const ns = prefix ? `xmlns:${prefix}` : 'xmlns';
    return `\uFEFF\n<?xml version="1.0"?><${tag} ${ns}="http://www.sap.com/abapxml/types/communicationframework"><type id="AdiFailed"/><message>x</message></${tag}>`;
  };

  it('answers a text/plain 500 as no failure', () => {
    assert.equal(
      analyseDebuggerFreed(
        verdictFor(500),
        answer(500, 'Internal Server Error', 'text/plain; charset=utf-8'),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('answers an empty-body 500 as no failure', () => {
    assert.equal(
      analyseDebuggerFreed(verdictFor(500), answer(500, '', 'text/html')),
      ADT_NO_FAILURE,
    );
  });

  it('keeps a 500 with an exception document a refusal, whatever the prefix', () => {
    for (const prefix of ['exc', 'ns0', null]) {
      assert.notEqual(
        analyseDebuggerFreed(
          verdictFor(500),
          answer(500, document(prefix), 'text/plain'),
        ),
        ADT_NO_FAILURE,
      );
    }
  });

  it('keeps a text/html 500 a failure', () => {
    assert.notEqual(
      analyseDebuggerFreed(
        verdictFor(500),
        answer(500, '<html>Bad gateway</html>', 'text/html'),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('keeps a body that is not a string a failure', () => {
    for (const body of [Buffer.from('boom'), { a: 1 }, undefined]) {
      assert.notEqual(
        analyseDebuggerFreed(verdictFor(500), answer(500, body, 'text/plain')),
        ADT_NO_FAILURE,
      );
    }
  });

  it('keeps a 400 a refusal', () => {
    assert.notEqual(
      analyseDebuggerFreed(
        verdictFor(400),
        answer(400, 'Session no longer exists', 'text/plain'),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('reads the status from the answer when the verdict carries none', () => {
    const bare: IAdtError = { origin: 'connection', message: 'failed' };
    assert.equal(
      analyseDebuggerFreed(bare, answer(500, 'x', 'TEXT/PLAIN')),
      ADT_NO_FAILURE,
    );
  });

  it('keeps a failure without a response a failure', () => {
    assert.notEqual(
      analyseDebuggerFreed(
        { origin: 'connection', message: 'ECONNRESET' },
        undefined,
      ),
      ADT_NO_FAILURE,
    );
  });
});

/**
 * The activation table (fr0ster/mcp-abap-adt#351; the table and its measurements: ERRATA.md), one case per row, on
 * recorded answers where one exists. Each assertion names what only its row
 * produces: the sentence about the document, or the objects SAP listed.
 */
describe('analyseActivation answers every row of the activation table', () => {
  const activationFailure = (
    verdict: IAdtActivationFailure | typeof ADT_NO_FAILURE,
  ): IAdtActivationFailure => {
    if (verdict === ADT_NO_FAILURE) {
      throw new Error('expected a failure, got ADT_NO_FAILURE');
    }
    return verdict;
  };
  /** The facts a caller hands beside a silent checklist. */
  const listed = (
    named: readonly string[],
    inactiveObjects: IAdtWireResponse,
  ): IAdtAnalyseContext => ({ activation: { named, inactiveObjects } });
  const wire = (data: string): IAdtWireResponse => ({
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
  });
  const GROUP = '/sap/bc/adt/functions/groups/zact751p9325';
  const PROBE = '/sap/bc/adt/oo/classes/zcl_act751_probe_9335';

  it('751: an ioc answer is not activated, its 8 objects named', () => {
    const verdict = activationFailure(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-preaudit-still-inactive-751'),
      ),
    );
    assertContains(verdict.message, 'SAP answered the objects still inactive');
    assertLength(verdict.stillInactive, 8);
    assertEqual(verdict.stillInactive[0], {
      uri: '/sap/bc/adt/oo/classes/zcl_ai_act_probe',
      type: 'CLAS/OC',
      name: 'ZCL_AI_ACT_PROBE',
    });
    assertEqual(verdict.stillInactive[1], {
      uri: '/sap/bc/adt/oo/classes/zcl_ai_act_probe/includes/definitions',
      type: 'CLAS/OCN/definitions',
      name: 'ZCL_AI_ACT_PROBE',
      parentUri: '/sap/bc/adt/oo/classes/zcl_ai_act_probe',
    });
  });

  it('an ioc answer with a transport entry skips the transport', () => {
    const verdict = activationFailure(
      analyseActivation(ADT_NO_FAILURE, answerFor('activation-still-inactive')),
    );
    assertEqual(
      verdict.stillInactive.map((o) => o.uri),
      [
        '/sap/bc/adt/functions/groups/zmcp_bld_fgr_l1',
        '/sap/bc/adt/functions/groups/zmcp_bld_fgr_l1/source/main',
      ],
    );
    assert.equal(
      verdict.stillInactive.some((o) => o.type === '/RQ'),
      false,
    );
  });

  it('S/4HANA 2025: the ioc answer to the group alone is not activated', () => {
    const verdict = activationFailure(
      analyseActivation(
        ADT_NO_FAILURE,
        stepsOf('activation-group-alone-s4-2025')[0],
      ),
    );
    assertEqual(
      verdict.stillInactive.map((o) => o.uri),
      [GROUP, `${GROUP}/source/main`],
    );
  });

  it('an empty answer to preauditRequested=true is activated (7.40)', () => {
    const answer = stepsOf('activation-class-basis-740')[0];
    assert.equal(answer.data, '');
    assert.equal(analyseActivation(ADT_NO_FAILURE, answer), ADT_NO_FAILURE);
  });

  it('an empty answer to preauditRequested=false is activated (751)', () => {
    const answer = answerFor('activation-sync-activated-751');
    assert.equal(answer.data, '');
    assert.equal(analyseActivation(ADT_NO_FAILURE, answer), ADT_NO_FAILURE);
  });

  each(it, [
    ['a document of another kind', '<?xml version="1.0"?><a:b xmlns:a="x"/>'],
    ['a document that does not parse', '<?xml version="1.0"?><chkl:messages'],
    ['text that is not XML', 'Activated.'],
  ])('%s is not activated: the answer does not state it', (_what, data) => {
    const verdict = activationFailure(
      analyseActivation(ADT_NO_FAILURE, wire(data)),
    );
    assertContains(verdict.message, 'does not state the activation');
    assertEqual(verdict.stillInactive, []);
  });

  it('silent checklist: a silent checklist with the group still listed is not activated', () => {
    const steps = stepsOf('activation-group-alone-s4-2025');
    const verdict = activationFailure(
      analyseActivation(ADT_NO_FAILURE, steps[3], listed([GROUP], steps[4])),
    );
    assertContains(verdict.message, 'the inactive list still names');
    assertEqual(
      verdict.stillInactive.map((o) => o.uri),
      [GROUP, `${GROUP}/source/main`],
    );
  });

  it('silent checklist: a silent checklist after a re-activation is nothing to activate', () => {
    const steps = stepsOf('activation-reactivate-active-s4-2025');
    assert.equal(
      analyseActivation(ADT_NO_FAILURE, steps[2], listed([PROBE], steps[3])),
      ADT_NO_FAILURE,
    );
  });

  it('silent checklist: an entry counts by its parentUri', () => {
    const list = wire(
      '<?xml version="1.0" encoding="utf-8"?><ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects"><ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="/sap/bc/adt/oo/classes/zcl_x/includes/definitions" adtcore:type="CLAS/OCN/definitions" adtcore:name="ZCL_X" adtcore:parentUri="/sap/bc/adt/oo/classes/zcl_x" xmlns:adtcore="http://www.sap.com/adt/core"/></ioc:object><ioc:transport/></ioc:entry></ioc:inactiveObjects>',
    );
    const verdict = activationFailure(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-nothing-to-activate'),
        listed(['/sap/bc/adt/oo/classes/zcl_x'], list),
      ),
    );
    assertEqual(
      verdict.stillInactive.map((o) => o.uri),
      ['/sap/bc/adt/oo/classes/zcl_x/includes/definitions'],
    );
  });

  it('silent checklist: the transport-only entry is never counted', () => {
    // The request's own transport named, to show the transport entry is not
    // read at all rather than merely not matched.
    const steps = stepsOf('activation-group-alone-s4-2025');
    assert.equal(
      analyseActivation(
        ADT_NO_FAILURE,
        steps[3],
        listed(['/sap/bc/adt/cts/transportrequests/SYSK9R0001'], steps[4]),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('silent checklist: the flat 7.40 list is read like the ioc list', () => {
    const list = stepsOf('activation-class-basis-740')[1];
    const verdict = activationFailure(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-nothing-to-activate'),
        listed(['/sap/bc/adt/programs/programs/zok_tester'], list),
      ),
    );
    assertEqual(verdict.stillInactive, [
      {
        uri: '/sap/bc/adt/programs/programs/zok_tester',
        type: 'PROG/P',
        name: 'ZOK_TESTER',
      },
    ]);
  });

  it('silent checklist: an object listed but not named is not counted', () => {
    const list = stepsOf('activation-class-basis-740')[1];
    assert.equal(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-nothing-to-activate'),
        listed(['/sap/bc/adt/oo/classes/zcl_act751_probe_3748'], list),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('silent checklist without the list: the outcome could not be decided', () => {
    const verdict = activationFailure(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-nothing-to-activate'),
      ),
    );
    assertContains(
      verdict.message,
      "the activation's outcome could not be decided",
    );
    assertEqual(verdict.stillInactive, []);
  });

  it('silent checklist on ABAP cloud with an empty list: nothing to activate', () => {
    const empty = stepsOf('activation-reactivate-active-s4-2025')[3];
    assert.equal(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-nothing-to-activate'),
        listed(['/sap/bc/adt/oo/classes/zmcp_bld_ansch01'], empty),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('silent checklist with a list that is no inactive-objects document: not decided', () => {
    const verdict = activationFailure(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-nothing-to-activate'),
        listed([GROUP], wire('<?xml version="1.0"?><a:b xmlns:a="x"/>')),
      ),
    );
    assertContains(verdict.message, 'the inactive list could not be read');
  });

  it('an E refusal stays a refusal, with its messages', () => {
    const verdict = activationFailure(
      analyseActivation(ADT_NO_FAILURE, answerFor('refusal-activation-fails')),
    );
    assert.equal(
      verdict.messages.some((m) => m.type === 'E'),
      true,
    );
    assertContains(verdict.message, 'STRONG_BUT_NOT_A_REAL_TYPE');
    assertEqual(verdict.stillInactive, []);
  });

  it('activationExecuted="true" without an E is activated', () => {
    assert.equal(
      analyseActivation(
        ADT_NO_FAILURE,
        answerFor('activation-success-verdict'),
      ),
      ADT_NO_FAILURE,
    );
  });

  it("the library's failure is enriched and names nothing still inactive", () => {
    const verdict = activationFailure(
      analyseActivation(
        { origin: 'refusal', message: 'Request failed with status code 404' },
        answerFor('activation-runs-absent-751'),
      ),
    );
    assert.equal(verdict.message, 'Request failed with status code 404');
    assertEqual(verdict.stillInactive, []);
  });
});

describe('stillInactiveAmong, the one judgement of both activation paths', () => {
  const GROUP = '/sap/bc/adt/functions/groups/zact751p9325';

  it('S/4HANA 2025 list 05 names the group and its main program', () => {
    const list = stepsOf('activation-group-alone-s4-2025')[4];
    assertEqual(
      stillInactiveAmong([GROUP], list)?.map((o) => o.name),
      ['ZACT751P9325', 'SAPLZACT751P9325'],
    );
  });

  it('S/4HANA 2025 list 04 after a re-activation names none', () => {
    const list = stepsOf('activation-reactivate-active-s4-2025')[3];
    assertEqual(
      stillInactiveAmong(
        ['/sap/bc/adt/oo/classes/zcl_act751_probe_9335'],
        list,
      ),
      [],
    );
  });

  it('matches by parentUri', () => {
    const list = stepsOf('activation-group-alone-s4-2025')[4];
    // Named only through the parent: the source/main entry carries the group
    // as its parentUri, the group's own entry has none.
    const found = stillInactiveAmong([GROUP], list) ?? [];
    assert.equal(found.find((o) => o.type === 'FUGR/I')?.parentUri, GROUP);
  });

  it('never counts the transport-only entry', () => {
    const list = stepsOf('activation-group-alone-s4-2025')[4];
    assertEqual(
      stillInactiveAmong(
        [
          '/sap/bc/adt/cts/transportrequests/SYSK9R0001',
          '/sap/bc/adt/cts/transportrequests/SYSK9R0002',
        ],
        list,
      ),
      [],
    );
  });

  it('reads the flat 7.40 list', () => {
    const list = stepsOf('activation-class-basis-740')[1];
    assertEqual(
      stillInactiveAmong(['/sap/bc/adt/programs/programs/zok_tester'], list),
      [
        {
          uri: '/sap/bc/adt/programs/programs/zok_tester',
          type: 'PROG/P',
          name: 'ZOK_TESTER',
        },
      ],
    );
  });

  it('does not count an object that is listed but not named', () => {
    const list = stepsOf('activation-class-basis-740')[1];
    assertEqual(
      stillInactiveAmong(
        ['/sap/bc/adt/oo/classes/zcl_act751_probe_3748'],
        list,
      ),
      [],
    );
  });

  it('answers null for an answer that is no inactive-objects list', () => {
    assert.equal(
      stillInactiveAmong([GROUP], answerFor('activation-success-verdict')),
      null,
    );
  });
});

describe('analyseAny hands an activation its facts', () => {
  const silent = () => stepsOf('activation-reactivate-active-s4-2025')[2];
  const emptyList = () => stepsOf('activation-reactivate-active-s4-2025')[3];
  const PROBE = '/sap/bc/adt/oo/classes/zcl_act751_probe_9335';

  it('a silent checklist with an empty inactive list is no failure, as analyseActivation says', () => {
    const context = {
      activation: { named: [PROBE], inactiveObjects: emptyList() },
    };
    assert.equal(
      analyseActivation(ADT_NO_FAILURE, silent(), context),
      ADT_NO_FAILURE,
    );
    assert.equal(analyseAny(ADT_NO_FAILURE, silent(), context), ADT_NO_FAILURE);
  });

  it('a silent checklist with the object still listed is not activated', () => {
    const steps = stepsOf('activation-group-alone-s4-2025');
    const verdict = analyseAny(ADT_NO_FAILURE, steps[3], {
      activation: {
        named: ['/sap/bc/adt/functions/groups/zact751p9325'],
        inactiveObjects: steps[4],
      },
    });
    assert.notEqual(verdict, ADT_NO_FAILURE);
    assertContains(
      verdict !== ADT_NO_FAILURE && verdict.message,
      'the inactive list still names',
    );
  });
});

describe('the SAP session mark', () => {
  /**
   * A refusal read from a 2xx answer is built here, from the answer: the
   * connection's `sessionLost` on that answer (interfaces-adt-connection 4.2.0)
   * is copied onto it, so a consumer reads it by field. A verdict the library
   * reached is enriched by spreading, so its session fields survive as they
   * came.
   */
  const marked = (answer: IAdtWireResponse): IAdtWireResponse => ({
    ...answer,
    sessionLost: ADT_SESSION_ERROR.SESSION_REPLACED,
  });

  it('a refusal read from a marked answer carries sessionLost', () => {
    const verdict = failed(
      analyseException(
        ADT_NO_FAILURE,
        marked(answerFor('refusal-lock-held-by-other')),
      ),
    );
    assert.equal(verdict.sessionLost, ADT_SESSION_ERROR.SESSION_REPLACED);
  });

  it('a refusal read from an unmarked answer has no sessionLost key', () => {
    const verdict = failed(
      analyseException(ADT_NO_FAILURE, answerFor('refusal-lock-held-by-other')),
    );
    assert.equal('sessionLost' in verdict, false);
  });

  it('a unit-test start without a run id, marked, carries sessionLost', () => {
    const answer = {
      status: 200,
      statusText: 'OK',
      headers: {},
      data: '',
      sessionLost: ADT_SESSION_ERROR.SESSION_REPLACED,
    } as IAdtWireResponse;
    const verdict = failed(analyseUnitTestStart(ADT_NO_FAILURE, answer));
    assert.equal(verdict.sessionLost, ADT_SESSION_ERROR.SESSION_REPLACED);
  });

  it('a unit-test start without a run id, unmarked, has no sessionLost key', () => {
    const answer = {
      status: 200,
      statusText: 'OK',
      headers: {},
      data: '',
    } as IAdtWireResponse;
    const verdict = failed(analyseUnitTestStart(ADT_NO_FAILURE, answer));
    assert.equal('sessionLost' in verdict, false);
  });

  const libraryVerdict: IAdtError = {
    origin: 'connection',
    message: 'Request failed with status code 403',
    sessionError: ADT_SESSION_ERROR.SESSION_REPLACED,
    sessionLost: ADT_SESSION_ERROR.SESSION_REPLACED,
  };

  it('enriching the library verdict keeps its session fields', () => {
    const verdict = failed(
      analyseException(libraryVerdict, answerFor('refusal-lock-held-by-other')),
    );
    assert.equal(verdict.sessionError, ADT_SESSION_ERROR.SESSION_REPLACED);
    assert.equal(verdict.sessionLost, ADT_SESSION_ERROR.SESSION_REPLACED);
  });

  it('renaming an unsupported status keeps the session fields', () => {
    const verdict = failed(
      analyseUnsupportedStatus([403], 'this resource')(libraryVerdict, {
        status: 403,
        statusText: 'Forbidden',
        headers: {},
        data: '',
      } as IAdtWireResponse),
    );
    assert.equal(verdict.sessionError, ADT_SESSION_ERROR.SESSION_REPLACED);
    assert.equal(verdict.sessionLost, ADT_SESSION_ERROR.SESSION_REPLACED);
  });
});
