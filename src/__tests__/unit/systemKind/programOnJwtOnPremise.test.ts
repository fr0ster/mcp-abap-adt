/**
 * The credential is not the system kind (the owner's rule, plan C2e):
 * nothing is derived from the authorization — only the declared system kind
 * decides what a variant offers.
 *
 * - An on-premise system reached with a JWT credential: the program writes
 *   are listed and send their requests. Each case runs with a JWT
 *   credential in the session context (`sessionContext`, the store the
 *   removed `isCloudConnection()` read first), on `recordingConnection`
 *   with the declared kind `onprem`.
 * - A cloud system reached with a basic credential: the cloud surface keeps
 *   today's program reads and checks, and nothing more.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { SapConfig } from '@mcp-abap-adt/connection';
import {
  WRITE_ACTIONS,
  writeTypesOf,
} from '../../../lib/compact/write/definitions';
import { listedTool, statedEnvironment } from '../../../lib/listedTool';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { sessionContext } from '../../../lib/utils';
import { corpusBody } from '../../helpers/adtCorpus';
import { INACTIVE_LIST_READ } from '../../helpers/inactiveList';
import { jsonFind, listedJson } from '../../helpers/listedJson';
import {
  type PinCase,
  pinKey,
  runPinCase,
  servedEntries,
} from '../../helpers/pinCases';
import { setSystemContext } from '../../helpers/processSystemContext';
import type { SystemKind } from '../../helpers/servedTools';

const JWT_SETTINGS: SapConfig = {
  url: 'https://example.com',
  client: '100',
  authType: 'jwt',
  jwtToken: 'pin-token',
};

/** A program create states its responsible person: from the settings here. */
beforeEach(() => {
  setSystemContext({ responsible: 'PIN_RESPONSIBLE' });
});
afterEach(() => {
  resetSystemContextCache();
});

/** `c` run with `settings` as the session's credential. */
function runWith(settings: SapConfig, c: PinCase): Promise<void> {
  return sessionContext.run({ sapConfig: settings }, () => runPinCase(c));
}

/** The tool names `kind` lists. */
function listedNames(kind: SystemKind): Set<string> {
  return new Set(servedEntries(kind).keys());
}

/** The `object_type` enum `tool` is listed with on `kind`. */
function objectTypes(tool: string, kind: SystemKind): readonly string[] {
  const entry = servedEntries(kind).get(tool);
  if (entry === undefined) throw new Error(`${kind} lists no ${tool}`);
  const listed = listedTool(entry.toolDefinition, statedEnvironment(kind));
  if (!listed.listed) throw new Error(`${kind} lists no ${tool}`);
  const values = jsonFind(listedJson(listed.inputSchema), 'object_type')?.enum;
  if (values === undefined) throw new Error(`${tool} has no object_type enum`);
  return values.filter((value): value is string => typeof value === 'string');
}

/** ADT's answer to an activation that activated: a real corpus document. */
const ACTIVATED = [
  {
    status: 200,
    data: corpusBody('activation-success-verdict--01-activation'),
  },
];

/** The program activation every activate of `ZPIN_PROGRAM` sends. */
const ACTIVATE_ZPIN_PROGRAM = [
  {
    method: 'POST',
    url: '/sap/bc/adt/activation?method=activate&preauditRequested=true',
    headers: {
      Accept: 'application/xml',
      'Content-Type': 'application/vnd.sap.adt.activation+xml',
    },
    body: '<?xml version="1.0" encoding="UTF-8"?>\n<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/programs/programs/zpin_program" adtcore:name="ZPIN_PROGRAM"/>\n</adtcore:objectReferences>',
  },
  { ...INACTIVE_LIST_READ, body: undefined },
];

const onPremiseWrites: PinCase[] = [
  {
    tool: 'CreateProgram',
    variant: 'onprem',
    stand: 'recording',
    args: {
      program_name: 'ZPIN_PROGRAM',
      package_name: '$TMP',
      description: 'Pin program',
    },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/programs/programs',
        headers: {
          Accept: 'application/vnd.sap.adt.programs.programs.v2+xml',
          'Content-Type': 'application/vnd.sap.adt.programs.programs.v2+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><program:abapProgram xmlns:program="http://www.sap.com/adt/programs/programs" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="Pin program" adtcore:name="ZPIN_PROGRAM" adtcore:type="PROG/P" adtcore:responsible="PIN_RESPONSIBLE" program:application="*">\n  <adtcore:packageRef adtcore:name="$TMP"/>\n</program:abapProgram>',
      },
    ],
  },
  {
    tool: 'UpdateProgram',
    variant: 'onprem',
    stand: 'recording',
    args: { program_name: 'ZPIN_PROGRAM', source_code: 'REPORT zpin_program.' },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/programs/programs/zpin_program?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
      {
        method: 'PUT',
        url: '/sap/bc/adt/programs/programs/zpin_program/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'text/plain',
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: 'REPORT zpin_program.',
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/programs/programs/zpin_program?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'ActivateProgram',
    variant: 'onprem',
    stand: 'recording',
    args: { program_name: 'ZPIN_PROGRAM' },
    answers: ACTIVATED,
    expected: ACTIVATE_ZPIN_PROGRAM,
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'create',
      object_type: 'PROGRAM',
      object_name: 'ZPIN_PROGRAM',
      package_name: '$TMP',
      description: 'Pin program',
    },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/programs/programs',
        headers: {
          Accept: 'application/vnd.sap.adt.programs.programs.v2+xml',
          'Content-Type': 'application/vnd.sap.adt.programs.programs.v2+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><program:abapProgram xmlns:program="http://www.sap.com/adt/programs/programs" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="Pin program" adtcore:name="ZPIN_PROGRAM" adtcore:type="PROG/P" adtcore:responsible="PIN_RESPONSIBLE" program:application="*">\n  <adtcore:packageRef adtcore:name="$TMP"/>\n</program:abapProgram>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'update',
      object_type: 'PROGRAM',
      object_name: 'ZPIN_PROGRAM',
      source_code: 'REPORT zpin_program.',
      lock_handle: 'PIN_LOCK_HANDLE',
    },
    expected: [
      {
        method: 'PUT',
        url: '/sap/bc/adt/programs/programs/zpin_program/source/main?lockHandle=PIN_LOCK_HANDLE',
        headers: {
          Accept: 'text/plain',
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: 'REPORT zpin_program.',
      },
    ],
  },
  // A regression pin: the compact activate never went through the removed
  // credential check, so this row passed before the fix as well.
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'activate',
      object_type: 'PROGRAM',
      object_name: 'ZPIN_PROGRAM',
    },
    answers: ACTIVATED,
    expected: ACTIVATE_ZPIN_PROGRAM,
  },
];

describe('an on-premise system with a JWT credential', () => {
  for (const c of onPremiseWrites) {
    it(`${pinKey(c)} on premise with JWT auth sends its requests`, async () => {
      await runWith(JWT_SETTINGS, c);
    });
  }

  // The listing takes no credential input — the declared kind alone
  // decides it — so it is the same for a JWT credential (the brief's "JWT
  // credential with onprem stated: the program tools are listed and run";
  // they run in the rows above).
  it('onprem stated: the program tools are listed', async () => {
    const listed = listedNames('onprem');
    for (const tool of ['CreateProgram', 'UpdateProgram', 'ActivateProgram']) {
      assert.deepStrictEqual(
        { tool, listed: listed.has(tool) },
        {
          tool,
          listed: true,
        },
      );
    }
    for (const tool of ['HandlerWrite', 'HandlerWrite', 'HandlerWrite']) {
      assert.ok(objectTypes(tool, 'onprem').includes('PROGRAM'));
    }
  });
});

describe('a cloud system with a basic credential', () => {
  // The listing takes no credential input — the declared kind alone
  // decides it — so it is the same for a basic credential (the brief's
  // "basic credential with cloud stated").
  it("cloud stated: the cloud surface keeps today's program reads and checks, and nothing more", async () => {
    const listed = listedNames('cloud');
    for (const tool of [
      'CreateProgram',
      'UpdateProgram',
      'ActivateProgram',
      'DeleteProgram',
      'CreateProgramUnitTest',
      'UpdateProgramUnitTest',
      'RuntimeRunProgram',
    ]) {
      assert.deepStrictEqual(
        { tool, listed: listed.has(tool) },
        {
          tool,
          listed: false,
        },
      );
    }
    for (const tool of [
      'GetProgram',
      'GetProgramVersions',
      'GetProgramVersionSource',
      'GetProgramVersionDiff',
      'CheckProgram',
      'RunProgramUnitTest',
      'GetMainPrograms',
    ]) {
      assert.deepStrictEqual(
        { tool, listed: listed.has(tool) },
        {
          tool,
          listed: true,
        },
      );
    }
    // HandlerWrite lists PROGRAM on the cloud for its delete_check alone,
    // as HandlerDeletionCheck did: no create, update, lock, activate,
    // validate or delete takes it.
    for (const action of WRITE_ACTIONS) {
      assert.deepStrictEqual(
        {
          action,
          program: writeTypesOf(action, 'cloud').includes('PROGRAM'),
        },
        { action, program: action === 'delete_check' },
      );
    }
    for (const tool of ['HandlerRead', 'HandlerTest', 'HandlerWrite']) {
      assert.deepStrictEqual(
        {
          tool,
          program: objectTypes(tool, 'cloud').includes('PROGRAM'),
        },
        { tool, program: true },
      );
    }
  });

  // Through the server's dispatch (`pinServer`: basic settings, `cloud`
  // declared): the listed cloud schema refuses it. The SDK answers its
  // schema refusal as an error result, not a throw.
  it('a compact HandlerWrite create of a PROGRAM on the cloud is refused by its schema, nothing sent', async () => {
    await runPinCase({
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'server',
      args: {
        action: 'create',
        object_type: 'PROGRAM',
        object_name: 'ZPIN_PROGRAM',
        package_name: 'ZPIN_PACKAGE',
        description: 'Pin program',
      },
      refusal: 'answer',
      expected: 'none',
      ran: (answer) => {
        const text = answer.content[0]?.text ?? '';
        assert.ok(
          text.includes(
            'Input validation error: Invalid arguments for tool HandlerWrite: ',
          ),
        );
        assert.ok(
          text.includes('object_type PROGRAM is not taken by action create'),
          text,
        );
        assert.ok(!text.includes(' at object_type'), text);
      },
    });
  });
});
