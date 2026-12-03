import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { ADT_NO_FAILURE, type IAdtError } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { handleCheckClass } from '../../handlers/class/high/handleCheckClass';
import * as clients from '../../lib/clients';
import { parseStructure } from '../../lib/strategies/reading';
import { corpusBody } from '../helpers/adtCorpus';
import { assertMatchObject } from '../helpers/assertions';
import {
  fakeClientOf,
  okResponse,
  reading,
  refusedResponse,
} from '../helpers/fakeClient';

/**
 * A check tool's answer, end to end through the handler (#351): the fake
 * client judges the recorded answer with the `analyse` the handler hands it,
 * as adt-clients does, so the MCP result is the one a caller gets.
 */

let fakeClient: any;
mock.method(clients, 'createAdtClient', () => fakeClient);

const context = { connection: {} as any, logger: undefined };
const payload = (result: any) => JSON.parse(result.content[0].text);

function judgedBy(document: string) {
  return fakeClientOf({
    check: async (_config: unknown, _version: unknown, options: any) => {
      const verdict = options.analyse(ADT_NO_FAILURE, {
        status: 200,
        headers: {},
        data: document,
      } as unknown as IAdtWireResponse);
      if (verdict === ADT_NO_FAILURE) {
        return okResponse(reading(parseStructure(document), document, 200));
      }
      const { message, ...rest } = verdict as IAdtError;
      return refusedResponse(message, rest);
    },
  });
}

describe('CheckClass: a check that never ran is a failure, findings are the answer', () => {
  it('notProcessed answers isError true with SAP status text', async () => {
    const document = corpusBody(
      'refusal-check-nonexistent-object--01-checkrun',
    );
    fakeClient = judgedBy(document);
    const result: any = await handleCheckClass(context as any, {
      class_name: 'ZCL_DOES_NOT_EXIST',
    });
    assert.equal(result.isError, true);
    const body = payload(result);
    assert.equal(body.origin, 'refusal');
    assert.equal(
      body.message,
      'Resource CLASS ZMCP_BLD_NOPE_CLS99 does not exist.',
    );
  });

  it('a check that ran and found an E message answers isError false with it', async () => {
    const document = corpusBody('refusal-syntax-check--01-checkrun');
    fakeClient = judgedBy(document);
    const result: any = await handleCheckClass(context as any, {
      class_name: 'ZCL_WITH_ERROR',
    });
    assert.equal(result.isError, false);
    const body = payload(result);
    assertMatchObject(body, { ran: true });
    assert.equal(
      body.messages.some(
        (m: { type: string; text: string }) =>
          m.type === 'E' &&
          m.text === 'Type "STRONG_BUT_NOT_A_REAL_TYPE" is unknown.',
      ),
      true,
    );
  });
});
