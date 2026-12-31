/**
 * The version tools' kinds added on 2026-12-14: the transformation, the access
 * control, the service definition, the enhancement (a source code plugin),
 * and on premise the include, the function group and the service binding.
 * Each is read through its own adt-clients object with its identity; an
 * enhancement whose read fails is named by its subtype, and a class
 * enhancement is answered with the version lists of the two includes that
 * hold its code (on premise; elsewhere named with them). SAP-free: a mocked
 * AdtClient and a mocked repository search.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { classEnhancementIncludes } from '../../../handlers/common/readonly/enhancementVersions';
import { handleGetObjectVersionDiff } from '../../../handlers/common/readonly/handleGetObjectVersionDiff';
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
  getInclude: mock.fn(versionable),
  getFunctionGroup: mock.fn(versionable),
  getServiceBinding: mock.fn(versionable),
};
/** The variant of the client `adtClientOf` answers. */
let clientVariant: 'onprem' | 'cloud' = 'onprem';
const typeOf = mock.fn<(...args: unknown[]) => Promise<string | undefined>>(
  async () => undefined,
);

stateSystemKind('onprem');
mock.method(clients, 'adtClientOf', () => ({
  variant: clientVariant,
  client: accessors,
}));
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
    accessors.getInclude.mock.mockImplementation(versionable);
    getVersions.mock.mockImplementation(async () => okResponse(FEED));
    clientVariant = 'onprem';
  });

  const cases = [
    [
      'transformation',
      'getTransformation',
      { transformationName: 'ZXSLT_A' },
      'xslt/transformations/zxslt_a/source/main',
    ],
    [
      'access_control',
      'getAccessControl',
      { accessControlName: 'ZXSLT_A' },
      'acm/dcl/sources/zxslt_a',
    ],
    [
      'service_definition',
      'getServiceDefinition',
      { serviceDefinitionName: 'ZXSLT_A' },
      'ddic/srvd/sources/zxslt_a/source/main',
    ],
    [
      'enhancement',
      'getEnhancement',
      { enhancementName: 'ZXSLT_A', enhancementType: 'enhoxhh' },
      'enhancements/enhoxhh/zxslt_a/source/main',
    ],
    [
      'include',
      'getInclude',
      { includeName: 'ZXSLT_A' },
      'programs/includes/zxslt_a/source/main',
    ],
    [
      'function_group',
      'getFunctionGroup',
      { functionGroupName: 'ZXSLT_A' },
      'functions/groups/zxslt_a/source/main',
    ],
    [
      'service_binding',
      'getServiceBinding',
      { bindingName: 'ZXSLT_A' },
      'businessservices/bindings/zxslt_a',
    ],
  ] as const;

  for (const [kind, accessor, identity, base] of cases) {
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
      assert.deepStrictEqual(data.versions, [
        {
          versionId: '00000',
          author: 'DEV',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ]);
      // A read that works asks no search.
      assert.equal(typeOf.mock.callCount(), 0);
    });

    it(`${kind}: the version source by its number, read at the address its entry gives`, async () => {
      getVersionSource.mock.mockImplementation(async () =>
        okResponse('SOURCE'),
      );
      const contentUri = `/sap/bc/adt/${base}/versions/19700101000000/00000/content`;
      getVersions.mock.mockImplementation(async () =>
        okResponse({
          document: '<feed/>',
          versions: [{ versionId: '00000', contentUri }],
        }),
      );
      const result = await handleGetObjectVersionSource(ctx, {
        object_type: kind,
        object_name: 'zxslt_a',
        version_id: '0',
      });
      assert.equal(result.isError, false, text(result));
      assert.equal(getVersionSource.mock.calls[0]?.arguments[0], contentUri);
      assert.equal(JSON.parse(text(result)).source, 'SOURCE');
    });
  }

  describe('a class enhancement on premise: the version lists of its two includes', () => {
    const E = 'ZENH_CLS======================E';
    const EIMP = 'ZENH_CLS======================EIMP';
    const includeVersions = mock.fn<(...args: unknown[]) => Promise<unknown>>(
      async (identity: unknown) =>
        okResponse({
          document: `<feed of ${JSON.stringify(identity)}/>`,
          versions: [
            {
              versionId: '00001',
              author: 'DEV',
              contentUri: `/sap/bc/adt/programs/includes/${isDeepStrictEqual(identity, { includeName: E }) ? 'e' : 'eimp'}/source/main/versions/1/00001/content`,
            },
          ],
        }),
    );
    beforeEach(() => {
      includeVersions.mock.resetCalls();
      getVersions.mock.mockImplementation(async () =>
        refusedResponse('Not found'),
      );
      typeOf.mock.mockImplementation(async () => 'ENHO/XH');
      accessors.getInclude.mock.mockImplementation(() => ({
        getVersions: includeVersions,
        getVersionSource,
      }));
    });

    it('reads the includes …E then …EIMP, one search after the failed read', async () => {
      const result = await handleGetObjectVersions(ctx, {
        object_type: 'enhancement',
        object_name: 'zenh_cls',
        detail: 'full',
      });
      assert.equal(result.isError, false, text(result));
      assert.deepStrictEqual(
        includeVersions.mock.calls.map((c: Call) => c.arguments[0]),
        [{ includeName: E }, { includeName: EIMP }],
      );
      assert.equal(typeOf.mock.callCount(), 1);
      const data = JSON.parse(text(result));
      assert.ok(Array.isArray(data));
      assert.deepStrictEqual(
        data.map((part: { object_type: string; object_name: string }) => [
          part.object_type,
          part.object_name,
        ]),
        [
          ['include', E],
          ['include', EIMP],
        ],
      );
      assert.equal(
        data[0].part,
        'declarations and hooks of the class enhancement ZENH_CLS (ENHO/XH)',
      );
      assert.equal(
        data[1].part,
        'method bodies of the class enhancement ZENH_CLS (ENHO/XH)',
      );
      assert.equal(data[1].versions[0].versionId, '00001');
    });

    it('terse: each include its listing, labelled with its part', async () => {
      const said = text(
        await handleGetObjectVersions(ctx, {
          object_type: 'enhancement',
          object_name: 'zenh_cls',
        }),
      );
      const objects = said
        .split('\n')
        .filter((line) => line.startsWith('# object '));
      assert.deepStrictEqual(
        objects,
        [`# object include ${E}`, `# object include ${EIMP}`],
        said,
      );
      assert.ok(
        said.includes(
          '# part method bodies of the class enhancement ZENH_CLS (ENHO/XH)',
        ),
        said,
      );
    });

    it('raw: the two feeds as ADT sent them, a blank line between', async () => {
      const said = text(
        await handleGetObjectVersions(ctx, {
          object_type: 'enhancement',
          object_name: 'zenh_cls',
          detail: 'raw',
        }),
      );
      assert.equal(
        said,
        `<feed of ${JSON.stringify({ includeName: E })}/>\n\n<feed of ${JSON.stringify({ includeName: EIMP })}/>`,
      );
    });

    it('its content is asked of an include: a source and a diff by its own name say so', async () => {
      const named = {
        object_type: 'enhancement',
        object_name: 'zenh_cls',
      } as const;
      for (const result of [
        await handleGetObjectVersionSource(ctx, { ...named, version_id: '1' }),
        await handleGetObjectVersionDiff(ctx, {
          ...named,
          version_id_from: '1',
          version_id_to: '2',
        }),
      ]) {
        assert.equal(result.isError, true);
        const said = text(result);
        assert.ok(
          said.includes(
            `its versions are those of its program includes ${E} (declarations and hooks) and ${EIMP} (method bodies), each read as an include by its name`,
          ),
          said,
        );
      }
      assert.equal(getVersionSource.mock.callCount(), 0);
    });

    it('a failed include read is the answer', async () => {
      includeVersions.mock.mockImplementationOnce(async () =>
        refusedResponse('Include not there'),
      );
      const result = await handleGetObjectVersions(ctx, {
        object_type: 'enhancement',
        object_name: 'zenh_cls',
      });
      assert.equal(result.isError, true);
      assert.ok(text(result).includes('Include not there'), text(result));
    });
  });

  it('a class enhancement where includes have no versions is named with them', async () => {
    clientVariant = 'cloud';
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
    assert.equal(accessors.getInclude.mock.callCount(), 0);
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
