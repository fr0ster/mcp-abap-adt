/**
 * An activation's `analyse`, as a handler hands it to its member since
 * adt-clients 49.0.0: `judgedActivation`'s recording analyse, which keeps the
 * starting verdict and the answer and hands the verdict back unjudged
 * (MIGRATION-49, step 1); the one judgement, `analyseActivation`, runs after
 * the inactive list read (`judgedActivation.test.ts` pins it). So a test
 * proves the member was given that analyse, not `analyseActivation` itself.
 */
import assert from 'node:assert/strict';
import { ADT_NO_FAILURE, type IAnalyse } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { corpusBody } from './adtCorpus';

/**
 * An activated and a refused activation answer, recorded — each one that
 * states its outcome. The recording analyse keeps the last answer it was
 * given, so the last one here must state its outcome too: an answer that
 * leaves it open would make the handler read the inactive list after a fake
 * member.
 */
const ANSWERS = [
  'activation-success-verdict--01-activation',
  'refusal-activation-fails--01-activation',
];

/** `analyse` is the recording one: each verdict handed back as given. */
export function assertRecordsTheActivationVerdict(analyse: unknown): void {
  assert.equal(typeof analyse, 'function', 'an analyse was given');
  const given = analyse as IAnalyse;
  for (const name of ANSWERS) {
    const wire: IAdtWireResponse = {
      status: 200,
      statusText: 'OK',
      headers: {},
      data: corpusBody(name),
    };
    assert.equal(given(ADT_NO_FAILURE, wire), ADT_NO_FAILURE, name);
  }
}
