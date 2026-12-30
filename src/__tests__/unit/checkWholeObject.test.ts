/**
 * #498: a program and a function group are a main program and its includes,
 * each active or inactive on its own. SAP takes `chkrun:version` for the main
 * program alone, and `inactive` of one with no inactive version checked an
 * empty text ("The REPORT/PROGRAM statement is missing…") on a sound object
 * (measured on premise, 2026-12-30).
 *
 * On the wire, `HandlerTest` syntax: `inactive` is one check run that names
 * no version, in and out of batch mode, with no metadata read before it;
 * `active` and no `version` name the active one; another type is as before.
 * The answer names no version, and SAP's refusal reaches the model.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { format } from 'node:util';
import * as connectionFactory from '../../lib/connectionFactory';
import { corpusBody } from '../helpers/adtCorpus';
import type { PartAnswer } from '../helpers/batchEnvelope';
import { batchStand, beyondLogon, payloadOf } from '../helpers/batchStand';
import { stateSystemKind } from '../helpers/systemKind';

stateSystemKind('onprem');
process.env.SAP_SYSTEM_TYPE = 'onprem';

const CHECKRUNS = '/sap/bc/adt/checkruns?reporters=abapCheckRun';

const checked = (): PartAnswer => ({
  status: 200,
  statusText: 'OK',
  headers: { 'content-type': 'application/vnd.sap.adt.checkmessages+xml' },
  body: corpusBody('check-success-verdict--01-checkrun'),
});

const refused = (): PartAnswer => ({
  status: 400,
  statusText: 'Bad Request',
  headers: { 'content-type': 'application/xml' },
  body: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionInvalidData"/><message lang="EN">No version was given</message><localizedMessage lang="EN">No version was given</localizedMessage></exc:exception>',
});

/** A request as the cases compare it: its address and the version its body names. */
function seen(method: string, url: string, body: string | undefined) {
  const at = url.indexOf('/sap/bc/adt/');
  const named = body?.split('chkrun:version="')[1]?.split('"')[0];
  return `${method.toUpperCase()} ${at < 0 ? url : url.slice(at)} ${named ?? 'no version'}`;
}

const syntax = (object_type: string, version: string | undefined) => ({
  action: 'syntax',
  object_type,
  object_name: 'Z_MCP_A',
  ...(version === undefined ? {} : { version }),
});

/** What one `HandlerTest` call outside batch mode sent, and its answer. */
async function direct(
  args: Record<string, unknown>,
  part: () => PartAnswer = checked,
) {
  const s = await batchStand({ tools: ['HandlerTest'], part });
  const answer = await s.call('HandlerTest', args);
  const sent = s.built.flatMap((b) =>
    beyondLogon(b.directs).map((r) =>
      seen(
        r.method ?? 'GET',
        r.url,
        typeof r.data === 'string' ? r.data : undefined,
      ),
    ),
  );
  await s.close();
  return { sent, answer };
}

describe('the check of an object made of several (#498)', () => {
  beforeEach(() => {
    mock.method(connectionFactory, 'systemKindOf', () => 'onprem');
    mock.method(connectionFactory, 'withSystemKindOf', (view: object) => view);
  });
  afterEach(() => mock.restoreAll());

  for (const [type, version, named] of [
    ['PROGRAM', 'inactive', 'no version'],
    ['PROGRAM', 'active', 'active'],
    ['PROGRAM', undefined, 'active'],
    ['FUNCTION_GROUP', 'inactive', 'no version'],
    ['FUNCTION_GROUP', 'active', 'active'],
    ['FUNCTION_GROUP', undefined, 'active'],
    ['CLASS', 'inactive', 'inactive'],
    ['CLASS', 'active', 'active'],
  ] as const) {
    it(
      format('%s, version %s: one check run, %s named', type, version, named),
      async () => {
        const { sent, answer } = await direct(syntax(type, version));
        assert.deepStrictEqual(
          { sent, answered: Object.keys(payloadOf(answer)) },
          {
            sent: [`POST ${CHECKRUNS} ${named}`],
            answered: ['ran', 'status_text'],
          },
        );
      },
    );
  }

  for (const type of ['PROGRAM', 'FUNCTION_GROUP']) {
    it(format('%s inactive in batch mode: one part', type), async () => {
      const s = await batchStand({ tools: ['HandlerTest'], part: checked });
      s.begin();
      await s.call('HandlerTest', syntax(type, 'inactive'));
      await s.end();
      const envelopes = s.built.flatMap((b) =>
        b.envelopes.map((e) =>
          e.parts.map((p) => seen(p.method, p.url, p.body)),
        ),
      );
      await s.close();
      assert.deepStrictEqual(envelopes, [[`POST ${CHECKRUNS} no version`]]);
    });

    it(format("%s inactive refused: SAP's refusal", type), async () => {
      const { sent, answer } = await direct(syntax(type, 'inactive'), refused);
      assert.deepStrictEqual(
        {
          sent,
          isError: answer.isError,
          said: JSON.stringify(payloadOf(answer)).includes(
            'No version was given',
          ),
        },
        {
          sent: [`POST ${CHECKRUNS} no version`],
          isError: true,
          said: true,
        },
      );
    });
  }
});
