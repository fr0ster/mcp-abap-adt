/**
 * `@mcp-abap-adt/http` keeps every name it exported before its code moved to
 * `@mcp-abap-adt/server-runtime` (19.2.0): the compiler checks the names
 * (`exports.typecheck.ts`, `npm --prefix http run test:check`).
 *
 * Here, the one export that is not a plain re-export: http's
 * `StreamableHttpServer` answers http's version when it is constructed without
 * one, whatever version the runtime has.
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, mock } from 'node:test';
import * as runtimeVersion from '../../../server-runtime/src/runtimeVersion';

// server-runtime's RUNTIME_VERSION replaced on its module before the servers
// load (they read it when constructed): the entry's
// own version must win over it.
mock.property(runtimeVersion, 'RUNTIME_VERSION', '0.0.0-runtime');

import type { IHttpApplication } from '@mcp-abap-adt/lib/embeddable';
import { CompositeHandlersRegistry } from '@mcp-abap-adt/lib/handlers';
import * as runtime from '@mcp-abap-adt/server-runtime/http/server';
import express from 'express';
import { HTTP_VERSION } from '../httpVersion';
import * as http from '../index';

/** The version the server's `/health` answers. */
async function versionAnswered(server: {
  registerRoutes(app: IHttpApplication): void;
}): Promise<string | undefined> {
  const app = express();
  server.registerRoutes(app as unknown as IHttpApplication);
  const listener: Server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  try {
    const { port } = listener.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/mcp/health`);
    const body = (await res.json()) as { version?: string };
    return body.version;
  } finally {
    await new Promise<void>((resolve) => listener.close(() => resolve()));
  }
}

describe("http's StreamableHttpServer answers http's version", () => {
  it('the runtime version module is mocked to another value', async () => {
    const server = new runtime.StreamableHttpServer(
      new CompositeHandlersRegistry([]),
    );
    assert.equal(await versionAnswered(server), '0.0.0-runtime');
    assert.notEqual(HTTP_VERSION, '0.0.0-runtime');
  });

  it('without a version: HTTP_VERSION', async () => {
    const server = new http.StreamableHttpServer(
      new CompositeHandlersRegistry([]),
    );
    assert.equal(await versionAnswered(server), HTTP_VERSION);
  });

  it('with a version: that version', async () => {
    const server = new http.StreamableHttpServer(
      new CompositeHandlersRegistry([]),
      { version: '9.9.9-given' },
    );
    assert.equal(await versionAnswered(server), '9.9.9-given');
  });

  it('is the runtime StreamableHttpServer underneath', () => {
    const server = new http.StreamableHttpServer(
      new CompositeHandlersRegistry([]),
    );
    assert.ok(server instanceof runtime.StreamableHttpServer);
  });
});
