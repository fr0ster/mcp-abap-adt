/**
 * A worklist or result SAP sent that does not parse is the projection's
 * failure, `adapter_threw`, not the client's (`client_threw`): a parser defect
 * must not be blamed on adt-clients. Direct and recorded calls alike.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleGetATCFindings } from '../../handlers/atc/high/handleGetATCFindings';
import { handleGetATCResult } from '../../handlers/atc/high/handleGetATCResult';
import { asRecordedCall } from '../../lib/adtHeaders/scope';
import { declareSystemKind } from '../../lib/systemKind';
import { recordingConnection } from '../helpers/recordingConnection';

process.env.SAP_SYSTEM_TYPE = 'onprem';

const UNPARSABLE = '<<<';

function context() {
  const connection = recordingConnection([{ data: UNPARSABLE }]);
  declareSystemKind(connection, 'onprem');
  return { connection, logger: undefined } as never;
}

const calls = {
  findings: () =>
    handleGetATCFindings(context(), { worklist_id: 'WL1' } as never),
  result: () => handleGetATCResult(context(), { display_id: 'D1' } as never),
};

for (const [tool, call] of Object.entries(calls)) {
  describe(`${tool}: a document that does not parse`, () => {
    for (const [how, run] of [
      ['direct', call],
      ['recorded', () => asRecordedCall(call)],
    ] as const) {
      it(`${how}: adapter_threw`, async () => {
        const result = await run();
        assert.equal(result.isError, true);
        const payload = JSON.parse(result.content[0]?.text ?? '{}');
        assert.equal(payload.error, 'adapter_threw', result.content[0]?.text);
      });
    }
  });
}
