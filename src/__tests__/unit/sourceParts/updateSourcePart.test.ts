/**
 * `UpdateSourcePart` (spec §2, §6, §7): the served entry, its schema parsed,
 * over a recording connection — real adt-clients code, no SAP. The schema
 * refuses a part edit without its lines and an include edit with them;
 * `edits_empty`, a stated legacy system and a disallowed
 * `transport_request` are refused before any request; the cloud variant
 * offers no program kinds; one call through `HandlerExporter` answers spec
 * §2.2; the tool is in every full write set and in no `-ro` set.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { parseRequestEntry } from '../../../lib/access/accessLists';
import { listedAccessChecks } from '../../../lib/access/listedAccessChecks';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  type HandlerEntry,
  schemaOn,
  type ToolArgs,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { editField } from '../../../lib/sourceParts/schema';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import { fullToolSet, readOnlyToolNames } from '../../../lib/toolSet';
import { setSystemContext } from '../../helpers/processSystemContext';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { TestMcpServer } from '../../helpers/TestMcpServer';

const TOOL = 'UpdateSourcePart';
const CLASS_URL = '/sap/bc/adt/oo/classes/zcl_a';
const MAIN = `${CLASS_URL}/source/main`;
const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

const T = 'L1\nL2\nL3\nL4\nL5\n';
const M = 'L1\nL2\nX3\nL4\nL5\n';

/** A call that changes line 3 of the class's main include, read at active. */
const CALL = {
  object_type: 'CLAS/OC',
  object_name: 'zcl_a',
  include: MAIN,
  source_hash: sourceHash(T),
  edits: [{ relative_to: 'include', diff: '@@ -3,1 +3,1 @@\n-L3\n+X3\n' }],
};

before(() => {
  setSystemContext({ masterSystem: 'SID', responsible: 'SAPUSER01' });
});
after(() => resetSystemContextCache());

function entry(variant: 'onprem' | 'cloud' = 'onprem'): HandlerEntry {
  const found = servedEntries(variant).get(TOOL);
  assert.ok(found !== undefined, `${TOOL} is served on ${variant}`);
  return found;
}

function connectionOn(
  variant: 'onprem' | 'cloud',
  answers: Parameters<typeof recordingConnection>[0] = [],
): RecordingConnection {
  const connection = recordingConnection(answers);
  declareSystemKind(connection, variant);
  return connection;
}

function payloadOf(answer: {
  content?: ReadonlyArray<{ text?: string }>;
}): Record<string, unknown> {
  const text = answer.content?.[0]?.text ?? '{}';
  return text.startsWith('{') ? JSON.parse(text) : { message: text };
}

async function call(
  connection: RecordingConnection,
  args: ToolArgs,
  systemType?: string,
) {
  const answer = await entry().call(
    { connection, ...(systemType === undefined ? {} : { systemType }) },
    args,
  );
  return { isError: answer.isError, payload: payloadOf(answer) };
}

describe('UpdateSourcePart: the schema', () => {
  it('the shared edit descriptions distinguish part and include hunk numbering', () => {
    const [part, include] = editField().options;
    assert.equal(
      part.shape.diff.description,
      'Hunk line 1 is first_line (e.g. @@ -1,3 +1,3 @@), not include numbering.',
    );
    assert.equal(
      include.shape.diff.description,
      "Hunk line 1 is the include's first line.",
    );
  });

  for (const [name, edit] of [
    ['a part edit without its lines', { relative_to: 'part', diff: '' }],
    [
      'a part edit with first_line only',
      { relative_to: 'part', first_line: 1, diff: '' },
    ],
    [
      'an include edit with its lines',
      { relative_to: 'include', first_line: 1, last_line: 2, diff: '' },
    ],
    ['an edit with another member', { relative_to: 'include', diff: '', x: 1 }],
    [
      'a part edit with line 0',
      { relative_to: 'part', first_line: 0, last_line: 1, diff: '' },
    ],
  ] as const) {
    it(`${name}: refused by the schema, nothing sent`, async () => {
      const connection = connectionOn('onprem');
      await assert.rejects(
        entry().call({ connection }, { ...CALL, edits: [edit] }),
        /Invalid arguments for tool UpdateSourcePart/,
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  it('version takes active or inactive only', async () => {
    const connection = connectionOn('onprem');
    await assert.rejects(
      entry().call({ connection }, { ...CALL, version: 'workingArea' }),
      /Invalid arguments for tool UpdateSourcePart/,
    );
    assert.deepStrictEqual(connection.requests, []);
  });

  it('on premise: every kind read in parts is offered', () => {
    const shape = schemaOn(entry('onprem').toolDefinition, 'onprem').shape;
    assert.ok('object_type' in shape);
    assert.deepStrictEqual(Reflect.get(shape.object_type, 'options'), [
      'CLAS/OC',
      'INTF/OI',
      'PROG/P',
      'PROG/I',
      'FUGR/F',
      'FUGR/FF',
    ]);
  });

  it('on the cloud: PROG/P and PROG/I are not offered, and a call naming one is refused, nothing sent', async () => {
    const definition = entry('cloud').toolDefinition;
    const shape = schemaOn(definition, 'cloud').shape;
    assert.ok('object_type' in shape);
    assert.deepStrictEqual(Reflect.get(shape.object_type, 'options'), [
      'CLAS/OC',
      'INTF/OI',
      'FUGR/F',
      'FUGR/FF',
    ]);
    for (const type of ['PROG/P', 'PROG/I']) {
      const connection = connectionOn('cloud');
      await assert.rejects(
        entry('cloud').call(
          { connection },
          {
            ...CALL,
            object_type: type,
            object_name: 'ZPROG',
            include: '/sap/bc/adt/programs/programs/zprog/source/main',
          },
        ),
        /Invalid arguments for tool UpdateSourcePart/,
      );
      assert.deepStrictEqual(connection.requests, []);
    }
  });
});

describe('UpdateSourcePart: refused before any request', () => {
  it('edits_empty, nothing sent', async () => {
    const connection = connectionOn('onprem');
    const answer = await call(connection, { ...CALL, edits: [] });
    assert.equal(answer.isError, true);
    assert.equal(answer.payload.code, 'edits_empty');
    assert.deepStrictEqual(connection.requests, []);
  });

  it("a malformed diff: diff_malformed with its edit's index, nothing sent", async () => {
    const connection = connectionOn('onprem');
    const answer = await call(connection, {
      ...CALL,
      edits: [...CALL.edits, { relative_to: 'include', diff: 'no hunk' }],
    });
    assert.equal(answer.payload.code, 'diff_malformed');
    assert.equal(answer.payload.edit, 1);
    assert.deepStrictEqual(connection.requests, []);
  });

  it('a stated legacy system: not_served_on_legacy, nothing sent', async () => {
    const connection = connectionOn('onprem');
    const answer = await call(connection, CALL, 'legacy');
    assert.equal(answer.payload.code, 'not_served_on_legacy');
    assert.deepStrictEqual(connection.requests, []);
  });

  it('a function module without its group: the repository search first, nothing else when it names none', async () => {
    const connection = connectionOn('onprem');
    const answer = await call(connection, {
      ...CALL,
      object_type: 'FUGR/FF',
      object_name: 'Z_FM',
      include: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main',
    });
    assert.equal(answer.isError, true);
    assert.equal(connection.requests.length, 1);
    assert.ok(
      connection.requests[0]?.url.startsWith(
        '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=Z_FM&objectType=FUNC',
      ),
      connection.requests[0]?.url,
    );
  });

  it('a transport_request outside the allowed requests: request_not_allowed, nothing sent', async () => {
    const connection = connectionOn('onprem');
    const server = new TestMcpServer({
      connection,
      systemType: 'onprem',
      logger: noopLogger,
      exposition: ['readonly', 'high'],
      accessChecks: listedAccessChecks({
        allowedRequests: [parseRequestEntry('B4HK*', 'test')],
      }),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'access', version: '1' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    const answer = await client.callTool({
      name: TOOL,
      arguments: { ...CALL, transport_request: 'A4HK900123' },
    });
    await client.close();
    const content = Array.isArray(answer.content) ? answer.content : [];
    const payload = payloadOf({ content });
    assert.equal(payload.error, 'request_not_allowed');
    assert.deepStrictEqual(connection.requests, []);
  });
});

describe('UpdateSourcePart: a call', () => {
  it('through HandlerExporter: lock, the base reads, the PUT, the read back, the unlock; the answer of spec §2.2', async () => {
    const exported = new HandlerExporter({ systemType: 'onprem' })
      .getHandlerEntries()
      .find((each) => each.toolDefinition.name === TOOL);
    assert.ok(exported !== undefined);
    // The lock (default), active T, inactive T, the PUT, the read back M, the unlock.
    const connection = connectionOn('onprem', [
      undefined,
      { data: T },
      { data: T },
      undefined,
      { data: M },
    ]);
    const answer = await exported.call(
      { connection },
      { ...CALL, transport_request: 'A4HK900123' },
    );
    assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
    assert.deepStrictEqual(
      connection.requests.map((r) => `${r.method} ${r.url}`),
      [
        `POST ${CLASS_URL}?_action=LOCK&accessMode=MODIFY`,
        `GET ${MAIN}?version=active`,
        `GET ${MAIN}?version=inactive`,
        `PUT ${MAIN}?lockHandle=${HANDLE}&corrNr=A4HK900123`,
        `GET ${MAIN}?version=inactive`,
        `POST ${CLASS_URL}?_action=UNLOCK&lockHandle=${HANDLE}`,
      ],
    );
    assert.equal(connection.requests[3]?.data, M);
    assert.deepStrictEqual(payloadOf(answer), {
      result: 'SUCCESS',
      include: MAIN,
      edits: [{ first_line: 3, last_line: 3 }],
      source_hash: sourceHash(M),
    });
  });

  it('a part edit: its lines counted from first_line, version inactive read once', async () => {
    const connection = connectionOn('onprem', [
      undefined,
      { data: T },
      undefined,
      { data: M },
    ]);
    const answer = await call(connection, {
      ...CALL,
      version: 'inactive',
      edits: [
        {
          relative_to: 'part',
          first_line: 3,
          last_line: 4,
          diff: '@@ -1,1 +1,1 @@\n-L3\n+X3\n',
        },
      ],
    });
    assert.equal(answer.isError, false, JSON.stringify(answer.payload));
    assert.deepStrictEqual(
      connection.requests.filter((r) => r.method === 'GET').map((r) => r.url),
      [`${MAIN}?version=inactive`, `${MAIN}?version=inactive`],
    );
    // The part's line 1 is the include's line 3.
    assert.equal(connection.requests.find((r) => r.method === 'PUT')?.data, M);
    // The part's result: its two lines, the first changed.
    assert.deepStrictEqual(answer.payload.edits, [
      { first_line: 3, last_line: 4 },
    ]);
  });
});

describe('UpdateSourcePart: the sets', () => {
  it('in every full write set, on every transport', () => {
    for (const transport of ['stdio', 'http', 'sse'] as const) {
      const names = fullToolSet
        .groups(noConnectionContext(), transport, { dataTools: true })
        .flatMap((group) => group.getHandlers())
        .map((each) => each.toolDefinition.name);
      assert.ok(names.includes(TOOL), transport);
    }
  });

  it('in no -ro set', () => {
    assert.equal(readOnlyToolNames().has(TOOL), false);
  });

  it('served on premise and on the cloud', () => {
    assert.ok(servedEntries('onprem').has(TOOL));
    assert.ok(servedEntries('cloud').has(TOOL));
  });
});
