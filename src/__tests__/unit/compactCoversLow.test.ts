/**
 * What compact gained when the low set left the full binaries, beyond
 * the request parity of `lowToCompact.test.ts`: the refusals that keep the new
 * arguments honest, and the function-group read-back.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import { compactReadOnlyEntries } from '@mcp-abap-adt/compact-readonly-entries';
import { assembledFromHalves } from '../../lib/compact/group';
import type {
  HandlerContext,
  HandlerEntry,
} from '../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../lib/systemContext';
import { holdingLockOf } from '../helpers/heldLocks';
import { silentLogger } from '../helpers/lowToCompact';
import { setSystemContext } from '../helpers/processSystemContext';
import { recordingConnection } from '../helpers/recordingConnection';
import { toolAnswer } from '../helpers/toolAnswer';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

function tools(): Map<string, HandlerEntry> {
  return new Map(
    // The halves joined as the compact binaries serve them: one HandlerWrite.
    assembledFromHalves([compactReadOnlyEntries(), compactModifyEntries()]).map(
      (e) => [e.toolDefinition.name, e],
    ),
  );
}

async function call(
  tool: string,
  args: Record<string, unknown>,
  connection = recordingConnection(),
): Promise<{ isError?: boolean | undefined; text: string; sent: number }> {
  const entry = tools().get(tool);
  if (!entry) throw new Error(tool);
  const context = { connection, logger: silentLogger } as HandlerContext;
  // Arguments the tool's schema refuses never reach its handler: the
  // refusal is the call's answer.
  const answered = await entry
    .call({ ...context, heldLocks: holdingLockOf(args) }, args)
    .then(toolAnswer, (error) => ({
      isError: true,
      content: [{ text: String(error) }],
    }));
  return {
    isError: answered.isError,
    text: answered.content[0]?.text ?? '',
    sent: connection.requests.length,
  };
}

describe('compact covers what the low set did', () => {
  beforeEach(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });
  afterEach(() => resetSystemContextCache());

  it('an update without lock_handle is refused before any request', async () => {
    const answered = await call('HandlerWrite', {
      action: 'update',
      object_type: 'CLASS',
      object_name: 'CLAS_A',
      source_code: 'source text',
    });
    assert.equal(answered.isError, true);
    assert.ok(
      answered.text.includes('Invalid arguments for tool HandlerWrite'),
      answered.text,
    );
    assert.ok(answered.text.includes('lock_handle'), answered.text);
    assert.equal(answered.sent, 0);
  });

  it('an update under lock_handle is the one write: no lock, no unlock', async () => {
    const connection = recordingConnection();
    await call(
      'HandlerWrite',
      {
        action: 'update',
        object_type: 'CLASS',
        object_name: 'CLAS_A',
        source_code: 'source text',
        lock_handle: 'LOCK_HANDLE_PLACEHOLDER',
      },
      connection,
    );
    assert.deepStrictEqual(
      connection.requests.map((r) => r.method),
      ['PUT'],
    );
  });

  it('source_code is checked only for CLASS, STRUCTURE and DDL', async () => {
    const answered = await call('HandlerTest', {
      action: 'syntax',
      object_type: 'PROGRAM',
      object_name: 'PROG_A',
      source_code: 'source text',
    });
    assert.equal(answered.isError, true);
    assert.ok(
      answered.text.includes(
        'source_code is read for object_type CLASS, STRUCTURE, DDL alone',
      ),
    );
    assert.equal(answered.sent, 0);
  });

  for (const part of ['object_structure']) {
    it(
      format('HandlerRead part=%s needs object_adt_type and object_name', part),
      async () => {
        const answered = await call('HandlerRead', {
          part,
          object_name: 'CLAS_A',
        });
        assert.equal(answered.isError, true);
        assert.ok(
          answered.text.includes('requires object_adt_type and object_name'),
        );
        assert.equal(answered.sent, 0);
      },
    );
  }

  for (const part of ['source', 'metadata', 'urls']) {
    it(
      format(
        'HandlerRead part=%s without object_type is refused: object_type is required',
        part,
      ),
      async () => {
        const answered = await call('HandlerRead', { part });
        assert.equal(answered.isError, true);
        assert.ok(answered.text.includes('object_type is required'));
        assert.ok(!answered.text.includes('undefined'));
        assert.equal(answered.sent, 0);
      },
    );
  }

  it('a new function module is named GROUP|MODULE for validate; check takes it alone and searches its group', async () => {
    // A validation names a module that does not exist yet: its group is the
    // caller's.
    const validated = await call('HandlerWrite', {
      action: 'validate',
      object_type: 'FUNCTION_MODULE',
      object_name: 'FM_A',
      // A validation states a description (SAP answers 400 without one):
      // given, so the name's form is what is refused.
      description: 'Text',
    });
    assert.equal(validated.isError, true);
    assert.ok(validated.text.includes('GROUP|FM_NAME'));
    assert.equal(validated.sent, 0);
    // A check reads an existing module: the repository search first.
    const connection = recordingConnection();
    await call(
      'HandlerTest',
      { action: 'syntax', object_type: 'FUNCTION_MODULE', object_name: 'FM_A' },
      connection,
    );
    assert.ok(
      connection.requests[0]?.url.startsWith(
        '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=FM_A&objectType=FUNC',
      ),
      connection.requests[0]?.url,
    );
  });

  it('HandlerWrite create FUNCTION_GROUP sends no read-back after the interface 400 — the 400 is the answer', async () => {
    const refusal =
      '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework">' +
      '<namespace id="com.sap.adt"/><type id="ExceptionResourceCreationFailure"/>' +
      '<message lang="EN">Interface SAPLFUGR_A has not been created</message></exc:exception>';
    const connection = recordingConnection([
      { status: 400, statusText: 'Bad Request', data: refusal },
    ]);
    const answered = await call(
      'HandlerWrite',
      {
        action: 'create',
        object_type: 'FUNCTION_GROUP',
        object_name: 'FUGR_A',
        package_name: 'PKG_TARGET',
        transport_request: 'XXXK900001',
        description: 'Text',
      },
      connection,
    );
    // One request per compact call: whether the group landed is the
    // caller's next call (HandlerRead part metadata), not a read of ours.
    assert.deepStrictEqual(
      connection.requests.map((r) => r.method),
      ['POST'],
    );
    assert.equal(answered.isError, true);
    assert.ok(answered.text.includes('has not been created'));
  });

  it('another refusal of a function group create is answered as it came, with no read', async () => {
    const connection = recordingConnection([
      { status: 400, statusText: 'Bad Request', data: '' },
    ]);
    const answered = await call(
      'HandlerWrite',
      {
        action: 'create',
        object_type: 'FUNCTION_GROUP',
        object_name: 'FUGR_A',
        package_name: 'PKG_TARGET',
        transport_request: 'XXXK900001',
        description: 'Text',
      },
      connection,
    );
    assert.deepStrictEqual(
      connection.requests.map((r) => r.method),
      ['POST'],
    );
    assert.equal(answered.isError, true);
  });

  it('HandlerActivate no longer names a low tool', async () => {
    const answered = await call('HandlerWrite', {
      action: 'activate',
      object_type: 'FUNCTION_MODULE',
      object_name: 'FM_A/B|C|D',
    }).catch((error: Error) => ({ text: error.message }));
    // Refused before the route by the one name of every compact tool (SC2).
    assert.ok(answered.text.includes('its function group goes in parent_name'));
    assert.doesNotMatch(answered.text, /\w+Low\b/);
  });
});
