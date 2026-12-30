/**
 * `judgedActivation`: the inactive list, read by the server after an
 * activation answer that leaves the outcome to it (adt-clients 49.0.0, C7:
 * the member sends the activation alone).
 *
 * The member is played by adt-clients' own `answering` over a recorded
 * answer, so the verdict the helper sees is the one a member hands its
 * `analyse`; the list read is a recorded answer, a refusal, or counted as
 * never made.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { answering } from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  functionGroupNamed,
  judgedActivation,
} from '../../../lib/strategies/activationJudged';
import type { InactiveListRead } from '../../../lib/strategies/activationWorklist';
import { structured } from '../../../lib/strategies/reading';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { recordingConnection } from '../../helpers/recordingConnection';

const STATED = corpusBody('activation-success-verdict--01-activation');
const SILENT = corpusBody('activation-group-alone-s4-2025--04-activation');
const LISTED = corpusBody('activation-group-alone-s4-2025--05-inactiveobjects');
const NONE_INACTIVE = corpusBody(
  'activation-reactivate-active-s4-2025--04-inactiveobjects',
);
/** No `activationExecuted`, one `W` message: the outcome left to the list (#360). */
const WARNED =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" generationExecuted="true"/><msg objDescr="Class ZCL_X" type="W" line="1" href="/sap/bc/adt/oo/classes/zcl_x/source/main#start=3,0" forceSupported="true"><shortText><txt>The method is not used.</txt></shortText></msg></chkl:messages>';

/** The group the recorded silent answer and its list are about. */
const GROUP = 'ZACT751P9325';

function wire(data: string): IAdtWireResponse {
  return { status: 200, statusText: 'OK', headers: {}, data };
}

/** The member: one answer, judged by the `analyse` it is handed. */
function member(body: string) {
  return (
    analyse: Parameters<Parameters<typeof judgedActivation>[2]>[0],
  ): ReturnType<Parameters<typeof judgedActivation>[2]> =>
    answering(async () => wire(body), structured, analyse);
}

/** A list read answering `answer`, counting its calls. */
function listRead(
  answer: () => Promise<IAdtResponse<IAdtWireResponse, IAdtError>>,
): { read: InactiveListRead; calls: () => number } {
  let calls = 0;
  return {
    read: () => {
      calls += 1;
      return answer();
    },
    calls: () => calls,
  };
}

const listed = (body: string) =>
  listRead(() =>
    answering(
      async () => wire(body),
      (answer) => answer,
    ),
  );

const refused = listRead(async () => ({
  ok: false,
  getResult: () => {
    throw new Error('no result');
  },
  getError: (): IAdtError => ({
    origin: 'refusal',
    message: 'SAP refused the list',
  }),
}));

const context = { connection: recordingConnection(), logger: undefined };

describe('judgedActivation', () => {
  it('a checklist that states its outcome reads no list', async () => {
    const list = listed(NONE_INACTIVE);
    const answered = await judgedActivation(
      context,
      functionGroupNamed(GROUP),
      member(STATED),
      list.read,
    );
    assert.equal(answered.ok, true);
    assert.equal(list.calls(), 0);
  });

  it("hands the member its starting verdict unjudged, and judges once, with the list (MIGRATION-49's order)", async () => {
    // What the member's own analyse call answered, beside what it was given:
    // a recipe that judged inside the member would hand back
    // analyseActivation's "not decided" for this silent checklist, judged
    // without the list it had not read yet.
    const seen: { given: unknown; returned: unknown }[] = [];
    const answered = await judgedActivation(
      context,
      functionGroupNamed(GROUP),
      (analyse) =>
        answering(
          async () => wire(SILENT),
          structured,
          (verdict, answer) => {
            const returned = analyse(verdict, answer);
            seen.push({ given: verdict, returned });
            return returned;
          },
        ),
      listed(LISTED).read,
    );
    assert.equal(seen.length, 1);
    assert.deepStrictEqual(seen[0]?.returned, seen[0]?.given);
    assert.equal(answered.ok, false);
    assert.match(answered.getError().message, /the inactive list still names/);
  });

  it('a silent checklist whose list still names the group is an error', async () => {
    const list = listed(LISTED);
    const answered = await judgedActivation(
      context,
      functionGroupNamed(GROUP),
      member(SILENT),
      list.read,
    );
    assert.equal(answered.ok, false);
    assert.match(answered.getError().message, /the inactive list still names/);
    assert.equal(list.calls(), 1);
  });

  it('a silent checklist and an empty list is a success: nothing was to activate', async () => {
    const list = listed(NONE_INACTIVE);
    const answered = await judgedActivation(
      context,
      functionGroupNamed(GROUP),
      member(SILENT),
      list.read,
    );
    assert.equal(answered.ok, true);
    assert.equal(list.calls(), 1);
  });

  it("a silent checklist whose list read failed is undecided, in 48.0.0's words and the read's", async () => {
    const answered = await judgedActivation(
      context,
      functionGroupNamed(GROUP),
      member(SILENT),
      refused.read,
    );
    assert.equal(answered.ok, false);
    const { message } = answered.getError();
    assert.ok(
      message.startsWith(
        "The activation's outcome could not be decided: SAP answered that no activation ran and gave no message, and reading the inactive objects failed: ",
      ),
      message,
    );
    assert.ok(message.endsWith('SAP refused the list'), message);
  });

  it('an unstated checklist and an empty list is a success, decided by the list', async () => {
    const list = listed(NONE_INACTIVE);
    const answered = await judgedActivation(
      context,
      ['/sap/bc/adt/oo/classes/zcl_x'],
      member(WARNED),
      list.read,
    );
    assert.equal(answered.ok, true);
    assert.equal(list.calls(), 1);
  });

  it('names a function group and its main program', () => {
    assert.deepEqual(functionGroupNamed(GROUP), [
      '/sap/bc/adt/functions/groups/zact751p9325',
      '/sap/bc/adt/functions/groups/zact751p9325/source/main',
    ]);
  });

  it('the default list read goes to the connection once, after a silent checklist alone', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    await judgedActivation(
      { connection, logger: undefined },
      functionGroupNamed(GROUP),
      member(SILENT),
    );
    assert.deepEqual(
      connection.requests.map((request) => `${request.method} ${request.url}`),
      ['GET /sap/bc/adt/activation/inactiveobjects'],
    );
  });
});
