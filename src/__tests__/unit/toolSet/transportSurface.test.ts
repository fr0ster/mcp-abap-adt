/**
 * The input schemas each binary's server actually registers, read from the
 * server as a client reads them (`tools/list`): Streamable HTTP over real
 * HTTP, SSE over a real SSE stream, stdio over an in-memory transport.
 *
 * - On the four Streamable HTTP binaries every tool declares an optional
 *   string `state_handle` with the one description; a tool that declares its
 *   own (the debugger's) keeps it, required where it is required.
 * - SSE registers the schemas stdio registers, and an HTTP schema is the
 *   SSE one plus the declaration and nothing else.
 *
 * Each on no declared system type (nothing filtered, every tool of the set
 * listed) and on each declared one (`onprem`, `cloud`, `legacy`), so a
 * schema, an enum or a tool one transport lists differently on one system
 * type fails.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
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

/** The tools a stdio process serves and an SSE one does not: its leftover sessions. */
const STDIO_ONLY: ReadonlySet<string> = new Set([
  'ListLeftoverSessions',
  'LogoffLeftoverSession',
  'HandlerLeftoverSessionList',
  'HandlerLeftoverSessionLogoff',
]);

/** Each binary's surface on each transport, as one declared system type lists it. */
interface Surfaces {
  readonly http: Surface;
  readonly stdio: Surface;
  readonly sse: Surface;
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
    const { http, stdio, sse } = unfiltered();
    for (const surface of [http, stdio, sse]) {
      assert.equal(Object.keys(surface).length, 4);
      for (const count of counts(surface)) assert.ok(count > 15);
    }
    for (const declared of DECLARED) {
      const read = surfaces.get(declared);
      assert.ok(read !== undefined, declared);
      for (const surface of [read.http, read.stdio, read.sse]) {
        assert.equal(Object.keys(surface).length, 4, declared);
        for (const count of counts(surface)) assert.ok(count > 0, declared);
      }
    }
  });

  it('SSE registers the schemas stdio registers, on every declared system type', () => {
    for (const [declared, { stdio, sse }] of surfaces) {
      for (const kind of KINDS) {
        const stdioTools = stdio[binOf('stdio', kind)] ?? {};
        // The leftover-session tools are a stdio process's alone
        // (httpToolDocs: `stdioOnly`); SSE registers every other one.
        assert.deepStrictEqual(
          Object.keys(sse[binOf('sse', kind)] ?? {}).sort(),
          Object.keys(stdioTools)
            .filter((name) => !STDIO_ONLY.has(name))
            .sort(),
          `${declared} ${kind}`,
        );
        for (const [name, schema] of Object.entries(
          sse[binOf('sse', kind)] ?? {},
        )) {
          assert.deepStrictEqual(
            { name, schema },
            { name, schema: stdioTools[name] },
            `${declared} ${kind}`,
          );
        }
      }
    }
  });

  it('every HTTP binary serves the tools of its SSE binary and its long-session tools, which no stdio or SSE binary serves, on every declared system type', () => {
    for (const [declared, { http, stdio, sse }] of surfaces) {
      for (const kind of KINDS) {
        const httpTools = http[binOf('http', kind)] ?? {};
        const sseTools = sse[binOf('sse', kind)] ?? {};
        const stdioTools = stdio[binOf('stdio', kind)] ?? {};
        assert.deepStrictEqual(
          { kind, tools: Object.keys(httpTools).sort() },
          {
            kind,
            tools: [...Object.keys(sseTools), ...SESSION_TOOLS[kind]].sort(),
          },
          declared,
        );
        for (const tool of Object.values(SESSION_TOOLS).flat()) {
          assert.equal(sseTools[tool], undefined, `${declared} ${tool}`);
          assert.equal(stdioTools[tool], undefined, `${declared} ${tool}`);
        }
      }
    }
  });

  it('on every HTTP binary every tool declares state_handle — the SSE schema plus that and nothing else; the debugger keeps its own, on every declared system type', () => {
    for (const [declared, { http, sse }] of surfaces) {
      for (const kind of KINDS) {
        const httpTools = http[binOf('http', kind)] ?? {};
        const sseTools = sse[binOf('sse', kind)] ?? {};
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
                  description: STATE_HANDLE_WORDS,
                },
                required: false,
              },
            );
            continue;
          }
          const before = sseTools[name] as Schema;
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
              state_handle: { type: 'string', description: STATE_HANDLE_WORDS },
            },
          );
          // The declaration and nothing else: optional, every other key as SSE's.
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
      unfiltered().sse[binOf('sse', 'core')] ?? {},
    ).filter(([, schema]) => schema.properties?.state_handle !== undefined);
    assert.ok(own.length > 0);
    assert.equal(
      own.some(([, schema]) => schema.required?.includes('state_handle')),
      true,
    );
  });
});
