import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import {
  analyseActivation,
  analyseCheck,
  analyseDeletion,
  analyseException,
  analyseUnitTest,
  analyseValidation,
} from '@mcp-abap-adt/adt-strategies';
import type { IAdtError } from '@mcp-abap-adt/interfaces-adt';
import { ADT_NO_FAILURE } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { analyseCheckTool } from '../../lib/strategies/checkRun';
import { corpusBody, corpusSidecar } from '../helpers/adtCorpus';
import { assertMatchObject } from '../helpers/assertions';

/**
 * The error axis, injected, against real documents.
 *
 * Three decisions per strategy, and each is tested: the library already called
 * it a failure and the document is used to enrich it; the library saw no
 * failure and the document says otherwise; neither, and the answer is a verdict
 * of "fine" rather than an absence.
 */

function wire(name: string): IAdtWireResponse {
  const meta = corpusSidecar(name);
  return {
    status: Number(meta.response.status),
    headers: meta.response.headers,
    data: corpusBody(name),
    config: { method: meta.request.method, url: meta.request.url },
  } as unknown as IAdtWireResponse;
}

describe('a refusal inside an HTTP 200 — what the design exists for', () => {
  for (const [name, analyse] of [
    ['refusal-activation-fails--01-activation', analyseActivation],
    ['refusal-delete-refused--01-deletion-delete', analyseDeletion],
    ['refusal-syntax-check--01-checkrun', analyseCheck],
    ['refusal-check-nonexistent-object--01-checkrun', analyseCheck],
    ['refusal-validation-name-taken-ddl--01-ddl-validation', analyseValidation],
  ] as const) {
    it(format('%s is a failure though the library saw none', name), () => {
      assert.equal(corpusSidecar(name).response.status, 200);

      const verdict = analyse(ADT_NO_FAILURE, wire(name));
      assert.notEqual(verdict, ADT_NO_FAILURE);
      const failure = verdict as IAdtError & { messages: unknown[] };
      assert.equal(failure.origin, 'refusal');
      assert.ok(failure.message.length > 0);
      assert.ok(failure.messages.length > 0);
    });
  }
});

describe('a success stays a success', () => {
  for (const [name, analyse] of [
    ['activation-success-verdict--01-activation', analyseActivation],
    ['delete-success--01-deletion-delete', analyseDeletion],
    ['deletion-check-allows--01-deletion-check', analyseDeletion],
    ['check-success-verdict--01-checkrun', analyseCheck],
    ['validation-name-free-class--01-validation-objectname', analyseValidation],
    ['validation-name-free-ddl--01-ddl-validation', analyseValidation],
  ] as const) {
    it(format('%s answers ADT_NO_FAILURE', name), () => {
      assert.equal(analyse(ADT_NO_FAILURE, wire(name)), ADT_NO_FAILURE);
    });
  }

  /**
   * The activation this repository once read for itself, now the package's.
   *
   * `activationExecuted="false"` with no messages means SAP had nothing to
   * activate. It was measured here first — on trial, three ways, all
   * answering the identical document (`checkExecuted="false"
   * activationExecuted="false" generationExecuted="true"`, no `msg`):
   * activating a class a second time straight after an activation that
   * answered `activationExecuted="true"`; activating a function group
   * straight after creating one, because a function group is created active;
   * and both of those through the tools, which is how it surfaced — two
   * integration suites failing on objects that were never in trouble.
   *
   * For a while this repository narrowed the shipped strategy itself, in
   * `lib/strategies/ourActivation.ts` (deleted with this import), with a test beside these asserting that
   * the package still disagreed — so that the day it stopped disagreeing would
   * be a red test rather than a discovery. That day came:
   * `@mcp-abap-adt/adt-strategies` 0.2.0 carries the reading, together with
   * the corpus case that proves it, and the local module is gone.
   *
   * These stay. They are no longer about a disagreement — they are what this
   * repository relies on from the package, checked against the corpus rather
   * than assumed from a version number.
   */
  it('nothing to activate is not a failure, judged by the empty inactive list read after it', () => {
    const name = 'activation-nothing-to-activate--01-activation';
    assert.equal(corpusSidecar(name).response.status, 200);
    assert.doesNotMatch(corpusBody(name), /<msg/);
    // adt-strategies 0.22.0 (fr0ster/mcp-abap-adt#351): the same document
    // answered an activation that left objects inactive, so the member reads
    // the inactive list after it and hands it as the third parameter.
    const emptyList = wire(
      'activation-reactivate-active-s4-2025--04-inactiveobjects',
    );
    assert.equal(
      analyseActivation(ADT_NO_FAILURE, wire(name), {
        activation: {
          named: ['/sap/bc/adt/oo/classes/zmcp_bld_ansch01'],
          inactiveObjects: emptyList,
        },
      }),
      ADT_NO_FAILURE,
    );
    // Without the list the outcome is not decided, and that is a failure.
    assert.notEqual(
      analyseActivation(ADT_NO_FAILURE, wire(name)),
      ADT_NO_FAILURE,
    );
  });

  it('an activation SAP refused with an E is still a failure', () => {
    const name = 'refusal-activation-fails--01-activation';
    const verdict = analyseActivation(ADT_NO_FAILURE, wire(name));
    assert.notEqual(verdict, ADT_NO_FAILURE);
    assert.equal((verdict as IAdtError).origin, 'refusal');
  });

  it('a verdict the library already reached is never reversed', () => {
    const library: IAdtError = {
      message: 'connection reset',
      origin: 'connection',
    } as IAdtError;
    const name = 'activation-nothing-to-activate--01-activation';
    assert.notEqual(analyseActivation(library, wire(name)), ADT_NO_FAILURE);
  });

  it('a passing unit test run is not a failure', () => {
    const passing = corpusSidecar(
      'unittest-run-passing--03-results-fa53c505dd7b1fd1abb8599833a05d44',
    );
    assert.equal(passing.response.status, 200);
    assert.equal(
      analyseUnitTest(
        ADT_NO_FAILURE,
        wire(
          'unittest-run-passing--03-results-fa53c505dd7b1fd1abb8599833a05d44',
        ),
      ),
      ADT_NO_FAILURE,
    );
  });

  it('a failing one is', () => {
    const verdict = analyseUnitTest(
      ADT_NO_FAILURE,
      wire(
        'refusal-unittest-run-failing--03-results-fa53c505dd7b1fd1abb859f1193d5d44',
      ),
    );
    assert.notEqual(verdict, ADT_NO_FAILURE);
    assert.ok((verdict as IAdtError).message.includes('deliberate failure'));
  });
});

describe("the library's own verdict is enriched, never discarded", () => {
  const name = 'refusal-write-not-locked--01-update-source';

  it('keeps the message the library built', () => {
    const libraryVerdict: IAdtError = {
      origin: 'refusal',
      message: 'Request failed with status code 423',
    };
    const out = analyseException(libraryVerdict, wire(name)) as IAdtError & {
      messages: ReadonlyArray<{ t100?: { id: string; no: string } }>;
    };
    assert.equal(out.message, 'Request failed with status code 423');
  });

  it('adds the identity the document carried and the library did not', () => {
    const out = analyseException(
      { origin: 'refusal', message: 'Request failed with status code 423' },
      wire(name),
    ) as IAdtError & {
      messages: ReadonlyArray<{ t100?: { id: string; no: string } }>;
    };
    assert.equal(out.adtType, 'ExceptionResourceInvalidLockHandle');
    assert.equal(out.namespace, 'com.sap.adt');
    assertMatchObject(out.messages[0].t100, {
      id: 'SADT_RESOURCE',
      no: '026',
    });
  });

  it('still gives a message when there is no document to enrich from', () => {
    const out = analyseException(
      { origin: 'connection', message: 'JWT token has expired' },
      undefined,
    ) as IAdtError & { messages: Array<{ type: string; text: string }> };
    assert.equal(out.origin, 'connection');
    assert.deepStrictEqual(out.messages, [
      { type: 'E', text: 'JWT token has expired' },
    ]);
  });
});

describe('what a strategy never does', () => {
  it('never invents a connection failure out of a refusal', () => {
    const verdict = analyseActivation(
      ADT_NO_FAILURE,
      wire('refusal-activation-fails--01-activation'),
    ) as IAdtError;
    assert.equal(verdict.origin, 'refusal');
  });

  it('copies method and url by name, never the transport config', () => {
    const verdict = analyseDeletion(ADT_NO_FAILURE, {
      status: 200,
      data: corpusBody('refusal-delete-refused--01-deletion-delete'),
      config: {
        method: 'POST',
        url: '/sap/bc/adt/deletion/delete',
        headers: { authorization: 'Bearer MUST-NOT-APPEAR' },
      },
    } as unknown as IAdtWireResponse) as IAdtError;
    assert.deepStrictEqual(verdict.request, {
      method: 'POST',
      url: '/sap/bc/adt/deletion/delete',
    });
  });

  it('answers a token, not undefined, when there is no failure', () => {
    // "there is no strategy here" and "this is not a failure" must not be the
    // same value.
    const verdict = analyseException(
      ADT_NO_FAILURE,
      wire('check-success-verdict--01-checkrun'),
    );
    assert.equal(verdict, ADT_NO_FAILURE);
    assert.notEqual(verdict, undefined);
  });
});

describe('a check tool: findings are its answer, a check that never ran is a failure (#351)', () => {
  for (const name of [
    'refusal-check-nonexistent-object--01-checkrun',
    'check-ddlx-inactive-version--01-checkrun',
  ]) {
    it(format('%s (notProcessed) is a failure', name), () => {
      const verdict = analyseCheckTool(ADT_NO_FAILURE, wire(name));
      assert.notEqual(verdict, ADT_NO_FAILURE);
      assert.equal((verdict as IAdtError).origin, 'refusal');
    });
  }

  for (const name of [
    'refusal-syntax-check--01-checkrun',
    'check-success-verdict--01-checkrun',
    'check-ddlx-active-version--01-checkrun',
  ]) {
    it(
      format('%s (processed) is no failure, its messages the answer', name),
      () => {
        assert.equal(
          analyseCheckTool(ADT_NO_FAILURE, wire(name)),
          ADT_NO_FAILURE,
        );
      },
    );
  }

  it('a failure the library already saw stays one', () => {
    const library = {
      origin: 'http',
      message: 'refused',
    } as unknown as IAdtError;
    const answer = wire('check-success-verdict--01-checkrun');
    assert.deepStrictEqual(
      analyseCheckTool(library, answer),
      analyseException(library, answer),
    );
  });
});
