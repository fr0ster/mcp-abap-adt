/**
 * `HandlerRead` names an object by `object_name` alone, as the write, lock
 * and delete tools do — the per-type name arguments are gone (T16); and a
 * call that names no part reads the object itself — its source, or, for a
 * type with no source (PACKAGE, DOMAIN, DATA_ELEMENT, TABLE_TYPE), its
 * metadata. The outline, elements and version parts read through the same
 * call. Through the tool's entry: its schema, then its handler.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import { compactReadOnlyEntries } from '@mcp-abap-adt/compact-readonly-entries';
import { assembledFromHalves } from '../../lib/compact/group';
import type {
  HandlerContext,
  HandlerEntry,
} from '../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../lib/systemContext';
import { silentLogger } from '../helpers/lowToCompact';
import { setSystemContext } from '../helpers/processSystemContext';
import { recordingConnection } from '../helpers/recordingConnection';
import { toolAnswer } from '../helpers/toolAnswer';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

function tools(): Map<string, HandlerEntry> {
  return new Map(
    // The halves joined as the compact binaries serve them: one HandlerWrite.
    assembledFromHalves([compactReadOnlyEntries(), compactModifyEntries()]).map(
      (e) => [e.toolDefinition.name, e],
    ),
  );
}

async function call(
  tool: string,
  args: Record<string, unknown>,
  connection = recordingConnection(),
): Promise<{ isError?: boolean | undefined; text: string; sent: number }> {
  const entry = tools().get(tool);
  if (!entry) throw new Error(tool);
  const context = { connection, logger: silentLogger } as HandlerContext;
  // Arguments the tool's schema refuses never reach its handler: the
  // refusal is the call's answer.
  const answered = await entry
    .call(context, args)
    .then(toolAnswer, (error) => ({
      isError: true,
      content: [{ text: String(error) }],
    }));
  return {
    isError: answered.isError,
    text: answered.content[0]?.text ?? '',
    sent: connection.requests.length,
  };
}

/** The URL of each request a call sent, its query dropped. */
function paths(connection: ReturnType<typeof recordingConnection>): string[] {
  return connection.requests.map((request) => request.url.split('?')[0] ?? '');
}

describe('HandlerRead: object_name, and the part a call names none of', () => {
  beforeEach(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });
  afterEach(() => resetSystemContextCache());

  it('a type with no source, no part given, reads its metadata: one request, the object named by object_name', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [
        { object_type: 'PACKAGE', object_name: 'ZPK' },
        '/sap/bc/adt/packages/zpk',
      ],
      [
        { object_type: 'DOMAIN', object_name: 'ZDOM' },
        '/sap/bc/adt/ddic/domains/zdom',
      ],
      [
        { object_type: 'DATA_ELEMENT', object_name: 'ZDTEL' },
        '/sap/bc/adt/ddic/dataelements/zdtel',
      ],
      [
        { object_type: 'TABLE_TYPE', object_name: 'ZTT' },
        '/sap/bc/adt/ddic/tabletypes/ztt',
      ],
    ];
    for (const [args, path] of cases) {
      const connection = recordingConnection();
      const answered = await call('HandlerRead', args, connection);
      assert.ok(
        !answered.text.includes('is not available'),
        `${JSON.stringify(args)}: ${answered.text}`,
      );
      assert.deepEqual(paths(connection), [path], JSON.stringify(args));
    }
  });

  it('part metadata on a package takes object_name; part source is still refused, naming what it offers', async () => {
    const connection = recordingConnection();
    await call(
      'HandlerRead',
      { object_type: 'PACKAGE', object_name: 'ZPK', part: 'metadata' },
      connection,
    );
    assert.deepEqual(paths(connection), ['/sap/bc/adt/packages/zpk']);
    const refused = await call('HandlerRead', {
      object_type: 'PACKAGE',
      object_name: 'ZPK',
      part: 'source',
    });
    assert.equal(refused.isError, true);
    assert.ok(
      refused.text.includes(
        'part=source is not available for object_type=PACKAGE. It offers: metadata, contents.',
      ),
      refused.text,
    );
    assert.equal(refused.sent, 0);
  });

  it('a type with a source, no part given, reads its source; object_name names it', async () => {
    const connection = recordingConnection();
    await call(
      'HandlerRead',
      { object_type: 'CLASS', object_name: 'ZCL_X' },
      connection,
    );
    assert.deepEqual(paths(connection), [
      '/sap/bc/adt/oo/classes/zcl_x/source/main',
    ]);
  });

  it('a function group has a source, its main program: no part reads it, part metadata reads its document', async () => {
    const source = recordingConnection();
    await call(
      'HandlerRead',
      { object_type: 'FUNCTION_GROUP', object_name: 'ZFG' },
      source,
    );
    assert.deepEqual(paths(source), [
      '/sap/bc/adt/functions/groups/zfg/source/main',
    ]);
    const metadata = recordingConnection();
    await call(
      'HandlerRead',
      { object_type: 'FUNCTION_GROUP', object_name: 'ZFG', part: 'metadata' },
      metadata,
    );
    assert.deepEqual(paths(metadata), ['/sap/bc/adt/functions/groups/zfg']);
  });

  it('a per-type name argument is no field of HandlerRead: the call names its object by object_name', async () => {
    const refused = await call('HandlerRead', {
      object_type: 'PACKAGE',
      package_name: 'ZPK',
    });
    assert.equal(refused.isError, true, refused.text);
    assert.equal(refused.sent, 0);
  });

  it('the outline and version parts read through the one call', async () => {
    const versions = recordingConnection();
    await call(
      'HandlerRead',
      { object_type: 'CLASS', object_name: 'ZCL_X', part: 'versions' },
      versions,
    );
    assert.ok(versions.requests.length > 0, 'versions sent nothing');
    assert.ok(
      paths(versions).every((path) =>
        path.startsWith('/sap/bc/adt/oo/classes/zcl_x'),
      ),
      JSON.stringify(paths(versions)),
    );
    const outline = recordingConnection();
    await call(
      'HandlerRead',
      { object_type: 'CLASS', object_name: 'ZCL_X', part: 'outline' },
      outline,
    );
    assert.ok(outline.requests.length > 0, 'outline sent nothing');
  });

  it('the address parts keep object_name as the object they read by address', async () => {
    const connection = recordingConnection();
    const answered = await call(
      'HandlerRead',
      {
        part: 'object_structure',
        object_adt_type: 'CLAS/OC',
        object_name: 'ZCL_X',
      },
      connection,
    );
    assert.deepEqual(
      paths(connection),
      ['/sap/bc/adt/repository/objectstructure'],
      answered.text,
    );
  });
});
