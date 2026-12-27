/**
 * A recorded call reads whole (ARCHITECTURE.md "Transport Servers"): the context a call recorded in a
 * communication batch or in a read envelope runs in carries no read buffer
 * — its connection is the envelope's recorder, and a `304` inside a
 * multipart answer is not measured — while the same tool called outside
 * gets the instance's buffer, one scope per instance. Observed through a probe handler, served
 * under a recordable tool's name, that writes down the buffer of its
 * context and sends one request.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import * as z from 'zod';
import type { HandlerContext } from '../../../handlers/interfaces';
import { InstanceEnvelopes } from '../../../lib/batch/InstanceEnvelopes';
import type { IHandlerGroup } from '../../../lib/handlers/interfaces';
import { headerContext } from '../../../lib/httpTransport/headerSource';
import type {
  Entry,
  ReadBufferScope,
} from '../../../lib/sourceParts/readBuffer';
import type { PartAnswer } from '../../helpers/batchEnvelope';
import { batchStand } from '../../helpers/batchStand';

process.env.SAP_SYSTEM_TYPE = 'onprem';

afterEach(() => mock.restoreAll());

const HEADERS = {
  'x-sap-url': 'https://system.invalid',
  'x-sap-login': 'USER_A',
  'x-sap-password': 'secret-a',
};

/** The same user, a renewed password. */
const RENEWED = { ...HEADERS, 'x-sap-password': 'secret-a-renewed' };

/** Another user on the same system: on one instance the scope is still the instance's. */
const OTHER_USER = {
  ...HEADERS,
  'x-sap-login': 'USER_B',
  'x-sap-password': 'secret-b',
};

/** An outline entry, its response never read here. */
const OUTLINE_ENTRY: Entry = {
  kind: 'outline',
  kept: {
    response: {
      ok: true,
      getResult: () => {
        throw new Error('not read here');
      },
    },
    etag: 'm1',
    textBytes: 2,
  },
};

const sap = (): PartAnswer => ({
  status: 200,
  statusText: 'OK',
  headers: { 'content-type': 'text/plain' },
  body: 'source',
});

/** A group serving `name`, its handler writing down its context's buffer. */
function probe(
  name: string,
  argument: string,
  seen: Array<ReadBufferScope | undefined>,
): IHandlerGroup {
  return {
    getName: () => 'read-buffer-probe',
    getHandlers: () => [
      {
        toolDefinition: {
          name,
          description: name,
          inputSchema: z.object({
            action: z.string().optional(),
            [argument]: z.string().optional(),
          }),
        },
        // Two parameters: the server hands `(context, args)` by the arity.
        call: async (context: HandlerContext, _args: unknown) => {
          seen.push(context.readBuffer);
          await context.connection.makeAdtRequest({
            url: '/sap/bc/adt/programs/programs/prog_a/source/main',
            method: 'GET',
            timeout: 0,
          });
          return { content: [{ type: 'text', text: 'read' }] };
        },
      },
    ],
    registerHandlers: () => {},
  } as unknown as IHandlerGroup;
}

describe('a recorded call reads whole', () => {
  it('a call recorded in a communication batch: no buffer; outside it: the instance buffer', async () => {
    const seen: Array<ReadBufferScope | undefined> = [];
    const s = await batchStand({
      tools: [],
      part: sap,
      groups: [probe('HandlerWrite', 'object_name', seen)],
    });
    s.useContext(headerContext(HEADERS));
    try {
      await s.call('HandlerWrite', {
        action: 'validate',
        object_name: 'PROG_A',
      });
      s.begin();
      await s.call('HandlerWrite', {
        action: 'validate',
        object_name: 'PROG_A',
      });
      await s.end();
      assert.equal(seen.length, 2);
      assert.notEqual(seen[0], undefined);
      assert.equal(seen[1], undefined);
    } finally {
      await s.close();
    }
  });

  it('a call recorded in a read envelope: no buffer; outside it: the instance buffer', async () => {
    const seen: Array<ReadBufferScope | undefined> = [];
    const s = await batchStand({
      tools: [],
      part: sap,
      envelopes: new InstanceEnvelopes({ keepRawParts: false }),
      groups: [probe('GetClass', 'class_name', seen)],
    });
    s.useContext(headerContext(HEADERS));
    try {
      await s.call('GetClass', { class_name: 'CLAS_A' });
      const created = await s.call('CreateReadEnvelope');
      const handle = JSON.parse(created.content?.[0]?.text ?? '{}')
        .envelope_handle as string;
      await s.call('GetClass', {
        class_name: 'CLAS_A',
        envelope_handle: handle,
      });
      await s.call('ExecuteReadEnvelope', { envelope_handle: handle });
      assert.equal(seen.length, 2);
      assert.notEqual(seen[0], undefined);
      assert.equal(seen[1], undefined);
    } finally {
      await s.close();
    }
  });

  it('a context naming no user or destination: the instance buffer still', async () => {
    const seen: Array<ReadBufferScope | undefined> = [];
    const s = await batchStand({
      tools: [],
      part: sap,
      groups: [probe('HandlerWrite', 'object_name', seen)],
    });
    try {
      await s.call('HandlerWrite', {
        action: 'validate',
        object_name: 'PROG_A',
      });
      assert.equal(seen.length, 1);
      assert.notEqual(seen[0], undefined);
    } finally {
      await s.close();
    }
  });

  it('one instance, one scope: whatever context each call carries, every call reads the same kept texts', async () => {
    const seen: Array<ReadBufferScope | undefined> = [];
    const s = await batchStand({
      tools: [],
      part: sap,
      groups: [probe('HandlerWrite', 'object_name', seen)],
    });
    try {
      // The scope is the instance's: whoever reaches the instance reads
      // its kept texts; who reaches it is the host's.
      for (const headers of [HEADERS, RENEWED, OTHER_USER]) {
        s.useContext(headerContext(headers));
        await s.call('HandlerWrite', {
          action: 'validate',
          object_name: 'PROG_A',
        });
      }
      const [a, renewed, other] = seen;
      a?.keep('outline|ZCL|-', OUTLINE_ENTRY);
      assert.equal(renewed?.outline('outline|ZCL|-'), OUTLINE_ENTRY.kept);
      assert.equal(other?.outline('outline|ZCL|-'), OUTLINE_ENTRY.kept);
    } finally {
      await s.close();
    }
  });
});
