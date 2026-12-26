/**
 * The debugger batch (spec §7): at an ABAP stop, step, step to line, stack,
 * variables, child variables, stack position and setting a variable are
 * recorded — one request each — and `DebugBatchEnd` / `HandlerDebug`
 * `batch_end` sends them in one debugger envelope on the stop's connection.
 *
 * A real server instance (the SDK client over an in-memory transport) with a
 * batch owner, the shipped debugger and batch tools of the full and the
 * compact set, and a debugger whose connections are fakes: real adt-clients
 * `AbapDebugger`s over them, every envelope and every direct request counted.
 * Nothing reaches a system. The AMDP debugger batch: `amdpDebugBatch.test.ts`.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import { AbapDebugger, AmdpDebugger } from '@mcp-abap-adt/adt-clients';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { TOOL_DEFINITION as DebugBatchAnswers_Tool } from '../../../handlers/debugger/debug/handleDebugBatchAnswers';
import type { HandlerContext } from '../../../handlers/interfaces';
import {
  BATCH_MODE_ON_WORDS,
  BATCH_MODE_OTHER_WORDS,
  batchNotServedWords,
  batchPartsMismatchWords,
} from '../../../lib/auth/serverRefusal';
import { endsBatch } from '../../../lib/batch/batchTools';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import { CompactBatchHandlersGroup } from '../../../lib/compact/batch/group';
import { CompactDebugHandlersGroup } from '../../../lib/compact/debug/group';
import { TOOL_DEFINITION as HandlerDebug_Tool } from '../../../lib/compact/debug/handleHandlerDebug';
import {
  AmdpSession,
  DebuggerInstance,
  DebugSession,
} from '../../../lib/debugger/index';
import {
  DebugBatchHandlersGroup,
  debugBatchToolEntries,
} from '../../../lib/handlers/groups/DebugBatchHandlersGroup';
import { DebugHandlersGroup } from '../../../lib/handlers/groups/DebugHandlersGroup';
import type { IHandlerGroup } from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
} from '../../../lib/toolSet';
import { corpusBody } from '../../helpers/adtCorpus';
import { assertMatchObject } from '../../helpers/assertions';
import {
  type EnvelopeAnswer,
  envelopeConnection,
  envelopeResponse,
  type InnerRequest,
  type PartAnswer,
  partByPart,
} from '../../helpers/batchEnvelope';
import { TestMcpServer } from '../../helpers/TestMcpServer';

const silent = { info() {}, debug() {}, warn() {}, error() {} };
/** What the fake port answers to an open from another connection than the instance's. */
const OPENED_FROM_ELSEWHERE =
  'opened from another connection than the instance';
const IDS = { terminalId: 'T'.repeat(32), ideId: 'I'.repeat(32) };
const MAIN = '/sap/bc/adt/amdp/debugger/main';
const XML = { 'content-type': 'application/xml' };

const ATTACH = corpusBody('debugger-run-to-line--03-attach');
const STACK = corpusBody('debugger-run-to-line--04-stack');
const STEP = corpusBody('debugger-run-to-line--05-stepruntoline');
const VARIABLES = corpusBody('debugger-run-to-line--07-variables-at-write');
const CHILDREN = corpusBody('debugger-conversation--07-children-root');
/** A step whose debuggee ended: SAP's 500 with the `debuggeeEnded` subtype. */
const ENDED = corpusBody('debugger-terminate--01-terminate-debuggee').replace(
  'terminateDebuggee',
  'debuggeeEnded',
);

type Fake = ReturnType<typeof envelopeConnection>;

interface Answer {
  content?: Array<{ type: string; text?: string }>;
  isError?: boolean;
}

const textOf = (a: Answer) => a.content?.[0]?.text ?? '';
const jsonOf = (a: Answer) => JSON.parse(textOf(a) || 'null');

/** What SAP answers to one part of a debugger envelope, by its request. */
function debuggerPart(inner: InnerRequest): PartAnswer {
  if (inner.url.includes('/stack?'))
    return { status: 200, headers: XML, body: STACK };
  if (inner.url.includes('method=getVariables'))
    return { status: 200, headers: XML, body: VARIABLES };
  if (inner.url.includes('method=getChildVariables'))
    return { status: 200, headers: XML, body: CHILDREN };
  if (inner.url.includes('method=setVariableValue'))
    return { status: 200, headers: XML, body: VARIABLES };
  return { status: 200, headers: XML, body: STEP };
}

/** A request outside an envelope: an attach, an AMDP start; answered at once. */
async function direct(request: IAbapRequestOptions): Promise<IAdtWireResponse> {
  const url = String(request.url);
  const headers: Record<string, string> = url.startsWith(`${MAIN}?`)
    ? { location: `${MAIN}/MAIN1` }
    : {};
  return {
    status: 200,
    statusText: 'OK',
    headers,
    data: url.includes('method=attach') ? ATTACH : '',
  } as IAdtWireResponse;
}

class DebugBatchServer extends TestMcpServer {
  private made?: DebuggerInstance;
  private attached = false;
  constructor(
    options: ConstructorParameters<typeof TestMcpServer>[0],
    made: DebuggerInstance,
  ) {
    super(options);
    this.made = made;
  }
  protected override debuggerFor(): DebuggerInstance {
    const made = this.made as DebuggerInstance;
    if (!this.attached) {
      this.state.attach(made);
      this.attached = true;
    }
    return made;
  }
}

type SetKind = 'full' | 'compact';

interface Stand {
  owner: InstanceBatch;
  instance: DebuggerInstance;
  /** The instance's own connection: no envelope reaches it. */
  main: Fake;
  /** Every connection the debugger opened, in order. */
  opened: Fake[];
  /** How the debuggee's envelope is answered, part by part. */
  part: { answer: (inner: InnerRequest) => PartAnswer };
  /** How a debuggee's envelope is answered as a whole, when set; else part by part. */
  envelope: { answer?: EnvelopeAnswer };
  handle(): string;
  /** Whether the instance still holds state (its handle valid). */
  holds(): boolean;
  call(name: string, args?: Record<string, unknown>): Promise<Answer>;
  /** Attaches the debuggee: the stop the batch works on. */
  attach(): Promise<void>;
  /** The stop's connection: the debuggee's. */
  stopConnection(): Fake;
  close(): Promise<void>;
}

async function stand(set: SetKind): Promise<Stand> {
  const envelope: { answer?: EnvelopeAnswer } = {};
  const part = { answer: debuggerPart };
  const opened: Fake[] = [];
  // As `openFreshConnection` does: a connection opens from the origin's own
  // connection — the instance's — and a recorder's is refused.
  const open = async (origin: HandlerContext) => {
    if (origin?.connection !== (main.connection as unknown)) {
      throw new Error(OPENED_FROM_ELSEWHERE);
    }
    const fake = envelopeConnection(
      (parts, seen) =>
        (envelope.answer ?? partByPart((p) => part.answer(p)))(parts, seen),
      direct,
    );
    opened.push(fake);
    return fake.connection as unknown as IAbapConnection;
  };
  const instance = new DebuggerInstance({
    abap: new DebugSession(
      {
        openConnection: open,
        closeConnection: async () => undefined,
        dropConnection: () => undefined,
        abapDebugger: (c, onConflict) => AbapDebugger.create(c, { onConflict }),
        requestUser: async () => 'TESTUSER',
        run: async () => ({ ok: true, output: '' }),
      },
      { ...IDS, stated: false },
    ),
    amdp: new AmdpSession({
      openConnection: open,
      closeConnection: async () => undefined,
      dropConnection: () => {},
      amdpDebugger: (c) => AmdpDebugger.create(c),
      requestUser: async () => 'TESTUSER',
      run: async () => ({ ok: true, output: '' }),
    }),
  });
  const owner = new InstanceBatch({ keepRawParts: false });
  const main = envelopeConnection(partByPart(debuggerPart));
  const placeholder = { connection: undefined as never };
  const groups: IHandlerGroup[] =
    set === 'full'
      ? [
          new DebugHandlersGroup(placeholder),
          new DebugBatchHandlersGroup(placeholder),
        ]
      : [
          new CompactDebugHandlersGroup(placeholder),
          new CompactBatchHandlersGroup(placeholder),
        ];
  const server = new DebugBatchServer(
    {
      connection: main.connection as never,
      handlersRegistry: new CompositeHandlersRegistry(groups),
      systemType: 'onprem',
      logger: silent as never,
      batch: owner,
    },
    instance,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'debug-batch', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  let stop: Fake | undefined;
  const mainContext = () =>
    ({ connection: main.connection }) as unknown as HandlerContext;
  return {
    owner,
    instance,
    main,
    opened,
    part,
    envelope,
    handle: () => server.stateHandle,
    holds: () => server.state.holdsState(),
    call: (name, args = {}) =>
      client.callTool({ name, arguments: args }).then((a) => a as Answer),
    attach: async () => {
      // As a compact attach does: the attaching session holds the stop.
      (debuggerOf(server) as DebuggerInstance).abap.bind(mainContext());
      await instance.abap.attachOnce({}, 'DEBUGGEE1');
      stop = opened[opened.length - 1];
    },
    stopConnection: () => {
      if (stop === undefined) throw new Error('no stop attached');
      return stop;
    },
    close: async () => {
      await within(client.close().catch(() => undefined));
    },
  };
}

/** The server's debugger, attached to its state as a call would attach it. */
const debuggerOf = (server: DebugBatchServer) =>
  (server as unknown as { debuggerFor(): DebuggerInstance }).debuggerFor();

/** The tool names of each set, by kind. */
const NAMES = {
  begin: { full: 'DebugBatchBegin', compact: 'HandlerDebug' },
  end: { full: 'DebugBatchEnd', compact: 'HandlerDebug' },
} as const;

const beginArgs = (set: SetKind, s: Stand) =>
  set === 'compact' ? { action: 'batch_begin', state_handle: s.handle() } : {};
const endArgs = (set: SetKind, s: Stand) =>
  set === 'compact' ? { action: 'batch_end', state_handle: s.handle() } : {};
const answersOf = async (s: Stand, set: SetKind, numbers: number[]) =>
  jsonOf(
    set === 'compact'
      ? await s.call('HandlerDebug', {
          action: 'batch_answers',
          state_handle: s.handle(),
          numbers,
        })
      : await s.call('DebugBatchAnswers', { numbers }),
  ) as Array<Record<string, any>>;

/** step, stack and variables, as each set calls them. */
function stepStackVariables(set: SetKind, handle: string) {
  return set === 'full'
    ? ([
        ['DebugStep', { state_handle: handle, action: 'over' }],
        ['DebugGetStack', { state_handle: handle }],
        ['DebugGetVariables', { state_handle: handle, names: ['lv_a'] }],
      ] as const)
    : ([
        [
          'HandlerDebug',
          { state_handle: handle, kind: 'abap', action: 'step_over' },
        ],
        [
          'HandlerDebug',
          { state_handle: handle, kind: 'abap', action: 'get_stack' },
        ],
        [
          'HandlerDebug',
          {
            state_handle: handle,
            kind: 'abap',
            action: 'get_variables',
            names: ['lv_a'],
          },
        ],
      ] as const);
}

/** Lets every pending turn run: a call that waits for nothing has settled after it. */
async function settle(): Promise<void> {
  for (let i = 0; i < 50; i += 1)
    await new Promise<void>((resolve) => setImmediate(resolve));
}

/** `promise`'s value once settled within `settle()`, else `'pending'`. */
async function within<T>(promise: Promise<T>): Promise<T | 'pending'> {
  return Promise.race([promise, settle().then(() => 'pending' as const)]);
}

/** `promise`'s value; a call still pending after `settle()` fails the test. */
async function settled<T>(promise: Promise<T>): Promise<T> {
  const value = await within(promise);
  if (value === 'pending') throw new Error('the call is still pending');
  return value;
}

const SETS: SetKind[] = ['full', 'compact'];

for (const set of SETS) {
  describe(format('the debugger batch, %s set', set), () => {
    let s: Stand;
    beforeEach(async () => {
      s = await stand(set);
    });
    afterEach(async () => {
      await s.close();
    });

    it(`${set === 'full' ? 'DebugBatchEnd' : 'HandlerDebug batch_end'} sends exactly one envelope`, async () => {
      await s.attach();
      assert.notEqual(
        (await s.call(NAMES.begin[set], beginArgs(set, s))).isError,
        true,
      );
      for (const [tool, args] of stepStackVariables(set, s.handle())) {
        assert.deepStrictEqual(await within(s.call(tool, args)), {
          content: [],
        });
      }
      const ended = await settled(s.call(NAMES.end[set], endArgs(set, s)));
      assert.notEqual(ended.isError, true);
      const envelopes = s.opened.flatMap((fake) => fake.envelopes);
      assert.equal(envelopes.length, 1);
      assert.equal(s.main.envelopes.length, 0);
    });

    it('begin needs an ABAP stop', async () => {
      const answer = await s.call(NAMES.begin[set], beginArgs(set, s));
      assert.equal(answer.isError, true);
      assert.ok(textOf(answer).includes('no debuggee is stopped'));
      assert.equal(s.owner.mode(), 'off');
    });

    it("step + stack + variables recorded into one debugger envelope on the stop's connection", async () => {
      await s.attach();
      const begun = await s.call(NAMES.begin[set], beginArgs(set, s));
      assert.deepStrictEqual(jsonOf(begun), {
        debug_batch: 'on',
        state_handle: s.handle(),
      });
      const sentBefore = s.opened.map((fake) => fake.directs.length);
      for (const [tool, args] of stepStackVariables(set, s.handle())) {
        assert.deepStrictEqual(await within(s.call(tool, args)), {
          content: [],
        });
      }
      // Recorded, never sent: no request left any connection.
      assert.deepStrictEqual(
        s.opened.map((fake) => fake.directs.length),
        sentBefore,
      );
      assert.equal(s.opened.flatMap((fake) => fake.envelopes).length, 0);
      await settled(s.call(NAMES.end[set], endArgs(set, s)));
      const stop = s.stopConnection();
      assert.equal(stop.envelopes.length, 1);
      const [envelope] = stop.envelopes;
      assert.equal(envelope?.url, '/sap/bc/adt/debugger/batch');
      assert.equal(envelope?.session, 'stateful');
      assert.deepStrictEqual(
        envelope?.parts.map((p) => `${p.method} ${p.url}`),
        [
          'POST /sap/bc/adt/debugger?method=stepOver',
          'GET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true',
          'POST /sap/bc/adt/debugger?method=getVariables',
        ],
      );
      // The stop's connection, nothing on any other.
      for (const fake of s.opened)
        if (fake !== stop) assert.equal(fake.envelopes.length, 0);
      assert.equal(s.main.envelopes.length, 0);
    });

    it(`${NAMES.end[set]} answered with fewer parts than requests: batch_parts_mismatch, no map, every number answers it`, async () => {
      await s.attach();
      await s.call(NAMES.begin[set], beginArgs(set, s));
      for (const [tool, args] of stepStackVariables(set, s.handle())) {
        assert.deepStrictEqual(await within(s.call(tool, args)), {
          content: [],
        });
      }
      s.envelope.answer = (parts) =>
        envelopeResponse(parts.slice(0, 2).map(debuggerPart));
      const ended = await settled(s.call(NAMES.end[set], endArgs(set, s)));
      assert.equal(ended.isError, true);
      assert.deepStrictEqual(jsonOf(ended), {
        error: 'batch_parts_mismatch',
        message: batchPartsMismatchWords(2, 3),
      });
      assert.equal(s.owner.mode(), 'off');
      const read = await s.call(
        set === 'compact' ? 'HandlerDebug' : 'DebugBatchAnswers',
        set === 'compact'
          ? {
              action: 'batch_answers',
              state_handle: s.handle(),
              numbers: [1, 2, 3],
            }
          : { numbers: [1, 2, 3] },
      );
      for (const entry of jsonOf(read) as Array<{ content: unknown }>) {
        assert.deepStrictEqual(entry.content, ended.content);
      }
    });

    it('the second recorded call is recorded while the first waits', async () => {
      await s.attach();
      await s.call(NAMES.begin[set], beginArgs(set, s));
      const [first, second] = stepStackVariables(set, s.handle());
      assert.deepStrictEqual(await within(s.call(first[0], first[1])), {
        content: [],
      });
      // The first call's answer waits for the envelope; the second records now.
      assert.deepStrictEqual(await within(s.call(second[0], second[1])), {
        content: [],
      });
      const summary = jsonOf(
        await settled(s.call(NAMES.end[set], endArgs(set, s))),
      );
      assert.deepStrictEqual(summary, { recorded: 2, sent: 2, received: 2 });
      assert.equal(s.stopConnection().envelopes[0]?.parts.length, 2);
    });

    it(`${NAMES.end[set]} keeps the answers by number, switches the mode off and leaves the stop as it was, also when a step's answer says the program ended`, async () => {
      await s.attach();
      const session = s.instance.abap as unknown as {
        current?: { connection: unknown; view: unknown };
      };
      const stopBefore = session.current;
      const viewBefore = structuredClone(stopBefore?.view);
      s.part.answer = (inner) =>
        inner.url.includes('method=stepOver')
          ? { status: 500, headers: XML, body: ENDED }
          : debuggerPart(inner);
      await s.call(NAMES.begin[set], beginArgs(set, s));
      for (const [tool, args] of stepStackVariables(set, s.handle())) {
        assert.deepStrictEqual(await within(s.call(tool, args)), {
          content: [],
        });
      }
      const summary = jsonOf(
        await settled(s.call(NAMES.end[set], endArgs(set, s))),
      );
      assert.deepStrictEqual(summary, { recorded: 3, sent: 3, received: 3 });
      assert.equal(s.owner.mode(), 'off');
      const answers = await answersOf(s, set, [1, 2, 3]);
      assert.deepStrictEqual(
        answers.map((a) => a.number),
        [1, 2, 3],
      );
      assert.equal(
        answers.every((a) => a.isError !== true),
        true,
      );
      assertMatchObject(JSON.parse(answers[0]?.content[0].text), {
        state: 'ended',
        reason: 'debuggee_ended',
      });
      assert.ok(answers[1]?.content[0].text.includes('frames'));
      assert.ok(answers[2]?.content[0].text.includes('LV_COUNTER'));
      // The stop as it was: the same stop, the same view, its connection open.
      assert.equal(session.current, stopBefore);
      assert.deepStrictEqual(session.current?.view, viewBefore);
      assert.equal(s.stopConnection().calls.disconnect, 0);
    });

    it("after the end the debug session opens from the call's own connection, and an ordinary debugger call that opens a connection succeeds", async () => {
      await s.attach();
      await s.call(NAMES.begin[set], beginArgs(set, s));
      const [step] = stepStackVariables(set, s.handle());
      assert.deepStrictEqual(await within(s.call(step[0], step[1])), {
        content: [],
      });
      await settled(s.call(NAMES.end[set], endArgs(set, s)));
      // The sessions' origin is the recorded call's own context: an open
      // before any other call binds them goes from the instance's connection.
      const session = s.instance.abap as unknown as {
        open(): Promise<unknown>;
      };
      assert.notEqual(await session.open(), undefined);
      const openedBefore = s.opened.length;
      const answer = await settled(
        set === 'full'
          ? s.call('DebugSetBreakpoints', {
              state_handle: s.handle(),
              breakpoints: [{ kind: 'statement', statement: 'WRITE' }],
            })
          : s.call('HandlerDebug', {
              state_handle: s.handle(),
              kind: 'abap',
              action: 'check_listener',
            }),
      );
      assert.ok(!textOf(answer).includes(OPENED_FROM_ELSEWHERE));
      assert.notEqual(answer.isError, true);
      assert.equal(s.opened.length, openedBefore + 1);
    });

    it('begin while the debugger batch is open is refused batch_mode_on', async () => {
      await s.attach();
      await s.call(NAMES.begin[set], beginArgs(set, s));
      const again = await s.call(NAMES.begin[set], beginArgs(set, s));
      assert.equal(again.isError, true);
      assert.deepStrictEqual(jsonOf(again), {
        error: 'batch_mode_on',
        message: BATCH_MODE_ON_WORDS,
      });
      assert.equal(s.owner.mode(), 'debugger');
    });

    // Batch mode is the compact sets': the full set serves no communication
    // batch to meet the debugger batch.
    if (set === 'compact') {
      it('begin of either batch refused while the other is open', async () => {
        await s.attach();
        const communication = {
          begin: ['HandlerBatch', { action: 'begin' }],
          end: ['HandlerBatch', { action: 'end' }],
        };
        await s.call(NAMES.begin[set], beginArgs(set, s));
        const other = await s.call(
          communication.begin[0] as string,
          communication.begin[1] as Record<string, unknown>,
        );
        assert.equal(other.isError, true);
        assert.deepStrictEqual(jsonOf(other), {
          error: 'batch_mode_other',
          message: BATCH_MODE_OTHER_WORDS,
        });
        assert.equal(s.owner.mode(), 'debugger');
        await settled(s.call(NAMES.end[set], endArgs(set, s)));
        await s.call(
          communication.begin[0] as string,
          communication.begin[1] as Record<string, unknown>,
        );
        assert.equal(s.owner.mode(), 'communication');
        const debug = await s.call(NAMES.begin[set], beginArgs(set, s));
        assert.equal(debug.isError, true);
        assert.deepStrictEqual(jsonOf(debug), {
          error: 'batch_mode_other',
          message: BATCH_MODE_OTHER_WORDS,
        });
        assert.equal(s.owner.mode(), 'communication');
      });

      it('begin while the communication batch is open is refused batch_mode_other, with no stop too', async () => {
        await s.call('HandlerBatch', { action: 'begin' });
        const debug = await s.call(NAMES.begin[set], beginArgs(set, s));
        assert.deepStrictEqual(jsonOf(debug), {
          error: 'batch_mode_other',
          message: BATCH_MODE_OTHER_WORDS,
        });
        assert.equal(s.owner.mode(), 'communication');
      });
    }

    it('breakpoint and listener tools refused while open', async () => {
      await s.attach();
      await s.call(NAMES.begin[set], beginArgs(set, s));
      const handle = s.handle();
      const refused: Array<[string, Record<string, unknown>]> =
        set === 'full'
          ? [
              [
                'DebugSetBreakpoints',
                {
                  state_handle: handle,
                  breakpoints: [{ kind: 'statement', statement: 'WRITE' }],
                },
              ],
              ['DebugListBreakpoints', { state_handle: handle }],
              ['DebugWait', { state_handle: handle }],
              ['DebugStep', { state_handle: handle, action: 'detach' }],
            ]
          : [
              [
                'HandlerDebug',
                {
                  state_handle: handle,
                  kind: 'abap',
                  action: 'set_breakpoints',
                  breakpoints: [{ statement: 'WRITE' }],
                },
              ],
              [
                'HandlerDebug',
                {
                  state_handle: handle,
                  kind: 'abap',
                  action: 'listen',
                  hold_seconds: 1,
                },
              ],
              [
                'HandlerDebug',
                {
                  state_handle: handle,
                  kind: 'abap',
                  action: 'get_memory_sizes',
                },
              ],
            ];
      const sentBefore = s.opened.map((fake) => fake.directs.length);
      for (const [tool, args] of refused) {
        const answer = await s.call(tool, args);
        assert.equal(answer.isError, true);
        assert.deepStrictEqual(jsonOf(answer), {
          error: 'batch_not_recordable',
          message: batchNotServedWords(tool),
        });
      }
      assert.deepStrictEqual(
        s.opened.map((fake) => fake.directs.length),
        sentBefore,
      );
      assert.deepStrictEqual(
        jsonOf(await settled(s.call(NAMES.end[set], endArgs(set, s)))),
        {
          recorded: 0,
          sent: 0,
          received: 0,
        },
      );
      assert.equal(s.opened.flatMap((fake) => fake.envelopes).length, 0);
    });
  });
}

describe('a complete DebugStop ends the debugger batch answers with the debug state', () => {
  it('after the end the answers are kept; DebugStop drops them: nothing held, the handle answers not available', async () => {
    const s = await stand('full');
    try {
      await s.attach();
      const handle = s.handle();
      await s.call('DebugBatchBegin', {});
      await within(s.call('DebugGetStack', { state_handle: handle }));
      await settled(s.call('DebugBatchEnd', {}));
      assert.equal(s.owner.holdsState(), true);
      const stopped = await settled(
        s.call('DebugStop', { state_handle: handle }),
      );
      assert.notEqual(stopped.isError, true);
      assert.equal(s.owner.holdsState(), false);
      assert.equal(s.holds(), false);
      const after = await s.call('DebugGetStack', { state_handle: handle });
      assert.equal(after.isError, true);
      assert.ok(textOf(after).includes('state is not available'));
    } finally {
      await s.close();
    }
  });
});

/**
 * The seven record paths, through each set's handler: the call's arguments
 * and the one request it records.
 */
const LINE = { object_type: 'PROG', object_name: 'ZTEST', line: 3 };
/** The same line as the compact tool names its holder. */
const COMPACT_LINE = { ...LINE, object_type: 'PROGRAM' };
const RECORD_PATHS: Array<{
  path: string;
  full: [string, Record<string, unknown>];
  compact: [string, Record<string, unknown>];
  request: string | RegExp;
}> = [
  {
    path: 'step',
    full: ['DebugStep', { action: 'into' }],
    compact: ['HandlerDebug', { kind: 'abap', action: 'step_into' }],
    request: 'POST /sap/bc/adt/debugger?method=stepInto',
  },
  {
    path: 'step to line',
    full: ['DebugStepToLine', { mode: 'run', ...LINE }],
    compact: [
      'HandlerDebug',
      { kind: 'abap', action: 'step_run_to_line', ...COMPACT_LINE },
    ],
    request:
      /^POST \/sap\/bc\/adt\/debugger\?method=stepRunToLine&uri=.*ztest.*start%3D3$/,
  },
  {
    path: 'stack',
    full: ['DebugGetStack', {}],
    compact: ['HandlerDebug', { kind: 'abap', action: 'get_stack' }],
    request: 'GET /sap/bc/adt/debugger/stack?emode=_&semanticURIs=true',
  },
  {
    path: 'variables',
    full: ['DebugGetVariables', { names: ['lv_a'] }],
    compact: [
      'HandlerDebug',
      { kind: 'abap', action: 'get_variables', names: ['lv_a'] },
    ],
    request: 'POST /sap/bc/adt/debugger?method=getVariables',
  },
  {
    path: 'child variables',
    full: ['DebugGetVariables', { parents: ['@ROOT'] }],
    compact: [
      'HandlerDebug',
      { kind: 'abap', action: 'get_child_variables', parents: ['@ROOT'] },
    ],
    request: 'POST /sap/bc/adt/debugger?method=getChildVariables',
  },
  {
    path: 'stack position',
    full: ['DebugSetStackPosition', { position: 2 }],
    compact: [
      'HandlerDebug',
      { kind: 'abap', action: 'set_stack_position', position: 2 },
    ],
    request: 'POST /sap/bc/adt/debugger?method=setStackPosition&position=2',
  },
  {
    path: 'set a variable',
    full: ['DebugSetVariable', { name: 'lv_a', value: '7' }],
    compact: [
      'HandlerDebug',
      {
        kind: 'abap',
        action: 'set_variable_value',
        variable_name: 'lv_a',
        value: '7',
      },
    ],
    request:
      'POST /sap/bc/adt/debugger?method=setVariableValue&variableName=LV_A',
  },
];

for (const set of SETS) {
  describe(format('every record path, %s set', set), () => {
    for (const [_path, p] of RECORD_PATHS.map((p) => [p.path, p] as const)) {
      it(
        format('%s records exactly its one request into the envelope', _path),
        async () => {
          const s = await stand(set);
          try {
            await s.attach();
            await s.call(NAMES.begin[set], beginArgs(set, s));
            const sentBefore = s.opened.map((fake) => fake.directs.length);
            const [tool, args] = p[set];
            assert.deepStrictEqual(
              await within(s.call(tool, { state_handle: s.handle(), ...args })),
              { content: [] },
            );
            // Recorded, never sent on its own.
            assert.deepStrictEqual(
              s.opened.map((fake) => fake.directs.length),
              sentBefore,
            );
            const summary = jsonOf(
              await settled(s.call(NAMES.end[set], endArgs(set, s))),
            );
            assert.deepStrictEqual(summary, {
              recorded: 1,
              sent: 1,
              received: 1,
            });
            const envelopes = s.opened.flatMap((fake) => fake.envelopes);
            assert.equal(envelopes.length, 1);
            const parts = (envelopes[0]?.parts ?? []).map(
              (part) => `${part.method} ${part.url}`,
            );
            assert.equal(parts.length, 1);
            if (typeof p.request === 'string')
              assert.equal(parts[0], p.request);
            else assert.match(parts[0] ?? '', p.request);
            assert.deepStrictEqual(
              s.opened.map((fake) => fake.directs.length),
              sentBefore,
            );
          } finally {
            await s.close();
          }
        },
      );
    }
  });
}

describe('the debugger batch, compact step to line', () => {
  it('step to line without object_type/object_name refused', async () => {
    const s = await stand('compact');
    try {
      await s.attach();
      await s.call('HandlerDebug', {
        action: 'batch_begin',
        state_handle: s.handle(),
      });
      for (const missing of ['object_type', 'object_name'] as const) {
        const args: Record<string, unknown> = {
          state_handle: s.handle(),
          kind: 'abap',
          action: 'step_run_to_line',
          object_type: 'PROGRAM',
          object_name: 'ZTEST',
          line: 3,
        };
        delete args[missing];
        const answer = await s.call('HandlerDebug', args);
        assert.equal(answer.isError, true);
        assert.ok(
          textOf(answer).includes(
            `${missing} is required for step_run_to_line`,
          ),
          textOf(answer),
        );
      }
      // Refused before anything was recorded: no number, nothing sent.
      assert.deepStrictEqual(
        jsonOf(
          await s.call('HandlerDebug', {
            action: 'batch_end',
            state_handle: s.handle(),
          }),
        ),
        { recorded: 0, sent: 0, received: 0 },
      );
      assert.equal(s.opened.flatMap((fake) => fake.envelopes).length, 0);
    } finally {
      await s.close();
    }
  });
});

describe('which sets serve the debugger batch tools', () => {
  const halves = {
    readOnly: compactReadOnlyEntries,
    data: compactDataEntries,
    modify: compactModifyEntries,
    run: compactRunEntries,
  };
  const namesOf = (groups: IHandlerGroup[]) =>
    new Set(
      groups.flatMap((g) => g.getHandlers().map((e) => e.toolDefinition.name)),
    );
  const context = { connection: undefined as never };
  it('DebugBatch* only in the core sets, HandlerDebug only in the compact ones', () => {
    for (const transport of ['stdio', 'http'] as const) {
      const full = namesOf(
        fullToolSet.groups(context, transport, { dataTools: false }),
      );
      const fullRo = namesOf(
        fullReadOnlyToolSet.groups(context, transport, { dataTools: false }),
      );
      const compact = namesOf(
        compactToolSetOf(halves).groups(context, transport, {
          dataTools: false,
        }),
      );
      const compactRo = namesOf(
        compactReadOnlyToolSetOf(halves).groups(context, transport, {
          dataTools: false,
        }),
      );
      assert.equal(full.has('DebugBatchBegin'), true);
      assert.equal(full.has('DebugBatchEnd'), true);
      // The full set's reader of the debugger batch's answers.
      assert.equal(full.has('DebugBatchAnswers'), true);
      assert.equal(full.has('HandlerDebug'), false);
      assert.equal(compact.has('HandlerDebug'), true);
      assert.equal(compact.has('DebugBatchBegin'), false);
      assert.equal(compact.has('DebugBatchEnd'), false);
      assert.equal(compact.has('DebugBatchAnswers'), false);
      // Each read-only set serves its write set's (2026-12-19).
      const batchOf = (names: ReadonlySet<string>) =>
        [...names].filter((name) => name.includes('DebugBatch')).sort();
      assert.deepEqual(batchOf(fullRo), batchOf(full));
      assert.deepEqual(batchOf(compactRo), batchOf(compact));
    }
  });
});

describe("DebugBatchAnswers, the full set's reader of the debugger batch", () => {
  const entry = debugBatchToolEntries().find(
    (e) => e.toolDefinition.name === 'DebugBatchAnswers',
  );

  it('works on no connection and takes number or numbers, each at least 1', () => {
    assert.equal(entry?.connectionless, true);
    const schema = DebugBatchAnswers_Tool.inputSchema;
    assert.equal(schema.safeParse({ number: 1 }).success, true);
    assert.equal(schema.safeParse({ numbers: [1, 2] }).success, true);
    assert.equal(schema.safeParse({ number: 0 }).success, false);
    assert.equal(schema.safeParse({ numbers: [] }).success, false);
  });

  it('HandlerDebug names its batch_answers action by the same function', () => {
    assert.ok(
      HandlerDebug_Tool.description.includes(
        "reads each recorded debugger call's outcome by its number",
      ),
      HandlerDebug_Tool.description,
    );
  });
});

describe('the end of the debugger batch', () => {
  it("DebugBatchEnd and HandlerDebug with action 'batch_end' end the debugger batch; with numbers it ends none", () => {
    assert.equal(endsBatch('DebugBatchEnd', {}), 'debugger');
    assert.equal(
      endsBatch('HandlerDebug', { action: 'batch_end' }),
      'debugger',
    );
    assert.equal(
      endsBatch('HandlerDebug', { action: 'batch_end', number: 1 }),
      undefined,
    );
    for (const action of ['batch_begin', 'batch_answers', 'end', undefined]) {
      assert.equal(endsBatch('HandlerDebug', { action }), undefined);
    }
    assert.equal(endsBatch('HandlerBatch', { action: 'end' }), 'communication');
  });

  it("HandlerDebug action 'batch_end' with a number is refused and the batch stays open", async () => {
    const s = await stand('compact');
    try {
      await s.attach();
      await s.call('HandlerDebug', {
        action: 'batch_begin',
        state_handle: s.handle(),
      });
      const answer = await settled(
        s.call('HandlerDebug', {
          action: 'batch_end',
          state_handle: s.handle(),
          number: 1,
        }),
      );
      assert.equal(answer.isError, true);
      assert.ok(
        textOf(answer).includes(
          'number is not an argument of action batch_end',
        ),
        textOf(answer),
      );
      assert.equal(s.owner.mode(), 'debugger');
    } finally {
      await s.close();
    }
  });
});
