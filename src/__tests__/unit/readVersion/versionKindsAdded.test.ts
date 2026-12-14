/**
 * The version tools' kinds added on 2026-12-14: the transformation, the access
 * control, the service definition and the enhancement (a source code plugin).
 * Each is read through its own adt-clients object with its identity; an
 * enhancement whose read fails is named by its subtype, a class enhancement
 * with the two includes that hold its code. SAP-free: a mocked AdtClient and
 * a mocked repository search.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { classEnhancementIncludes } from '../../../handlers/common/readonly/enhancementVersions';
import { handleGetObjectVersionSource } from '../../../handlers/common/readonly/handleGetObjectVersionSource';
import { handleGetObjectVersions } from '../../../handlers/common/readonly/handleGetObjectVersions';
import * as availability from '../../../handlers/enhancement/readonly/enhancementAvailability';
import * as clients from '../../../lib/clients';
import { okResponse, refusedResponse } from '../../helpers/fakeClient';
import { stateSystemKind } from '../../helpers/systemKind';

type Call = { arguments: unknown[] };

const getVersions = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const getVersionSource = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const versionable = () => ({ getVersions, getVersionSource });
const accessors = {
  getTransformation: mock.fn(versionable),
  getAccessControl: mock.fn(versionable),
  getServiceDefinition: mock.fn(versionable),
  getEnhancement: mock.fn(versionable),
};
const typeOf = mock.fn<(...args: unknown[]) => Promise<string | undefined>>(
  async () => undefined,
);

stateSystemKind('onprem');
mock.method(clients, 'createAdtClient', () => accessors);
mock.method(availability, 'enhancementTypeOf', typeOf);

const ctx = { connection: {}, logger: undefined } as Parameters<
  typeof handleGetObjectVersions
>[0];

function text(result: { content: unknown[] }): string {
  const first = result.content[0];
  return typeof first === 'object' && first !== null && 'text' in first
    ? String(first.text)
    : '';
}

const FEED = {
  document: '<feed/>',
  versions: [
    {
      versionId: '00000',
      author: 'DEV',
      updatedAt: '2026-01-01T00:00:00Z',
      contentUri: '/sap/bc/adt/x/versions/19700101000000/00000/content',
    },
  ],
};

describe('the version tools read the kinds added on 2026-12-14', () => {
  beforeEach(() => {
    getVersions.mock.resetCalls();
    getVersionSource.mock.resetCalls();
    typeOf.mock.resetCalls();
    typeOf.mock.mockImplementation(async () => undefined);
    for (const accessor of Object.values(accessors)) accessor.mock.resetCalls();
    getVersions.mock.mockImplementation(async () => okResponse(FEED));
  });

  const cases = [
    ['transformation', 'getTransformation', { transformationName: 'ZXSLT_A' }],
    ['access_control', 'getAccessControl', { accessControlName: 'ZXSLT_A' }],
    [
      'service_definition',
      'getServiceDefinition',
      { serviceDefinitionName: 'ZXSLT_A' },
    ],
    [
      'enhancement',
      'getEnhancement',
      { enhancementName: 'ZXSLT_A', enhancementType: 'enhoxhh' },
    ],
  ] as const;

  for (const [kind, accessor, identity] of cases) {
    it(`${kind}: ${accessor}().getVersions with its identity`, async () => {
      const result = await handleGetObjectVersions(ctx, {
        object_type: kind,
        object_name: 'zxslt_a',
        detail: 'full',
      });
      assert.equal(result.isError, false, text(result));
      assert.equal(accessors[accessor].mock.callCount(), 1);
      assert.ok(
        getVersions.mock.calls.some(({ arguments: a }: Call) =>
          isDeepStrictEqual(a[0], identity),
        ),
        JSON.stringify(getVersions.mock.calls.map((c: Call) => c.arguments[0])),
      );
      const data = JSON.parse(text(result));
      assert.equal(data.object_type, kind);
      assert.equal(data.object_name, 'ZXSLT_A');
      assert.deepStrictEqual(data.versions, FEED.versions);
      // A read that works asks no search.
      assert.equal(typeOf.mock.callCount(), 0);
    });

    it(`${kind}: the version source by its content_uri`, async () => {
      getVersionSource.mock.mockImplementation(async () =>
        okResponse('SOURCE'),
      );
      const result = await handleGetObjectVersionSource(ctx, {
        object_type: kind,
        content_uri: FEED.versions[0].contentUri,
      });
      assert.equal(result.isError, false, text(result));
      assert.equal(
        getVersionSource.mock.calls[0]?.arguments[0],
        FEED.versions[0].contentUri,
      );
      assert.equal(JSON.parse(text(result)).source, 'SOURCE');
    });
  }

  it('a class enhancement is named with the two includes that hold its code', async () => {
    getVersions.mock.mockImplementation(async () =>
      refusedResponse('Not found'),
    );
    typeOf.mock.mockImplementation(async () => 'ENHO/XH');
    const result = await handleGetObjectVersions(ctx, {
      object_type: 'enhancement',
      object_name: 'zenh_cls',
    });
    assert.equal(result.isError, true);
    const said = text(result);
    assert.ok(said.includes('ZENH_CLS is a class enhancement (ENHO/XH)'), said);
    assert.ok(said.includes('ZENH_CLS======================E '), said);
    assert.ok(said.includes('ZENH_CLS======================EIMP '), said);
    assert.ok(said.includes('SVRS_GET_VERSION_DIRECTORY_46'), said);
    assert.equal(typeOf.mock.callCount(), 1);
  });

  it('another enhancement subtype is named, with the function module that lists its versions', async () => {
    getVersions.mock.mockImplementation(async () =>
      refusedResponse('Not found'),
    );
    typeOf.mock.mockImplementation(async () => 'ENHO/XHB');
    const said = text(
      await handleGetObjectVersions(ctx, {
        object_type: 'enhancement',
        object_name: 'zenh_badi',
      }),
    );
    assert.ok(
      said.includes(
        'ZENH_BADI (ENHO/XHB) has no version history through ADT: only a source code plugin (ENHO/XHH) has one.',
      ),
      said,
    );
  });

  it('a failed read of an unknown name keeps its own failure', async () => {
    getVersions.mock.mockImplementation(async () =>
      refusedResponse('Object not found here'),
    );
    const said = text(
      await handleGetObjectVersions(ctx, {
        object_type: 'enhancement',
        object_name: 'znone',
      }),
    );
    assert.ok(said.includes('Object not found here'), said);
    assert.ok(!said.includes('ENHO/'), said);
  });

  it('a failed read of another kind asks no search', async () => {
    getVersions.mock.mockImplementation(async () =>
      refusedResponse('Not found'),
    );
    await handleGetObjectVersions(ctx, {
      object_type: 'transformation',
      object_name: 'zx',
    });
    assert.equal(typeOf.mock.callCount(), 0);
  });
});

describe('classEnhancementIncludes', () => {
  it('pads the name with = to 30 characters, then E and EIMP', () => {
    const { declarations, implementations } = classEnhancementIncludes(
      'zabc_enh_xyz_long_name_2',
    );
    assert.equal(declarations, 'ZABC_ENH_XYZ_LONG_NAME_2======E');
    assert.equal(implementations, 'ZABC_ENH_XYZ_LONG_NAME_2======EIMP');
    assert.equal(declarations.length, 31);
  });
});
