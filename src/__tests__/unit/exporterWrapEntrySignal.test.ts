/**
 * A wrapped entry follows the request signal in scope (spec §4.4, §12): the
 * package reader gets it, and it is checked immediately before the handler,
 * so a stop during the resolution or a pending access check runs no handler.
 * Outside any request scope nothing changes.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { SapConfig } from '@mcp-abap-adt/connection';
import * as z from 'zod';
import * as packageReader from '../../lib/access/packageReader';
import { createAbapConnection } from '../../lib/connectionFactory';
import { credentialFromDestination } from '../../lib/credentialSources';
import { HighLevelHandlersGroup } from '../../lib/handlers/groups/HighLevelHandlersGroup';
import { HandlerExporter } from '../../lib/handlers/HandlerExporter';
import type {
  HandlerContext,
  HandlerEntry,
} from '../../lib/handlers/interfaces';
import { runWithRequestSignal } from '../../lib/requestSignal';
import { plainToolAnswer } from '../../lib/toolResult';

const SETTINGS: SapConfig = {
  url: 'https://sap.example.invalid',
  client: '100',
  authType: 'basic',
};

let ran = 0;
const probe = {
  toolDefinition: {
    name: 'CreatePackage',
    description: 'counts its runs',
    inputSchema: z.object({ package_name: z.string() }),
  },
  call: (async () => {
    ran += 1;
    return { content: [{ type: 'text', text: 'ok' }] };
  }) as never,
} as never as HandlerEntry;

beforeEach(() => {
  ran = 0;
  const handlers = [probe];
  mock.method(HighLevelHandlersGroup.prototype, 'getHandlers', () => handlers);
});
afterEach(() => mock.restoreAll());

const ARGS = { package_name: 'ZPKG' } as never;

function contextOf(): HandlerContext {
  const connection = createAbapConnection(
    SETTINGS,
    credentialFromDestination(new BasicAuthProvider('user', 'secret')),
    null,
    undefined,
    undefined,
    'onprem',
  );
  return { connection, logger: undefined } as never as HandlerContext;
}

function entryOf(exporter: HandlerExporter): HandlerEntry {
  const found = exporter
    .getHandlerEntries()
    .find((e) => e.toolDefinition.name === 'CreatePackage');
  if (found === undefined) throw new Error('no probe');
  return found;
}

describe('wrapEntry and the request signal', () => {
  it('hands the package reader the request signal in scope, a never-aborting one outside', async () => {
    const seen: AbortSignal[] = [];
    mock.method(packageReader, 'lazyPackageReader', (...a: unknown[]) => {
      seen.push(a[2] as AbortSignal);
      return {} as never;
    });
    const entry = entryOf(
      new HandlerExporter({
        accessChecks: { check: async () => ({ allowed: true }) },
      }),
    );
    const controller = new AbortController();
    await runWithRequestSignal(controller.signal, () =>
      entry.call(contextOf(), ARGS),
    );
    await entry.call(contextOf(), ARGS);
    assert.equal(seen[0], controller.signal);
    assert.notEqual(seen[1], controller.signal);
    assert.equal(seen[1]?.aborted, false);
  });

  it('ends an entry called inside an aborted scope before its handler', async () => {
    const entry = entryOf(new HandlerExporter({}));
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      runWithRequestSignal(controller.signal, () =>
        entry.call(contextOf(), ARGS),
      ),
      { message: 'The request was cancelled.' },
    );
    assert.equal(ran, 0);
    await entry.call(contextOf(), ARGS);
    assert.equal(ran, 1);
  });

  it('runs no handler when the stop comes while the system-context resolver is pending', async () => {
    const controller = new AbortController();
    let release: () => void = () => undefined;
    const pending = new Promise<null>((resolve) => {
      release = () => resolve(null);
    });
    const entry = entryOf(
      new HandlerExporter({ systemContextResolver: () => pending }),
    );
    const rejected = assert.rejects(
      runWithRequestSignal(controller.signal, () =>
        entry.call(contextOf(), ARGS),
      ),
      { message: 'The request was cancelled.' },
    );
    controller.abort();
    release();
    await rejected;
    assert.equal(ran, 0);
  });

  it('runs no handler when the stop comes while an access check is pending', async () => {
    const controller = new AbortController();
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const entry = entryOf(
      new HandlerExporter({
        accessChecks: {
          check: async () => {
            await pending;
            return { allowed: true };
          },
        },
      }),
    );
    const rejected = assert.rejects(
      runWithRequestSignal(controller.signal, () =>
        entry.call(contextOf(), ARGS),
      ),
      { message: 'The request was cancelled.' },
    );
    controller.abort();
    release();
    await rejected;
    assert.equal(ran, 0);
  });

  it('runs the invocation where the handler ran, after the last check', async () => {
    const exporter = new HandlerExporter({});
    const seen: string[] = [];
    const wrapped = (
      exporter as unknown as {
        wrapEntry(e: HandlerEntry, invoke?: unknown): HandlerEntry;
      }
    ).wrapEntry(probe, async (_call: unknown, _c: unknown, a: unknown) => {
      seen.push(JSON.stringify(a));
      return { content: [{ type: 'text', text: 'via invoke' }] };
    });
    const answer = await wrapped.call(contextOf(), ARGS);
    assert.deepEqual(seen, ['{"package_name":"ZPKG"}']);
    assert.equal(ran, 0);
    assert.equal(answer.content?.[0]?.text, 'via invoke');
  });
});

describe('plainToolAnswer', () => {
  it('keeps a result and its isError, and converts a rejection', () => {
    assert.deepEqual(
      plainToolAnswer({ result: { content: [{ type: 'text', text: 'a' }] } }),
      { content: [{ type: 'text', text: 'a' }] },
    );
    assert.deepEqual(
      plainToolAnswer({
        result: { isError: true, content: [{ text: '' }] },
      }),
      { content: [{ type: 'text', text: '' }], isError: true },
    );
    assert.equal(plainToolAnswer({ thrown: 'boom' }).isError, true);
  });
});
