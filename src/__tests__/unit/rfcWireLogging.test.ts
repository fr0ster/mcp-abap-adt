import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { format } from 'node:util';
import { createAbapConnection } from '../../lib/connectionFactory';
import { credentialFromSapConfig } from '../../lib/credentialSources';
import { assertMatchObject } from '../helpers/assertions';
import { connectionCreate as createConnectionModule } from '../helpers/packageFiles';
import { stateSystemKind } from '../helpers/systemKind';

// The system kind is required: the stand-in's is stated for every case.
beforeEach(() => {
  stateSystemKind();
});

/**
 * Whether the RFC wire logs what it carries, and who decides.
 *
 * `@mcp-abap-adt/connection` 8.1.0 added a third constructor argument to
 * `RfcTransport`: with `logWire` it puts the request headers and both bodies
 * on the debug channel, which is the only way to see a payload that was
 * mis-serialised before it reached `SADT_REST_RFC_ENDPOINT`. That question is
 * live — #222 reports `CreatePackage` losing `superPackage` over RFC while the
 * same call succeeds over HTTP, and the investigation stopped exactly here,
 * because the connector logged the method and the URI and nothing else.
 *
 * The switch is an environment variable rather than an argument: it is asked
 * by whoever is sitting in front of a misbehaving system, not by code, and an
 * argument would have to be threaded through every call site for something
 * nobody sets in production.
 *
 * The server builds the connection with connection's `createConnection`
 * (connection 16), which constructs the `RfcTransport` from the spec's
 * `wireLogger` and `rfc` options: those are what is read here.
 */
// connection's createConnection replaced on the module that defines it (the
// package index re-exports it by getter, read at call time). A connection object is all the factory keeps of what this
// returns.
const create = mock.method(
  createConnectionModule,
  'createConnection',
  // A connection's request member: the factory decodes its bodies.
  // Its transport too: the factory numbers each request it sends (`try`)
  // when a wire log is on.
  (_spec: createConnectionModule.ConnectionSpec) => ({
    transport: { send: async () => ({ status: 200, data: '', headers: {} }) },
    getSessionId: () => null,
    makeAdtRequest: async () => ({ status: 200, data: '', headers: {} }),
  }),
);

const rfcConfig = {
  url: 'https://example.invalid',
  client: '100',
  connectionType: 'rfc' as const,
  authType: 'basic' as const,
  username: 'SAPUSER01',
  password: 'irrelevant',
  ashost: 'example.invalid',
  sysnr: '00',
};

/** The destination's credential: the connector's second argument. */
const credential = credentialFromSapConfig(rfcConfig as never);

/** The last spec `createConnection` was given. */
const lastSpec = () => {
  const spec = create.mock.calls.at(-1)?.arguments[0];
  // An RFC config: the RFC spec, whose `rfc` options are read here.
  return spec?.transport === 'rfc' ? spec : undefined;
};

/** The RFC wire's options (`RfcTransport`'s third argument). */
const optionsFromLastCall = () => lastSpec()?.rfc;

/** The wire's logger, without which the option writes nothing. */
const loggerFromLastCall = () => lastSpec()?.wireLogger;

describe('the RFC wire logs only when asked', () => {
  const saved = {
    wire: process.env.DEBUG_RFC_WIRE,
    chars: process.env.DEBUG_RFC_BODY_CHARS,
  };

  afterEach(() => {
    for (const [name, value] of [
      ['DEBUG_RFC_WIRE', saved.wire],
      ['DEBUG_RFC_BODY_CHARS', saved.chars],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    create.mock.resetCalls();
  });

  const connect = () =>
    createAbapConnection(rfcConfig as never, credential, undefined);

  it('stays off when nothing asked for it', () => {
    delete process.env.DEBUG_RFC_WIRE;
    connect();
    assert.deepStrictEqual(optionsFromLastCall(), { logWire: false });
  });

  for (const value of ['true', '1']) {
    it(format('turns on for DEBUG_RFC_WIRE=%s', value), () => {
      process.env.DEBUG_RFC_WIRE = value;
      connect();
      assertMatchObject(optionsFromLastCall(), { logWire: true });
    });
  }

  it('stays off for anything else, including "yes" and an empty value', () => {
    for (const value of ['yes', 'on', '', 'false', '0']) {
      process.env.DEBUG_RFC_WIRE = value;
      connect();
      assert.deepStrictEqual(optionsFromLastCall(), { logWire: false });
    }
  });

  it('passes the ceiling through, including its two edge values', () => {
    process.env.DEBUG_RFC_WIRE = 'true';

    process.env.DEBUG_RFC_BODY_CHARS = '0';
    connect();
    // Zero is a real answer — the size and none of the bytes — so it must not
    // be treated as "unset".
    assert.deepStrictEqual(optionsFromLastCall(), {
      logWire: true,
      maxLoggedBodyChars: 0,
    });

    process.env.DEBUG_RFC_BODY_CHARS = 'Infinity';
    connect();
    assert.deepStrictEqual(optionsFromLastCall(), {
      logWire: true,
      maxLoggedBodyChars: Number.POSITIVE_INFINITY,
    });
  });

  /**
   * **A typo must not fail a connection, and must not silently become a
   * ceiling either.** `Number('lots')` is `NaN`, and what happens to it is the
   * package's decision: `@mcp-abap-adt/connection` compares `asked >= 0`,
   * which `NaN` fails, and falls back to its own default rather than throwing
   * or reaching `slice(0, NaN)`. That behaviour is depended on here, so it is
   * pinned here — if the package ever starts honouring a nonsense ceiling,
   * this is the test that notices.
   */
  it('hands a nonsense ceiling on rather than guessing at it', () => {
    process.env.DEBUG_RFC_WIRE = 'true';
    process.env.DEBUG_RFC_BODY_CHARS = 'lots';
    connect();
    const options = optionsFromLastCall();
    assert.equal(options?.logWire, true);
    assert.equal(Number.isNaN(options?.maxLoggedBodyChars), true);
  });

  /**
   * **The option alone is not the switch.** `RfcTransport` writes only when it
   * has a logger too, and the server's own path builds its connection with
   * a silent one. So asking for the wire has to bring stderr with it, or the
   * documented switch does nothing exactly where it is needed. A caller's
   * own logger still gets every line.
   */
  it('brings a logger when the caller has none and the wire was asked for', () => {
    process.env.DEBUG_RFC_WIRE = 'true';
    createAbapConnection(rfcConfig as never, credential, undefined);
    assert.notEqual(loggerFromLastCall(), undefined);
  });

  it('leaves the caller without one when the wire was not asked for', () => {
    delete process.env.DEBUG_RFC_WIRE;
    createAbapConnection(rfcConfig as never, credential, undefined);
    assert.equal(loggerFromLastCall(), undefined);
  });

  /**
   * **stdout belongs to JSON-RPC.** This server is usually run over stdio,
   * where every byte on stdout is protocol. `DefaultLogger` puts `debug` and
   * `info` there, so a wire log through one would interleave `RFC HEADERS: …`
   * with the messages the client is parsing and take the session down — a
   * debug switch that breaks the server being worse than one that prints
   * nothing, which is what this began as.
   */
  it('writes to stderr, never to the stream JSON-RPC uses', (t) => {
    process.env.DEBUG_RFC_WIRE = 'true';
    createAbapConnection(rfcConfig as never, credential, undefined);
    const supplied = loggerFromLastCall() as {
      debug: (m: string) => void;
      info: (m: string) => void;
    };

    const out: string[] = [];
    const err: string[] = [];
    const stdout = t.mock.method(process.stdout, 'write', (chunk: unknown) => {
      out.push(String(chunk));
      return true;
    });
    const stderr = t.mock.method(process.stderr, 'write', (chunk: unknown) => {
      err.push(String(chunk));
      return true;
    });
    try {
      supplied.debug('RFC HEADERS: [{"NAME":"Accept"}]');
      supplied.info('something at info');
    } finally {
      stdout.mock.restore();
      stderr.mock.restore();
    }

    assert.ok(err.join('').includes('RFC HEADERS:'));
    assert.ok(err.join('').includes('something at info'));
    assert.deepStrictEqual(out, []);
  });

  /**
   * **A caller's logger still gets every line, and stderr gets them too.**
   * The server's own logger is silent (`DEBUG_AUTH_LOG` unset) or a no-op:
   * handing it on as the wire's logger printed nothing. The wire's lines go
   * to stderr with their prefix (`rfcWireLineIds.test.ts`) and on to the
   * caller's logger as they came.
   */
  it("hands every line to the caller's own logger, and to stderr beside", (t) => {
    process.env.DEBUG_RFC_WIRE = 'true';
    const told: string[] = [];
    const mine = {
      debug: (m: string) => told.push(m),
      info() {},
      warn() {},
      error() {},
    };
    createAbapConnection(rfcConfig as never, credential, mine as never);
    const supplied = loggerFromLastCall() as { debug: (m: string) => void };
    const err: string[] = [];
    const stderr = t.mock.method(process.stderr, 'write', (chunk: unknown) => {
      err.push(String(chunk));
      return true;
    });
    try {
      supplied.debug('RFC HEADERS: []');
    } finally {
      stderr.mock.restore();
    }
    assert.deepStrictEqual(told, ['RFC HEADERS: []']);
    assert.ok(err.join('').startsWith('[WIRE '), err.join(''));
    assert.ok(err.join('').includes('RFC HEADERS: []'));
  });

  it('says nothing about the ceiling when it was not set', () => {
    process.env.DEBUG_RFC_WIRE = 'true';
    delete process.env.DEBUG_RFC_BODY_CHARS;
    connect();
    // Not `undefined` in the object either: the package has its own default
    // and should be left to apply it.
    assert.deepStrictEqual(optionsFromLastCall(), { logWire: true });
  });
});
