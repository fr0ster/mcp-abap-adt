/**
 * A script's RFC calls (`mcp.rfcCall`, `mcp.rfc`): the run's own RFC
 * conversation on its destination, bounded by the operator's allow list.
 *
 * - the start tells the script whether RFC is there and what is allowed;
 * - no RFC connection, no list, a module not on it: an error naming why,
 *   nothing opened or sent;
 * - one conversation per run, opened at the first call, calls one at a
 *   time, outputs as JSON, binary fields as `{ "$base64" }` both ways, an
 *   ABAP error's fields; nothing of a failed logon reaches the answer;
 * - closed at the run's end, on a stop too once the call running on SAP
 *   ended (its answer dropped); a call not yet sent is not sent;
 * - a sub-run has a conversation of its own;
 * - a typed header's `@rfc` refuses a run that cannot call it before any
 *   script code runs.
 *
 * Runs in the unit suite on the run harness's fake children and a fake
 * conversation; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { IRfcConversation } from '@mcp-abap-adt/connection';
import { compactScriptEntries } from '../../../lib/compact/scriptRuns/group';
import {
  createAbapConnection,
  withScriptRfc,
} from '../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { scriptRunEntries } from '../../../lib/handlers/groups/ScriptRunHandlersGroup';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { RfcAnswer } from '../../../lib/scriptRuns/rfc';
import { RFC_NOT_CLOSED_WORDS } from '../../../lib/scriptRuns/run';
import {
  deferred,
  type FakeChild,
  fakeRunner,
  RecordingStore,
  type Stand,
  type StandOptions,
  sapConnection,
  settledWithin,
  stand,
  until,
} from './runHarness';

/** A conversation that records what it is asked; its calls answered by `answer`. */
class FakeConversation implements IRfcConversation {
  alive = false;
  opens = 0;
  closes = 0;
  readonly calls: Array<{ fm: string; params: Record<string, unknown> }> = [];
  /** Held until resolved: the call in progress on SAP. */
  hold: Promise<void> | undefined;
  closeFails = false;

  constructor(
    private readonly events: string[],
    private readonly answer: (
      fm: string,
      params: Record<string, unknown>,
    ) => Record<string, unknown> = () => ({ ECHO: 'ok' }),
  ) {}

  async open(): Promise<void> {
    this.opens += 1;
    this.alive = true;
    this.events.push('rfc open');
  }

  async close(): Promise<void> {
    this.closes += 1;
    this.events.push('rfc close');
    if (this.closeFails) throw new Error('close failed');
    this.alive = false;
  }

  async call(
    fm: string,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    this.calls.push({ fm, params });
    this.events.push(`rfc call ${fm}`);
    if (this.hold !== undefined) await this.hold;
    this.events.push(`rfc answered ${fm}`);
    return this.answer(fm, params);
  }
}

/** A stand whose runs open `conversation` (a new one per opener call when `fresh`). */
function rfcStand(
  conversation: FakeConversation | (() => FakeConversation),
  options: StandOptions = {},
): Stand & { readonly openers: number } {
  let openers = 0;
  const made = stand({
    rfcModules: ['STFC_CONNECTION', 'RFC_READ_TEXT'],
    ...options,
    rfcOpener: async () => {
      openers += 1;
      const each =
        typeof conversation === 'function' ? conversation() : conversation;
      await each.open();
      return each;
    },
  });
  return Object.defineProperty(made, 'openers', {
    get: () => openers,
  }) as Stand & {
    readonly openers: number;
  };
}

/** Starts a run of `script` and readies its child; its start answer and child. */
async function running(s: Stand, script = 'return 1') {
  const at = s.runner.children.length;
  const pending = s.owner.start(s.input(script));
  await until(() => s.runner.children.length > at);
  const child = s.runner.children[at];
  assert.ok(child !== undefined);
  child.ready();
  const started = await pending;
  assert.ok(!('refused' in started));
  assert.equal(started.state, 'running');
  return { started, child };
}

/** The RFC answer `child` got to its call `id`. */
async function rfcAnswerTo(child: FakeChild, id: number): Promise<RfcAnswer> {
  let found: RfcAnswer | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'rfc-answer' && message.id === id) {
        found = message.answer;
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return found;
}

/** The `rfc` status the child's start carried. */
function startStatus(child: FakeChild): unknown {
  for (const message of child.sent) {
    if (message.type === 'start') return message.rfc;
  }
  return undefined;
}

/** The failure's reason, or `undefined` for outputs. */
function reasonOf(answer: RfcAnswer): string | undefined {
  return 'error' in answer ? answer.error.reason : undefined;
}

describe('mcp.rfc and the refusals before anything is sent', () => {
  it('no RFC connection: the start says so, and a call answers rfc_not_connected', async () => {
    const s = stand({ rfcModules: ['STFC_CONNECTION'] });
    const { started, child } = await running(s);
    assert.deepEqual(startStatus(child), {
      connected: false,
      modules: ['STFC_CONNECTION'],
    });
    child.rfc(1, 'STFC_CONNECTION', {});
    const answer = await rfcAnswerTo(child, 1);
    assert.equal(reasonOf(answer), 'rfc_not_connected');
    assert.ok('error' in answer && answer.error.message.includes('RFC'));
    const ended = started.ended();
    child.done();
    assert.equal((await ended).state, 'finished');
  });

  it('no allow list: rfc_allow_list_empty, nothing opened', async () => {
    const conversation = new FakeConversation([]);
    const s = rfcStand(conversation, { rfcModules: [] });
    const { child } = await running(s);
    assert.deepEqual(startStatus(child), { connected: true, modules: [] });
    child.rfc(1, 'STFC_CONNECTION', {});
    assert.equal(reasonOf(await rfcAnswerTo(child, 1)), 'rfc_allow_list_empty');
    assert.equal(s.openers, 0);
    assert.equal(conversation.calls.length, 0);
  });

  it('a module not on the list, a pattern, another case: rfc_module_not_allowed, nothing opened', async () => {
    const conversation = new FakeConversation([]);
    const s = rfcStand(conversation);
    const { child } = await running(s);
    child.rfc(1, 'BAPI_USER_DELETE', {});
    child.rfc(2, 'STFC_*', {});
    child.rfc(3, 'stfc_connection', {});
    for (const id of [1, 2, 3]) {
      assert.equal(
        reasonOf(await rfcAnswerTo(child, id)),
        'rfc_module_not_allowed',
      );
    }
    assert.equal(s.openers, 0);
  });

  it('an owner refuses an allow list entry that is no function module name', () => {
    const events: string[] = [];
    for (const name of ['RFC_*', '', 'rfc_read_text', 'A B']) {
      assert.throws(
        () =>
          new ScriptRunOwner({
            store: new RecordingStore(events),
            runner: fakeRunner(events),
            rfcModules: ['STFC_CONNECTION', name],
          }),
        { message: /rfcModules\[1\] is not a function module name/ },
      );
    }
  });
});

describe('the run calls on its own conversation', () => {
  it('opens one conversation at the first call, answers the outputs as JSON, closes it at the run end', async () => {
    const events: string[] = [];
    const conversation = new FakeConversation(events, (fm, params) => ({
      ECHOTEXT: params.REQUTEXT ?? fm,
      COUNT: 3,
    }));
    const s = rfcStand(conversation);
    const { started, child } = await running(s);
    assert.deepEqual(startStatus(child), {
      connected: true,
      modules: ['STFC_CONNECTION', 'RFC_READ_TEXT'],
    });
    child.rfc(1, 'STFC_CONNECTION', { REQUTEXT: 'hi' });
    child.rfc(2, 'STFC_CONNECTION', {});
    assert.deepEqual(await rfcAnswerTo(child, 1), {
      outputs: { ECHOTEXT: 'hi', COUNT: 3 },
    });
    assert.deepEqual(await rfcAnswerTo(child, 2), {
      outputs: { ECHOTEXT: 'STFC_CONNECTION', COUNT: 3 },
    });
    assert.equal(s.openers, 1);
    assert.equal(conversation.opens, 1);
    assert.equal(conversation.closes, 0);
    const ended = started.ended();
    child.done();
    const answer = await ended;
    assert.equal(answer.state, 'finished');
    assert.equal(answer.calls, 2);
    assert.equal(conversation.closes, 1);
    // Its own conversation, apart from the run's ADT session: closed before
    // the run's connection is logged off.
    assert.ok(events.indexOf('rfc close') >= 0);
  });

  it('binary fields cross as { "$base64" } both ways; malformed base64 is refused, nothing sent', async () => {
    const conversation = new FakeConversation([], (_fm, params) => ({
      BACK: params.DATA,
      PLAIN: 'x',
    }));
    const s = rfcStand(conversation);
    const { child } = await running(s);
    const bytes = Buffer.from([0, 1, 2, 250, 255]);
    child.rfc(1, 'STFC_CONNECTION', {
      DATA: { $base64: bytes.toString('base64') },
    });
    assert.deepEqual(await rfcAnswerTo(child, 1), {
      outputs: { BACK: { $base64: bytes.toString('base64') }, PLAIN: 'x' },
    });
    const sent = conversation.calls[0]?.params.DATA;
    assert.ok(Buffer.isBuffer(sent));
    assert.deepEqual(sent, bytes);
    child.rfc(2, 'STFC_CONNECTION', { DATA: { $base64: 'not base64!' } });
    child.rfc(3, 'STFC_CONNECTION', { DATA: { $base64: 'AA==', more: 1 } });
    child.rfc(4, 'STFC_CONNECTION', { DATA: { $base64: 7 } });
    for (const id of [2, 3, 4]) {
      assert.equal(
        reasonOf(await rfcAnswerTo(child, id)),
        'rfc_parameters_invalid',
      );
    }
    assert.equal(conversation.calls.length, 1);
  });

  it('an ABAP exception answers its key, message class, number, type, text and variables', async () => {
    const conversation = new FakeConversation([], () => {
      throw Object.assign(new Error('Text not found'), {
        name: 'ABAPError',
        group: 5,
        code: 4,
        codeString: 'RFC_ABAP_EXCEPTION',
        key: 'NOT_FOUND',
        abapMsgClass: 'TD',
        abapMsgType: 'E',
        abapMsgNumber: '600',
        abapMsgV1: 'ST',
        abapMsgV2: 'NAME',
        abapMsgV3: '',
        abapMsgV4: '',
      });
    });
    const s = rfcStand(conversation);
    const { child } = await running(s);
    child.rfc(1, 'RFC_READ_TEXT', { TEXT_LINES: [] });
    assert.deepEqual(await rfcAnswerTo(child, 1), {
      error: {
        reason: 'rfc_call_failed',
        message:
          'rfc_call_failed: the function module call failed: Text not found',
        key: 'NOT_FOUND',
        group: 5,
        code: 4,
        codeString: 'RFC_ABAP_EXCEPTION',
        messageClass: 'TD',
        messageType: 'E',
        messageNumber: '600',
        messageVariables: ['ST', 'NAME', '', ''],
      },
    });
  });

  it('a failed logon answers rfc_logon_failed with its key only: nothing the logon said', async () => {
    const s = stand({
      rfcModules: ['STFC_CONNECTION'],
      rfcOpener: async () => {
        throw Object.assign(new Error('user SECRET_USER password hunter2'), {
          key: 'RFC_LOGON_FAILURE',
          codeString: 'RFC_LOGON_FAILURE',
          group: 3,
          code: 2,
        });
      },
    });
    const { child } = await running(s);
    child.rfc(1, 'STFC_CONNECTION', {});
    const answer = await rfcAnswerTo(child, 1);
    assert.equal(reasonOf(answer), 'rfc_logon_failed');
    const text = JSON.stringify(answer);
    assert.ok(!text.includes('SECRET_USER'));
    assert.ok(!text.includes('hunter2'));
    assert.ok('error' in answer && answer.error.key === 'RFC_LOGON_FAILURE');
  });
});

describe('the conversation ends with the run', () => {
  it('a stop while a call runs on SAP: the call finishes, its answer dropped, the next not sent, the conversation closed', async () => {
    const events: string[] = [];
    const conversation = new FakeConversation(events);
    const held = deferred();
    conversation.hold = held.promise;
    const s = rfcStand(conversation, { parallelCalls: 2 });
    const { started, child } = await running(s);
    child.rfc(1, 'STFC_CONNECTION', {});
    child.rfc(2, 'RFC_READ_TEXT', {});
    await until(() => conversation.calls.length === 1);
    const stopped = s.owner.stop(started.handle, s.runs, 'stop');
    // The close waits for the call on SAP.
    await until(() => child.kills.length > 0);
    assert.equal(conversation.closes, 0);
    held.resolve();
    const answer = await stopped;
    assert.deepEqual(answer, { handle: started.handle, state: 'stopped' });
    assert.equal(conversation.closes, 1);
    // The second call was never sent; no answer reached the child.
    assert.deepEqual(
      conversation.calls.map((call) => call.fm),
      ['STFC_CONNECTION'],
    );
    assert.equal(
      child.sent.some((message) => message.type === 'rfc-answer'),
      false,
    );
    assert.ok(
      events.indexOf('rfc answered STFC_CONNECTION') <
        events.indexOf('rfc close'),
    );
  });

  it('a failed run closes it too; a close that fails is a cleanup failure', async () => {
    const conversation = new FakeConversation([]);
    conversation.closeFails = true;
    const s = rfcStand(conversation);
    const { started, child } = await running(s);
    child.rfc(1, 'STFC_CONNECTION', {});
    await rfcAnswerTo(child, 1);
    const ended = started.ended();
    child.failed('boom');
    const answer = await ended;
    assert.equal(answer.state, 'failed');
    assert.equal(conversation.closes, 1);
    assert.deepEqual(answer.cleanup_failures, [RFC_NOT_CLOSED_WORDS]);
  });

  it('a run that made no call opens nothing and closes nothing', async () => {
    const conversation = new FakeConversation([]);
    const s = rfcStand(conversation);
    const { started, child } = await running(s);
    const ended = started.ended();
    child.done();
    assert.equal((await ended).state, 'finished');
    assert.equal(s.openers, 0);
    assert.equal(conversation.closes, 0);
  });
});

describe('a sub-run has a conversation of its own', () => {
  it("the script's RunScript starts a run whose RFC calls open and close their own conversation", async () => {
    const made: FakeConversation[] = [];
    const s = rfcStand(
      () => {
        const each = new FakeConversation([]);
        made.push(each);
        return each;
      },
      {
        entries: [...scriptRunEntries('all'), ...compactScriptEntries('all')],
      },
    );
    const { started, child } = await running(s);
    child.rfc(1, 'STFC_CONNECTION', {});
    await rfcAnswerTo(child, 1);
    child.call(2, 'RunScript', { script: 'sub' });
    await until(() => s.runner.children.length === 2);
    const sub = s.runner.children[1];
    assert.ok(sub !== undefined);
    sub.ready();
    await until(() => sub.sent.some((message) => message.type === 'start'));
    assert.deepEqual(startStatus(sub), {
      connected: true,
      modules: ['STFC_CONNECTION', 'RFC_READ_TEXT'],
    });
    sub.rfc(1, 'RFC_READ_TEXT', {});
    await rfcAnswerTo(sub, 1);
    assert.equal(made.length, 2);
    sub.done({ ok: true });
    await until(() => made[1]?.closes === 1);
    // The parent's stays open until its own end.
    assert.equal(made[0]?.closes, 0);
    const ended = started.ended();
    child.done();
    assert.equal((await ended).state, 'finished');
    assert.equal(made[0]?.closes, 1);
  });
});

describe("a typed header's @rfc", () => {
  const header = (rfc: string): string =>
    [
      '/**',
      ' * @script reads-text',
      ' * @description Reads a text; returns its lines.',
      ' * @input {"type": "object", "properties": {}}',
      ` * @rfc ${rfc}`,
      ' * @rfc [STFC_STRUCTURE]',
      ' */',
      'return 1;',
    ].join('\n');

  it('a required module the run cannot call refuses the run before its program, naming it', async () => {
    const notConnected = stand({ rfcModules: ['RFC_READ_TEXT'] });
    const refused = await settledWithin(
      notConnected.owner.start(notConnected.input(header('RFC_READ_TEXT'))),
    );
    assert.ok(!('refused' in refused));
    assert.equal(refused.state, 'failed');
    assert.match(
      refused.error?.message ?? '',
      /^rfc_not_connected: .*RFC_READ_TEXT/,
    );
    assert.equal(notConnected.runner.children.length, 0);

    const s = rfcStand(new FakeConversation([]));
    const missing = await settledWithin(
      s.owner.start(s.input(header('DOCU_GET'))),
    );
    assert.ok(!('refused' in missing));
    assert.equal(missing.state, 'failed');
    assert.match(
      missing.error?.message ?? '',
      /^rfc_module_not_allowed: the script declares @rfc DOCU_GET,/,
    );
    assert.equal(s.runner.children.length, 0);
  });

  it('every required module allowed: the run starts; an optional one changes nothing', async () => {
    const s = rfcStand(new FakeConversation([]));
    const { started, child } = await running(s, header('RFC_READ_TEXT'));
    const ended = started.ended();
    child.done();
    assert.equal((await ended).state, 'finished');
  });
});

describe("the run's RFC is its starting connection's", () => {
  /** A connection the server's factory built for an RFC destination. */
  const rfcBuilt = () =>
    createAbapConnection(
      {
        connectionType: 'rfc',
        ashost: '127.0.0.1',
        sysnr: '00',
        client: '001',
        language: 'EN',
        authType: 'basic',
      },
      credentialFromDestination(new BasicAuthProvider('USER', 'secret')),
      undefined,
      undefined,
      undefined,
      'onprem',
    );

  it("a factory-built RFC starting connection gives the run RFC, whatever connection the host's fresh factory makes", async () => {
    // The run's own connections are the stand's fakes: built outside the factory.
    const s = stand({
      rfcModules: ['RFC_READ_TEXT'],
      rfcConnection: rfcBuilt(),
    });
    const { started, child } = await running(s);
    assert.deepEqual(startStatus(child), {
      connected: true,
      modules: ['RFC_READ_TEXT'],
    });
    const ended = started.ended();
    child.done();
    assert.equal((await ended).state, 'finished');
  });

  /** One it built over HTTP, its destination stating `scriptRfc` beside the URL or not. */
  const httpBuilt = (scriptRfc?: Parameters<typeof withScriptRfc>[1]) =>
    withScriptRfc(
      createAbapConnection(
        { url: 'https://sap.invalid', client: '001', authType: 'basic' },
        credentialFromDestination(new BasicAuthProvider('USER', 'secret')),
        undefined,
        undefined,
        undefined,
        'onprem',
      ),
      scriptRfc,
    );

  for (const [words, connection, connected] of [
    ['over HTTP alone gives none', httpBuilt(), false],
    [
      'over HTTP whose destination states an RFC address for its scripts gives it',
      httpBuilt({
        connectionType: 'rfc',
        ashost: '127.0.0.1',
        sysnr: '00',
        client: '001',
        language: 'EN',
        authType: 'basic',
      }),
      true,
    ],
  ] as const) {
    it(`a factory-built connection ${words}; ADT stays on HTTP`, async () => {
      assert.notEqual(connection.getConfig?.().connectionType, 'rfc');
      const s = stand({
        rfcModules: ['RFC_READ_TEXT'],
        rfcConnection: connection,
      });
      const { child } = await running(s);
      assert.deepEqual(startStatus(child), {
        connected,
        modules: ['RFC_READ_TEXT'],
      });
    });
  }

  it('a starting connection the factory did not build for RFC gives none, though it says rfc', async () => {
    const saying = sapConnection('says-rfc', 'RUN_USER');
    saying.getConfig = () => ({ connectionType: 'rfc' }) as never;
    const s = stand({ rfcModules: ['RFC_READ_TEXT'], rfcConnection: saying });
    const { child } = await running(s);
    assert.deepEqual(startStatus(child), {
      connected: false,
      modules: ['RFC_READ_TEXT'],
    });
  });
});
