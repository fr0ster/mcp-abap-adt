/**
 * The input schemas each binary's server actually registers, read from the
 * server as a client reads them (`tools/list`): Streamable HTTP over real
 * HTTP, stdio over an in-memory transport.
 *
 * - On the four Streamable HTTP binaries every tool declares an optional
 *   string `state_handle` with the one description; a tool that declares its
 *   own (the debugger's) keeps it, required where it is required.
 * - An HTTP binary serves the tools of its stdio binary but the leftover
 *   sessions, and an HTTP schema is the stdio one plus the declaration and
 *   nothing else.
 *
 * Each on no declared system type (nothing filtered, every tool of the set
 * listed) and on each declared one (`onprem`, `cloud`, `legacy`), so a
 * schema, an enum or a tool one transport lists differently on one system
 * type fails.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { COMPACT_STATE_HANDLE_WORDS } from '../../../lib/compact/ownFields';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  binOf,
  KINDS,
  type Schema,
  SESSION_TOOLS,
  type Surface,
  transportSurfaces,
} from '../../helpers/fixtureRenderings';
import { type DeclaredType, declare } from '../../helpers/servedTools';

/** The words of the declared `state_handle` (spec §1). */
const STATE_HANDLE_WORDS =
  'The state_handle SessionOpen (compact HandlerSession open) answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused.';

/** The words of the declared `state_handle` on a binary of `kind`: compact's own, core's otherwise. */
function stateHandleWordsOf(kind: string): string {
  return kind.startsWith('compact')
    ? COMPACT_STATE_HANDLE_WORDS
    : STATE_HANDLE_WORDS;
}

/** The tools a stdio process serves and an HTTP one does not: its leftover sessions. */
const STDIO_ONLY: ReadonlySet<string> = new Set([
  'ListLeftoverSessions',
  'LogoffLeftoverSession',
]);

/**
 * The tools both transports serve, each with its transport's actions:
 * compact's HandlerSession, the leftover sessions on stdio and the long
 * session on Streamable HTTP (spec R6).
 */
const BY_TRANSPORT: ReadonlySet<string> = new Set(['HandlerSession']);

/** Each binary's surface on each transport, as one declared system type lists it. */
interface Surfaces {
  readonly http: Surface;
  readonly stdio: Surface;
}

const DECLARED: readonly DeclaredType[] = ['none', 'onprem', 'cloud', 'legacy'];

describe('the schemas each binary registers', () => {
  let standIn: AdtStandIn;
  const surfaces = new Map<DeclaredType, Surfaces>();
  let savedSystemType: string | undefined;
  /** The surfaces with nothing filtered: no system kind stated. */
  const unfiltered = (): Surfaces => {
    const found = surfaces.get('none');
    assert.ok(found !== undefined, 'no surfaces read');
    return found;
  };

  before(async () => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
    savedSystemType = process.env.SAP_SYSTEM_TYPE;
    standIn = await adtStandIn();
    for (const declared of DECLARED) {
      declare(declared);
      surfaces.set(declared, await transportSurfaces(standIn));
    }
  });

  after(async () => {
    await standIn?.close();
    if (savedSystemType === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = savedSystemType;
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  it('lists every tool of every binary, so the assertions below are not vacuous', () => {
    const counts = (surface: Surface) =>
      Object.values(surface).map((tools) => Object.keys(tools).length);
    const { http, stdio } = unfiltered();
    for (const surface of [http, stdio]) {
      assert.equal(Object.keys(surface).length, 4);
      // Compact's resource tools are one, HandlerResource (2026-12-27):
      // its smallest binary, ro, lists 14.
      for (const count of counts(surface)) assert.ok(count > 12, `${count}`);
    }
    for (const declared of DECLARED) {
      const read = surfaces.get(declared);
      assert.ok(read !== undefined, declared);
      for (const surface of [read.http, read.stdio]) {
        assert.equal(Object.keys(surface).length, 4, declared);
        for (const count of counts(surface)) assert.ok(count > 0, declared);
      }
    }
  });

  it('every HTTP binary serves the tools of its stdio binary but the leftover sessions, and its long-session tools, which no stdio binary serves, on every declared system type', () => {
    for (const [declared, { http, stdio }] of surfaces) {
      for (const kind of KINDS) {
        const httpTools = http[binOf('http', kind)] ?? {};
        const stdioTools = stdio[binOf('stdio', kind)] ?? {};
        // The leftover-session tools are a stdio process's alone
        // (httpToolDocs: `stdioOnly`).
        assert.deepStrictEqual(
          { kind, tools: Object.keys(httpTools).sort() },
          {
            kind,
            tools: [
              ...new Set([
                ...Object.keys(stdioTools).filter(
                  (name) => !STDIO_ONLY.has(name),
                ),
                ...SESSION_TOOLS[kind],
              ]),
            ].sort(),
          },
          declared,
        );
        for (const tool of Object.values(SESSION_TOOLS).flat()) {
          if (BY_TRANSPORT.has(tool)) continue;
          assert.equal(stdioTools[tool], undefined, `${declared} ${tool}`);
        }
      }
    }
  });

  it('on every HTTP binary every tool declares state_handle — the stdio schema plus that and nothing else; the debugger keeps its own, on every declared system type', () => {
    for (const [declared, { http, stdio }] of surfaces) {
      for (const kind of KINDS) {
        const httpTools = http[binOf('http', kind)] ?? {};
        const stdioTools = stdio[binOf('stdio', kind)] ?? {};
        for (const [name, schema] of Object.entries(httpTools)) {
          if (SESSION_TOOLS[kind].includes(name)) {
            // HTTP's own: declared like every other tool, optional.
            assert.deepStrictEqual(
              {
                name,
                state_handle: schema.properties?.state_handle,
                required: (schema.required ?? []).includes('state_handle'),
              },
              {
                name,
                state_handle: {
                  type: 'string',
                  description: stateHandleWordsOf(kind),
                },
                required: false,
              },
            );
            continue;
          }
          const before = stdioTools[name] as Schema;
          if (before.properties?.state_handle !== undefined) {
            // Declared by the tool itself: kept as it is, requiredness included.
            assert.deepStrictEqual(
              { name, schema },
              { name, schema: before },
              declared,
            );
            continue;
          }
          assert.deepStrictEqual(
            { name, state_handle: schema.properties?.state_handle },
            {
              name,
              state_handle: {
                type: 'string',
                description: stateHandleWordsOf(kind),
              },
            },
          );
          // The declaration and nothing else: optional, every other key as stdio's.
          const { state_handle: _added, ...rest } = schema.properties ?? {};
          assert.deepStrictEqual(
            { name, schema: { ...schema, properties: rest } },
            {
              name,
              schema: { ...before, properties: before.properties ?? {} },
            },
          );
        }
      }
    }
  });

  it('the debugger tools declare their own state_handle, required where required', () => {
    const own = Object.entries(
      unfiltered().stdio[binOf('stdio', 'core')] ?? {},
    ).filter(([, schema]) => schema.properties?.state_handle !== undefined);
    assert.ok(own.length > 0);
    assert.equal(
      own.some(([, schema]) => schema.required?.includes('state_handle')),
      true,
    );
  });
});
