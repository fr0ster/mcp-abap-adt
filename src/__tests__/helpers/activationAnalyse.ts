/**
 * An activation's `analyse`, judged by what it answers: since adt-clients
 * 49.0.0 a handler hands its member `judgedActivation`'s recording analyse,
 * which judges through `analyseActivation` — not `analyseActivation` itself —
 * so a test proves the judgement, not the function's identity.
 */
import assert from 'node:assert/strict';
import { analyseActivation } from '@mcp-abap-adt/adt-strategies';
import { ADT_NO_FAILURE, type IAnalyse } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { corpusBody } from './adtCorpus';

/**
 * An activated and a refused activation answer, recorded — each one that
 * states its outcome. The recording analyse keeps the last answer it judged,
 * so the last one here must state its outcome too: an answer that leaves it
 * open would make the handler read the inactive list after a fake member.
 */
const ANSWERS = [
  'activation-success-verdict--01-activation',
  'refusal-activation-fails--01-activation',
];

/** `analyse` answers each recorded activation as `analyseActivation` does. */
export function assertJudgesAsAnalyseActivation(analyse: unknown): void {
  assert.equal(typeof analyse, 'function', 'an analyse was given');
  const given = analyse as IAnalyse;
  for (const name of ANSWERS) {
    const wire: IAdtWireResponse = {
      status: 200,
      statusText: 'OK',
      headers: {},
      data: corpusBody(name),
    };
    assert.deepStrictEqual(
      given(ADT_NO_FAILURE, wire),
      analyseActivation(ADT_NO_FAILURE, wire),
      name,
    );
  }
}
