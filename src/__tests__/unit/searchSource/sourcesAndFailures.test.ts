/**
 * `SearchSource` (D23a): every source-bearing object SAP lists is read through
 * its reader at the asked version; what cannot be read is skipped and the
 * reads go on (DO17); one read per source per call; no deadline of the
 * server's; and D23b's masks, line-match strategy, hits
 * and counters, branch rule and single run (kept in this one file so the
 * suite loads the handler once). Each case runs on both paths — ADT batch
 * envelopes (`served`) and the sequential reads (`absent`) — with the real
 * handler and real clients over the stand's fake connection.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it, mock } from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import { authError } from '@mcp-abap-adt/auth-errors';
import { AuthRefusedError } from '@mcp-abap-adt/connection';
import type { IAdtError } from '@mcp-abap-adt/interfaces-adt';
import { TOOL_DEFINITION as BDEFT } from '../../../handlers/behavior_definition/high/handleGetBehaviorDefinition';
import { TOOL_DEFINITION as CLAST } from '../../../handlers/class/high/handleGetClass';
import { TOOL_DEFINITION as LDEF } from '../../../handlers/class/high/handleGetLocalDefinitions';
import { TOOL_DEFINITION as LMAC } from '../../../handlers/class/high/handleGetLocalMacros';
import { TOOL_DEFINITION as LTST } from '../../../handlers/class/high/handleGetLocalTestClass';
import { TOOL_DEFINITION as LTYP } from '../../../handlers/class/high/handleGetLocalTypes';
import { TOOL_DEFINITION as DDLT } from '../../../handlers/ddl/high/handleGetDdl';
import { TOOL_DEFINITION as FINC } from '../../../handlers/function_include/readonly/handleGetFunctionInclude';
import { TOOL_DEFINITION as FM } from '../../../handlers/function_module/high/handleGetFunctionModule';
import { TOOL_DEFINITION as INC } from '../../../handlers/include/readonly/handleGetInclude';
import { TOOL_DEFINITION as INTFT } from '../../../handlers/interface/high/handleGetInterface';
import { TOOL_DEFINITION as DDLXT } from '../../../handlers/metadata_extension/high/handleGetMetadataExtension';
import { TOOL_DEFINITION as PROGT } from '../../../handlers/program/high/handleGetProgram';
import { TOOL_DEFINITION as SRVDT } from '../../../handlers/service_definition/high/handleGetServiceDefinition';
import {
  handleSearchSource,
  TOOL_DEFINITION,
} from '../../../handlers/system/readonly/handleSearchSource';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type {
  LineMatchStrategy,
  ScanInput,
} from '../../../lib/search-source/lineMatch';
import { substringLineMatch } from '../../../lib/search-source/lineScanner';
import {
  type OrchestratorInput,
  runSearchSource,
  runSearchSourceWithContext,
} from '../../../lib/search-source/orchestrator';
import type { PackageContentItem } from '../../../lib/search-source/packageEnumerator';
import {
  createPackagePatternResolver,
  resolvePackagePatterns,
} from '../../../lib/search-source/packageResolver';
import {
  type SapAnswerDecision,
  type SapAnswerPlace,
  type SapAnswerStrategy,
  skipSapAnswers,
  undecided,
} from '../../../lib/search-source/readFailure';
import { readingOnce } from '../../../lib/search-source/sourceReader';
import { carryingFailure } from '../../../lib/strategies/step';
import { return_error } from '../../../lib/utils';
import { assertMatchObject, rejectionOf } from '../../helpers/assertions';
import { statusError } from '../../helpers/batchEnvelope';
import { recordingConnection } from '../../helpers/recordingConnection';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  contextOn,
  type Fake,
  hitLabel,
  isError,
  keyOf,
  type Model,
  type NodeDoc,
  nodeKey,
  payloadOf,
  type Repository,
  type SearchArgs,
  searchesOf,
  searchOn,
  sentInOrder,
  sentUrls,
  standOn,
  textOf,
} from '../../helpers/searchSourceStand';
import {
  exactPackages,
  fakeKeyOf,
  listing,
  sourcesFrom,
} from '../../helpers/sourceReaderFake';

/** SearchSource at `detail: 'full'`, the JSON answer these cases read (terse answers, step 3). */
const searchSourceFull = (
  context: Parameters<typeof handleSearchSource>[0],
  args: Parameters<typeof handleSearchSource>[1],
) => handleSearchSource(context, { detail: 'full', ...args });

/** The read tools a hit's fields must fill, by name: their argument schemas. */
const READ_TOOLS: Record<
  string,
  { safeParse(value: unknown): { success: boolean } }
> = {
  GetFunctionModule: FM.inputSchema,
  GetFunctionInclude: FINC.inputSchema,
  GetInclude: INC.inputSchema,
  GetProgram: PROGT.inputSchema,
  GetClass: CLAST.inputSchema,
  GetLocalDefinitions: LDEF.inputSchema,
  GetLocalTypes: LTYP.inputSchema,
  GetLocalMacros: LMAC.inputSchema,
  GetLocalTestClass: LTST.inputSchema,
  GetInterface: INTFT.inputSchema,
  GetDdl: DDLT.inputSchema,
  GetBehaviorDefinition: BDEFT.inputSchema,
  GetMetadataExtension: DDLXT.inputSchema,
  GetServiceDefinition: SRVDT.inputSchema,
};

// The process declares its system type, as every launcher requires.
process.env.SAP_SYSTEM_TYPE = 'onprem';

/** SAP's 404 to a source read: the corpus `refusal-object-not-found` body. */
const NOT_FOUND_BODY = fs.readFileSync(
  path.join(
    repositoryRoot(__dirname),
    'tests',
    'fixtures',
    'adt',
    'refusal-object-not-found--01-read-source.body.xml',
  ),
  'utf8',
);

const PATHS = [['served'], ['absent']] as const;

const G = '/sap/bc/adt/functions/groups/zfg';

/** `ZALL` holds one object of every source-bearing type. */
const ALL_NODES: Record<string, NodeDoc> = {
  [nodeKey('ZALL')]: {
    types: [
      { type: 'PROG/P', nodeId: '000001' },
      { type: 'PROG/I', nodeId: '000002' },
      { type: 'CLAS/OC', nodeId: '000003' },
      { type: 'INTF/OI', nodeId: '000004' },
      { type: 'FUGR/F', nodeId: '000005' },
      { type: 'DDLS/DF', nodeId: '000006' },
      { type: 'BDEF/BDO', nodeId: '000007' },
      { type: 'DDLX/EX', nodeId: '000008' },
      { type: 'SRVD/SRV', nodeId: '000009' },
    ],
  },
  [nodeKey('ZALL', '1')]: { objects: [{ type: 'PROG/P', name: 'ZPROG' }] },
  [nodeKey('ZALL', '2')]: { objects: [{ type: 'PROG/I', name: 'ZINCL' }] },
  [nodeKey('ZALL', '3')]: { objects: [{ type: 'CLAS/OC', name: 'ZCL' }] },
  [nodeKey('ZALL', '4')]: { objects: [{ type: 'INTF/OI', name: 'ZIF' }] },
  [nodeKey('ZALL', '5')]: { objects: [{ type: 'FUGR/F', name: 'ZFG' }] },
  [nodeKey('ZALL', '6')]: { objects: [{ type: 'DDLS/DF', name: 'ZDDL' }] },
  [nodeKey('ZALL', '7')]: { objects: [{ type: 'BDEF/BDO', name: 'ZBDEF' }] },
  [nodeKey('ZALL', '8')]: { objects: [{ type: 'DDLX/EX', name: 'ZDDLX' }] },
  [nodeKey('ZALL', '9')]: { objects: [{ type: 'SRVD/SRV', name: 'ZSRVD' }] },
};

const ALL: Repository = {
  nodes: ALL_NODES,
  sources: {
    'PROGRAM ZPROG': 'marker program',
    'INCLUDE ZINCL': 'marker program include',
    'CLASS ZCL': 'marker class main',
    'CLASSINCLUDE ZCL/DEFINITIONS': 'marker local definitions',
    'CLASSINCLUDE ZCL/IMPLEMENTATIONS': 'marker local types',
    'CLASSINCLUDE ZCL/MACROS': 'marker macros',
    'CLASSINCLUDE ZCL/TESTCLASSES': 'marker test classes',
    'INTERFACE ZIF': 'marker interface',
    'FM Z_FM': 'marker function module',
    'FM VIEWPROC_ZFG': 'marker view module',
    'FINCLUDE ZFG/LZFGTOP': 'marker function include',
    'FINCLUDE ZFG/LZFGNOURI': 'marker include by name',
    'DDL ZDDL': 'marker cds',
    'BDEF ZBDEF': 'marker bdef',
    'DDLX ZDDLX': 'marker ddlx',
    'SRVD ZSRVD': 'marker srvd',
  },
  fugrChildren: {
    ZFG: [
      ['FUGR/FF', 'Z_FM', `${G}/fmodules/z_fm`],
      ['FUGR/FF', 'VIEWPROC_ZFG', `${G}/fmodules/viewproc_zfg`],
      ['FUGR/I', 'LZFGTOP', `${G}/includes/lzfgtop`],
      ['FUGR/I', 'LZFGNOURI'],
    ],
  },
  masks: {},
};

const searchAll = (fake: Fake, absent: boolean, args = {}) =>
  searchOn(
    fake,
    { query: 'marker', packages: ['ZALL'], version: 'inactive', ...args },
    absent,
  );

/** The source reads among the requests: everything but the walk. */
const sourceReads = (fake: Fake) =>
  sentUrls(fake)
    .filter((url) => !url.includes('/repository/nodestructure'))
    .sort();

// Codex round 10: medium is the scan whole, as it is — the same answer as
// full, nothing of it projected away.
describe('SearchSource medium: the scan whole', () => {
  it('answers what full answers, every hit in it', async () => {
    const medium = await searchAll(standOn(ALL), false, { detail: 'medium' });
    const full = await searchAll(standOn(ALL), false, { detail: 'full' });
    assert.equal(isError(medium), false);
    assert.ok(payloadOf(full).results.length > 0);
    assert.deepStrictEqual(payloadOf(medium), payloadOf(full));
  });
});

describe('SearchSource: every source-bearing type, at the asked version', () => {
  for (const [batch] of PATHS) {
    it(
      format(
        'every listed type is read through its reader, each source GET at the asked version (%s)',
        batch,
      ),
      async () => {
        const fake = standOn(ALL);
        const result = await searchAll(fake, batch === 'absent');
        assert.equal(isError(result), false);
        assert.deepStrictEqual(sourceReads(fake), [
          '/sap/bc/adt/bo/behaviordefinitions/zbdef/source/main?version=inactive',
          '/sap/bc/adt/ddic/ddl/sources/zddl/source/main?version=inactive',
          '/sap/bc/adt/ddic/ddlx/sources/zddlx/source/main?version=inactive',
          '/sap/bc/adt/ddic/srvd/sources/zsrvd/source/main?version=inactive',
          '/sap/bc/adt/functions/groups/zfg/fmodules/viewproc_zfg/source/main?version=inactive',
          '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive',
          '/sap/bc/adt/functions/groups/zfg/includes/lzfgnouri/source/main?version=inactive',
          '/sap/bc/adt/functions/groups/zfg/includes/lzfgtop/source/main?version=inactive',
          '/sap/bc/adt/oo/classes/zcl/includes/definitions?version=inactive',
          '/sap/bc/adt/oo/classes/zcl/includes/implementations?version=inactive',
          '/sap/bc/adt/oo/classes/zcl/includes/macros?version=inactive',
          '/sap/bc/adt/oo/classes/zcl/includes/testclasses?version=inactive',
          '/sap/bc/adt/oo/classes/zcl/source/main?version=inactive',
          '/sap/bc/adt/oo/interfaces/zif/source/main?version=inactive',
          '/sap/bc/adt/programs/includes/zincl/source/main?version=inactive',
          '/sap/bc/adt/programs/programs/zprog/source/main?version=inactive',
          '/sap/bc/adt/repository/objectstructure?objecttype=FUGR%2FF&objectname=ZFG',
        ]);
        const hits = payloadOf(result).results.map(
          (h: {
            object_type: string;
            object_name: string;
            include?: string;
            function_group_name?: string;
          }) => `${h.object_type} ${hitLabel(h)}`,
        );
        assert.deepStrictEqual(hits, [
          'FUGR/I LZFGNOURI@ZFG',
          'FUGR/I LZFGTOP@ZFG',
          'FUGR/FF VIEWPROC_ZFG@ZFG',
          'BDEF ZBDEF/ZBDEF',
          'CLAS ZCL/ZCL',
          'CLAS ZCL/definitions',
          'CLAS ZCL/implementations',
          'CLAS ZCL/macros',
          'CLAS ZCL/testclasses',
          'DDLS ZDDL/ZDDL',
          'DDLX ZDDLX/ZDDLX',
          'INTF ZIF/ZIF',
          'PROG/I ZINCL/ZINCL',
          'PROG ZPROG/ZPROG',
          'SRVD ZSRVD/ZSRVD',
          'FUGR/FF Z_FM@ZFG',
        ]);
        assert.equal(payloadOf(result).failures, undefined);
      },
    );
  }

  it('object_types accepts the new types; the default scans all of them', () => {
    const parsed = TOOL_DEFINITION.inputSchema.safeParse({
      query: 'x',
      packages: ['ZALL'],
      object_types: [
        'PROG',
        'FUGR',
        'CLAS',
        'INTF',
        'DDLS',
        'BDEF',
        'DDLX',
        'SRVD',
      ],
    });
    assert.equal(parsed.success, true);
  });

  for (const [batch] of PATHS) {
    it(
      format('object_types narrows the scan to the types named (%s)', batch),
      async () => {
        const fake = standOn(ALL);
        const result = await searchAll(fake, batch === 'absent', {
          object_types: ['INTF', 'DDLS'],
        });
        assert.deepStrictEqual(sourceReads(fake), [
          '/sap/bc/adt/ddic/ddl/sources/zddl/source/main?version=inactive',
          '/sap/bc/adt/oo/interfaces/zif/source/main?version=inactive',
        ]);
        assert.equal(payloadOf(result).scanned.objects, 2);
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format('a function module named VIEW… is scanned (%s)', batch),
      async () => {
        const fake = standOn(ALL);
        const result = await searchAll(fake, batch === 'absent', {
          object_types: ['FUGR'],
          query: 'view module',
        });
        assert.deepStrictEqual(payloadOf(result).results.map(hitLabel), [
          'VIEWPROC_ZFG@ZFG',
        ]);
      },
    );
  }
});

// ---------------------------------------------------------------------------
// No object lost silently; the failure contract
// ---------------------------------------------------------------------------

const ONE: Repository = {
  nodes: {
    [nodeKey('ZONE')]: {
      types: [
        { type: 'PROG/P', nodeId: '000001' },
        { type: 'FUGR/F', nodeId: '000002' },
      ],
    },
    [nodeKey('ZONE', '1')]: {
      objects: [
        { type: 'PROG/P', name: 'ZGONE' },
        { type: 'PROG/P', name: 'ZHERE' },
      ],
    },
    [nodeKey('ZONE', '2')]: { objects: [{ type: 'FUGR/F', name: 'ZFG' }] },
    [nodeKey('ZTWO')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
    [nodeKey('ZTWO', '1')]: { objects: [{ type: 'PROG/P', name: 'ZTWOP' }] },
  },
  sources: {
    'PROGRAM ZHERE': 'marker here',
    'PROGRAM ZTWOP': 'marker two',
    'FM Z_FM_B': 'marker in b',
  },
  fugrChildren: {
    ZFG: [
      ['FUGR/FF', 'Z_FM_A'],
      ['FUGR/FF', 'Z_FM_B'],
    ],
  },
  masks: { 'ZO*': ['ZONE'] },
};

const searchOne = (
  model: Model,
  absent: boolean,
  args: Record<string, unknown> = {},
) => {
  const fake = standOn(ONE, model);
  return {
    fake,
    result: searchOn(
      fake,
      { query: 'marker', packages: ['ZONE'], ...args },
      absent,
    ),
  };
};

describe('SearchSource: what cannot be read is skipped, the reads go on (DO17)', () => {
  for (const [batch] of PATHS) {
    it(
      format(
        'a listed source that answers 404 is skipped: no entry, no count (%s)',
        batch,
      ),
      async () => {
        const { result } = searchOne(
          {
            refuseWith: {
              'PROGRAM ZGONE': { status: 404, body: NOT_FOUND_BODY },
            },
          },
          batch === 'absent',
          { object_types: ['PROG'] },
        );
        const payload = payloadOf(await result);
        assert.deepStrictEqual(
          payload.results.map((h: { object_name: string }) => h.object_name),
          ['ZHERE'],
        );
        assert.equal(payload.failures, undefined);
        assert.deepStrictEqual(payload.scanned, {
          objects: 1,
          sources: 1,
          objects_with_hits: 1,
        });
      },
    );
  }

  // Codex round 6, P1-2: raw is every response, failures too — the source
  // read SAP refused is its 404 in the array, never a gap.
  it('raw: a source read SAP refused is its response in the array', async () => {
    const { result } = searchOne(
      {
        refuseWith: {
          'PROGRAM ZGONE': { status: 404, body: NOT_FOUND_BODY },
        },
      },
      true,
      { object_types: ['PROG'], detail: 'raw' },
    );
    const answered = await result;
    const responses: Array<{ status: number; body: string }> = JSON.parse(
      textOf(answered),
    );
    assert.ok(
      responses.some((r) => r.status === 404 && r.body === NOT_FOUND_BODY),
      textOf(answered),
    );
  });

  for (const [batch] of PATHS) {
    it(
      format(
        'when the first child of a function group fails and a later one succeeds, the later one is searched (%s)',
        batch,
      ),
      async () => {
        const { fake, result } = searchOne(
          { refuse: { 'FM Z_FM_A': 500 } },
          batch === 'absent',
          { object_types: ['FUGR'] },
        );
        const payload = payloadOf(await result);
        assert.deepStrictEqual(sourceReads(fake), [
          '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm_a/source/main?version=active',
          '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm_b/source/main?version=active',
          '/sap/bc/adt/repository/objectstructure?objecttype=FUGR%2FF&objectname=ZFG',
        ]);
        assert.deepStrictEqual(
          payload.results.map(
            (h: {
              object_name: string;
              include?: string;
              function_group_name?: string;
            }) => hitLabel(h),
          ),
          ['Z_FM_B@ZFG'],
        );
        assert.equal(payload.failures, undefined);
      },
    );
  }

  it('a failure with no response is thrown: the call fails (DO22)', async () => {
    const { result } = searchOne(
      { throwOn: { 'PROGRAM ZGONE': 'socket hang up' } },
      true,
      { object_types: ['PROG'] },
    );
    const answered = await result;
    assert.equal(isError(answered), true);
    assert.ok(textOf(answered).includes('socket hang up'));
  });
});

describe('SearchSource: package-level outcomes are skipped (DO17)', () => {
  for (const [batch] of PATHS) {
    it(
      format(
        'a mask whose quick search SAP refuses is skipped: no entry; the other packages are scanned (%s)',
        batch,
      ),
      async () => {
        const { result } = searchOne(
          {
            refuseWith: { 'SEARCH ZO*': { status: 404, body: NOT_FOUND_BODY } },
          },
          batch === 'absent',
          { packages: ['ZO*', 'ZTWO'], object_types: ['PROG'] },
        );
        const payload = payloadOf(await result);
        assert.deepStrictEqual(
          payload.results.map((h: { object_name: string }) => h.object_name),
          ['ZTWOP'],
        );
        assert.equal(payload.failures, undefined);
        assert.ok(!Object.keys(payload.scanned).includes('packages'));
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'a package walk SAP refuses is skipped: no entry, not counted; the others are scanned (%s)',
        batch,
      ),
      async () => {
        const { result } = searchOne(
          { refuse: { [nodeKey('ZONE')]: 500 } },
          batch === 'absent',
          { packages: ['ZONE', 'ZTWO'], object_types: ['PROG'] },
        );
        const payload = payloadOf(await result);
        assert.deepStrictEqual(
          payload.results.map((h: { object_name: string }) => h.object_name),
          ['ZTWOP'],
        );
        assert.equal(payload.failures, undefined);
        assert.ok(!Object.keys(payload.scanned).includes('packages'));
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'a credential refusal of a source still ends the call (%s)',
        batch,
      ),
      async () => {
        const { result } = searchOne(
          { refuse: { 'PROGRAM ZGONE': 401 } },
          batch === 'absent',
          { object_types: ['PROG'] },
        );
        assert.equal(isError(await result), true);
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'a credential refusal of a package mask still ends the call (%s)',
        batch,
      ),
      async () => {
        const { result } = searchOne(
          { refuse: { 'SEARCH ZO*': 401 } },
          batch === 'absent',
          { packages: ['ZO*', 'ZTWO'] },
        );
        assert.equal(isError(await result), true);
      },
    );
  }
});

describe('SearchSource: a missing level is skipped; below the root only its branch (DO17, DO19)', () => {
  /** SAP's 404 with its T100 key, as the stand answers a request. */
  const keyed404 = { status: 404, body: NOT_FOUND_BODY };

  for (const [batch] of PATHS) {
    it(
      format(
        "a package's root SAP answers 404 is skipped: no entry, not counted (%s)",
        batch,
      ),
      async () => {
        const { result } = searchOne(
          { refuseWith: { [nodeKey('ZONE')]: keyed404 } },
          batch === 'absent',
          { packages: ['ZONE', 'ZTWO'], object_types: ['PROG'] },
        );
        const payload = payloadOf(await result);
        assert.deepStrictEqual(
          payload.results.map((h: { object_name: string }) => h.object_name),
          ['ZTWOP'],
        );
        assert.equal(payload.failures, undefined);
        assert.ok(!Object.keys(payload.scanned).includes('packages'));
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'a type node the root listed that SAP answers 404 excludes only that node (%s)',
        batch,
      ),
      async () => {
        const { result } = searchOne(
          { refuseWith: { [nodeKey('ZONE', '1')]: keyed404 } },
          batch === 'absent',
          { packages: ['ZONE', 'ZTWO'] },
        );
        const payload = payloadOf(await result);
        // ZONE's programs are excluded; its function group is searched.
        assert.deepStrictEqual(
          payload.results.map(
            (h: {
              object_name: string;
              include?: string;
              function_group_name?: string;
            }) => hitLabel(h),
          ),
          ['Z_FM_B@ZFG', 'ZTWOP/ZTWOP'],
        );
        assert.equal(payload.failures, undefined);
        assert.ok(!Object.keys(payload.scanned).includes('packages'));
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'a subpackage SAP answers 404 excludes only that subpackage (%s)',
        batch,
      ),
      async () => {
        const fake = standOn(
          {
            ...ONE,
            nodes: {
              ...ONE.nodes,
              [nodeKey('ZPAR')]: {
                types: [{ type: 'DEVC/K', nodeId: '000001' }],
              },
              [nodeKey('ZPAR', '1')]: {
                objects: [{ type: 'DEVC/K', name: 'ZKID' }],
              },
            },
          },
          { refuseWith: { [nodeKey('ZKID')]: keyed404 } },
        );
        const payload = payloadOf(
          await searchOn(
            fake,
            {
              query: 'marker',
              packages: ['ZPAR', 'ZTWO'],
              object_types: ['PROG'],
            },
            batch === 'absent',
          ),
        );
        assert.deepStrictEqual(
          payload.results.map((h: { object_name: string }) => h.object_name),
          ['ZTWOP'],
        );
        assert.equal(payload.failures, undefined);
        // ZPAR and ZTWO walked; ZKID not.
        assert.ok(!Object.keys(payload.scanned).includes('packages'));
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'an early source fills the hit cap, a later child fails: the child is read and skipped (%s)',
        batch,
      ),
      async () => {
        const fake = standOn(
          {
            ...ONE,
            sources: { 'FM Z_FM_A': 'marker one\nmarker two' },
          },
          { refuse: { 'FM Z_FM_B': 500 } },
        );
        const payload = payloadOf(
          await searchOn(
            fake,
            {
              query: 'marker',
              packages: ['ZONE'],
              object_types: ['FUGR'],
              max_hits_per_object: 1,
            },
            batch === 'absent',
          ),
        );
        assert.deepStrictEqual(sourceReads(fake), [
          '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm_a/source/main?version=active',
          '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm_b/source/main?version=active',
          '/sap/bc/adt/repository/objectstructure?objecttype=FUGR%2FF&objectname=ZFG',
        ]);
        assert.deepStrictEqual(
          payload.results.map(
            (h: {
              object_name: string;
              include?: string;
              function_group_name?: string;
              line: number;
            }) => `${hitLabel(h)}:${h.line}`,
          ),
          ['Z_FM_A@ZFG:1'],
        );
        assert.equal(payload.truncated.by_object_cap, true);
        assert.equal(payload.failures, undefined);
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'a credential refusal after the hit cap still ends the call (%s)',
        batch,
      ),
      async () => {
        const fake = standOn(
          {
            ...ONE,
            sources: { 'FM Z_FM_A': 'marker one\nmarker two' },
          },
          { refuse: { 'FM Z_FM_B': 401 } },
        );
        const result = await searchOn(
          fake,
          {
            query: 'marker',
            packages: ['ZONE'],
            object_types: ['FUGR'],
            max_hits_per_object: 1,
          },
          batch === 'absent',
        );
        assert.equal(isError(result), true);
      },
    );
  }
});

// ---------------------------------------------------------------------------
// One read per source
// ---------------------------------------------------------------------------

/** Two function groups name the same include, by name (no objecturi). */
const SHARED: Repository = {
  nodes: {
    [nodeKey('ZSHR')]: { types: [{ type: 'FUGR/F', nodeId: '000001' }] },
    [nodeKey('ZSHR', '1')]: {
      objects: [
        { type: 'FUGR/F', name: 'ZFG1' },
        { type: 'FUGR/F', name: 'ZFG2' },
      ],
    },
  },
  sources: { 'INCLUDE LSHARED': 'marker one\nmarker two' },
  fugrChildren: {
    ZFG1: [['FUGR/I', 'LSHARED', '/sap/bc/adt/programs/includes/lshared']],
    ZFG2: [['FUGR/I', 'LSHARED', '/sap/bc/adt/programs/includes/lshared']],
  },
  masks: {},
};

const searchShared = (model: Model, absent: boolean) => {
  const fake = standOn(SHARED, model);
  return {
    fake,
    result: searchOn(fake, { query: 'marker', packages: ['ZSHR'] }, absent),
  };
};

const sharedReads = (fake: Fake) =>
  sentUrls(fake).filter((url) => url.includes('/programs/includes/'));

describe('SearchSource: one read per source', () => {
  for (const [batch] of PATHS) {
    it(
      format('an include named by two objects is read once (%s)', batch),
      async () => {
        const { fake, result } = searchShared({}, batch === 'absent');
        const payload = payloadOf(await result);
        assert.deepStrictEqual(sharedReads(fake), [
          '/sap/bc/adt/programs/includes/lshared/source/main?version=active',
        ]);
        // The include is a program include both groups list (DO27): its hits
        // are `PROG/I`, from the one read.
        assert.ok(payload.results.length > 0);
        for (const h of payload.results) {
          assertMatchObject(h, {
            object_type: 'PROG/I',
            object_name: 'LSHARED',
            include: 'LSHARED',
          });
        }
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'the include both groups list is one object (DO28); the source read once counts once (%s)',
        batch,
      ),
      async () => {
        const { result } = searchShared({}, batch === 'absent');
        const payload = payloadOf(await result);
        assert.equal(payload.results.length, 2);
        assert.deepStrictEqual(payload.scanned, {
          objects: 1,
          sources: 1,
          objects_with_hits: 1,
        });
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'a shared failure is skipped for both owners: one request, no entry (%s)',
        batch,
      ),
      async () => {
        const { fake, result } = searchShared(
          { refuse: { 'INCLUDE LSHARED': 500 } },
          batch === 'absent',
        );
        const payload = payloadOf(await result);
        assert.deepStrictEqual(sharedReads(fake), [
          '/sap/bc/adt/programs/includes/lshared/source/main?version=active',
        ]);
        assert.equal(payload.failures, undefined);
        assert.deepStrictEqual(payload.results, []);
        assert.equal(payload.scanned.objects, 0);
      },
    );
  }
});

// ---------------------------------------------------------------------------
// No deadline of the server's (owner decision DO11, option b)
// ---------------------------------------------------------------------------

describe("SearchSource: no deadline of the server's", () => {
  it('the schema declares neither time_budget_ms nor timeout', () => {
    const keys = Object.keys(TOOL_DEFINITION.inputSchema.shape);
    assert.ok(!keys.includes('time_budget_ms'));
    assert.ok(!keys.includes('timeout'));
  });

  for (const [batch] of PATHS) {
    it(
      format(
        'a scan never stops on time: every target is answered however the clock moves (%s)',
        batch,
      ),
      async (t) => {
        let clock = 0;
        const spy = t.mock.method(Date, 'now', () => {
          clock += 1_000_000_000;
          return clock;
        });
        try {
          const fake = standOn(ALL);
          const result = await searchAll(fake, batch === 'absent', {
            time_budget_ms: 1,
          });
          const payload = payloadOf(result);
          // Eight objects, and the function group's two modules and two
          // includes, each its own object (DO18, DO27).
          assert.equal(payload.scanned.objects, 12);
          assert.deepStrictEqual(payload.truncated, { by_object_cap: false });
        } finally {
          spy.mock.restore();
        }
      },
    );
  }
});

// ---------------------------------------------------------------------------
// The description
// ---------------------------------------------------------------------------

describe('SearchSource: the description is functional', () => {
  const description: string = TOOL_DEFINITION.description;

  for (const text of [
    'Run only ONE SearchSource',
    'Prefer combining',
    'For certainty',
    'time_budget_ms',
    'timeout',
    'best-effort',
    'always go against the active version',
    'of up to 1000 packages',
    'emit_no_hits',
    'no_hits',
    'failures',
    'start_at',
    'max_objects',
    'total_targets',
    'next_start_at',
    'by_max_objects',
    'default 100',
    'scanned.packages',
  ]) {
    it(format('carries no advice or stale contract: %s', text), () => {
      assert.ok(!description.includes(text));
    });
  }

  it('describes searching the objects named or packages, and tells the mask syntax in the packages parameter', () => {
    assert.ok(
      description.includes(
        'Searches ABAP source for a text: in the objects you name (a program (PROG) with its includes (PROG), a function group (FUGR), a class (CLAS)), or in packages (DEVC) when the object is unknown.',
      ),
      description,
    );
    assert.ok(description.includes('With background true'), description);
    const packages = TOOL_DEFINITION.inputSchema.shape.packages.description;
    for (const text of [
      '`*` stands for zero or more characters',
      '`?` for one character',
      '`+`, `_`, `%` and `#` are characters of the name',
    ]) {
      assert.ok(packages?.includes(text), text);
    }
  });

  it('max_hits_per_object states no default', () => {
    const field = TOOL_DEFINITION.inputSchema.shape.max_hits_per_object;
    assert.ok(
      field.description !== undefined && !field.description.includes('default'),
    );
    assert.ok(field.description?.includes('absent, no limit'));
  });
});

// ---------------------------------------------------------------------------
// D23b: package masks (DO12)
// ---------------------------------------------------------------------------

/**
 * `SearchSource`'s package masks (DO12): a mask is resolved by the quick
 * search, its `maxResults` doubled until the answer holds fewer packages than
 * `maxResults`. On the batched path every round of every unresolved mask is a
 * search phase of its own, repeated until every mask is resolved; a search not
 * answered yet never counts as a short answer. The sequential path answers
 * alike.
 *
 * Real handler, real clients, real `AdtBatchConnection`; only the connection
 * is a fake. The quick search answers the first `maxResults` packages, as SAP
 * does (measured: no cap, no "more" marker).
 */
describe('D23b: package masks (DO12)', () => {
  /** `count` package names: `<prefix>000001`, … */
  const names = (prefix: string, count: number): string[] =>
    Array.from(
      { length: count },
      (_, i) => `${prefix}${String(i + 1).padStart(6, '0')}`,
    );

  /**
   * The repository: the masks' packages; the last package of each mask holds
   * one program with a hit, every other package is empty.
   */
  function repositoryOf(masks: Record<string, string[]>): Repository {
    const nodes: Record<string, NodeDoc> = {};
    const sources: Record<string, string> = {};
    for (const packages of Object.values(masks)) {
      for (const name of packages) nodes[nodeKey(name)] = {};
      const last = packages[packages.length - 1];
      if (last === undefined) continue;
      const program = `P${last}`;
      nodes[nodeKey(last)] = { types: [{ type: 'PROG/P', nodeId: '000020' }] };
      nodes[nodeKey(last, '20')] = {
        objects: [{ type: 'PROG/P', name: program }],
      };
      sources[`PROGRAM ${program}`] = "WRITE 'marker'.";
    }
    return { nodes, sources, fugrChildren: {}, masks };
  }

  const run = (fake: Fake, packages: string[], sequential: boolean) =>
    searchOn(
      fake,
      { query: 'marker', packages, include_subpackages: false },
      sequential,
      100_000,
    );

  /** The package roots a fake was asked for, in order. */
  // Both paths alike: a walk level of one root is a single request on the
  // batched path too, so every request counts, in the order sent.
  const walkedRoots = (fake: Fake, _sequential = false): string[] =>
    sentInOrder(fake)
      .map(({ url, params }) => {
        const u = new URL(url, 'https://system.invalid');
        for (const [k, v] of Object.entries(params ?? {})) {
          u.searchParams.set(k, String(v));
        }
        return u;
      })
      .filter(
        (u) =>
          u.pathname.endsWith('/repository/nodestructure') &&
          !u.searchParams.has('node_id'),
      )
      .map((u) => u.searchParams.get('parent_name') ?? '');

  for (const [_path, sequential] of [
    ['batched', false],
    ['sequential', true],
  ] satisfies [string, boolean][]) {
    describe(format('SearchSource masks on the %s path', _path), () => {
      it('a mask whose first answer is full is resolved', async () => {
        const all = names('ZA', 1001);
        const fake = standOn(repositoryOf({ 'ZA*': all }));
        const result = await run(fake, ['ZA*'], sequential);
        assert.equal(isError(result), false);
        assert.deepStrictEqual(searchesOf(fake), [
          ['ZA*', 1000],
          ['ZA*', 2000],
        ]);
        const answer = payloadOf(result);
        assert.equal(new Set(walkedRoots(fake, sequential)).size, 1001);
        assert.ok(!Object.keys(answer.scanned).includes('packages'));
        assert.deepStrictEqual(
          answer.results.map((h: { devclass: string }) => h.devclass),
          [all[1000]],
        );
        if (!sequential) {
          // Each round is a phase of its own, of one search: a single
          // request each.
          assert.equal(
            fake.envelopes.some((e) =>
              e.parts.some((p) => p.url.includes('/informationsystem/search')),
            ),
            false,
          );
          assert.equal(new Set(walkedRoots(fake)).size, 1001);
        } else {
          assert.equal(new Set(walkedRoots(fake, true)).size, 1001);
        }
      });

      it('a mask that fills maxResults twice is resolved', async () => {
        const all = names('ZB', 2001);
        const fake = standOn(repositoryOf({ 'ZB*': all }));
        const result = await run(fake, ['ZB*'], sequential);
        assert.deepStrictEqual(searchesOf(fake), [
          ['ZB*', 1000],
          ['ZB*', 2000],
          ['ZB*', 4000],
        ]);
        const answer = payloadOf(result);
        assert.equal(new Set(walkedRoots(fake, sequential)).size, 2001);
        assert.ok(!Object.keys(answer.scanned).includes('packages'));
        assert.deepStrictEqual(
          answer.results.map((h: { devclass: string }) => h.devclass),
          [all[2000]],
        );
      });

      it('a search not answered yet is not taken as a short answer: the mask is cut nowhere', async () => {
        const all = names('ZC', 1000);
        const fake = standOn(repositoryOf({ 'ZC*': all }));
        const result = await run(fake, ['ZC*'], sequential);
        // 1000 fills the first round; the second answers the same 1000, short.
        assert.deepStrictEqual(searchesOf(fake), [
          ['ZC*', 1000],
          ['ZC*', 2000],
        ]);
        assert.equal(new Set(walkedRoots(fake, sequential)).size, 1000);
        assert.ok(!Object.keys(payloadOf(result).scanned).includes('packages'));
      });

      it('masks of different depths resolve together, no search sent twice', async () => {
        const shallow = names('ZD', 5);
        const deep = names('ZE', 2001);
        const fake = standOn(repositoryOf({ 'ZD*': shallow, 'ZE*': deep }));
        const result = await run(fake, ['ZD*', 'ZE*'], sequential);
        const searches = searchesOf(fake);
        assert.equal(searches.length, new Set(searches.map(String)).size);
        if (sequential) {
          assert.deepStrictEqual(searches, [
            ['ZD*', 1000],
            ['ZE*', 1000],
            ['ZE*', 2000],
            ['ZE*', 4000],
          ]);
        } else {
          // Round by round, every unresolved mask's search in one phase:
          // the first round's two in an envelope, then one search each,
          // a single request.
          assert.equal(fake.envelopes[0]?.parts.length, 2);
          assert.equal(
            fake.envelopes
              .slice(1)
              .some((e) =>
                e.parts.some((p) =>
                  p.url.includes('/informationsystem/search'),
                ),
              ),
            false,
          );
          assert.deepStrictEqual(searches, [
            ['ZD*', 1000],
            ['ZE*', 1000],
            ['ZE*', 2000],
            ['ZE*', 4000],
          ]);
        }
        const answer = payloadOf(result);
        assert.equal(new Set(walkedRoots(fake, sequential)).size, 2006);
        assert.ok(!Object.keys(answer.scanned).includes('packages'));
        assert.deepStrictEqual(
          answer.results.map((h: { devclass: string }) => h.devclass).sort(),
          [shallow[4], deep[2000]],
        );
      });

      it('a mask SAP refuses at a later round is skipped with no entry; the other entries are scanned', async () => {
        const fake = standOn(
          repositoryOf({ 'ZF*': names('ZF', 1000), 'ZG*': names('ZG', 1) }),
          { refuse: { 'SEARCH ZF*@2000': 500 } },
        );
        const result = await run(fake, ['ZF*', 'ZG*'], sequential);
        assert.equal(isError(result), false);
        assert.deepStrictEqual(
          searchesOf(fake),
          sequential
            ? [
                ['ZF*', 1000],
                ['ZF*', 2000],
                ['ZG*', 1000],
              ]
            : [
                ['ZF*', 1000],
                ['ZG*', 1000],
                ['ZF*', 2000],
              ],
        );
        const answer = payloadOf(result);
        assert.equal(answer.failures, undefined);
        assert.deepStrictEqual(walkedRoots(fake, sequential), ['ZG000001']);
        assert.ok(!Object.keys(answer.scanned).includes('packages'));
        assert.deepStrictEqual(walkedRoots(fake, sequential), ['ZG000001']);
        assert.deepStrictEqual(
          answer.results.map((h: { devclass: string }) => h.devclass),
          ['ZG000001'],
        );
      });

      it('a credential failure of a mask search ends the call', async () => {
        const fake = standOn(repositoryOf({ 'ZH*': names('ZH', 3) }), {
          refuse: { 'SEARCH ZH*': 401 },
        });
        const result = await run(fake, ['ZH*'], sequential);
        assert.equal(isError(result), true);
        assert.equal(payloadOf(result).status, 401);
        assert.deepStrictEqual(walkedRoots(fake, sequential), []);
      });
    });
  }
  it('a mask named twice is searched once; a credential refusal of that search ends the call (served)', async () => {
    const fake = standOn(repositoryOf({ 'ZD*': names('ZD', 3) }), {
      refuseOnce: { 'SEARCH ZD*': 401 },
    });
    const result = await run(fake, ['ZD*', 'ZD*'], false);
    assert.deepStrictEqual(searchesOf(fake), [['ZD*', 1000]]);
    assert.equal(isError(result), true);
    assert.equal(payloadOf(result).status, 401);
  });
});

// ---------------------------------------------------------------------------
// D23b: the line match is a strategy (DO14)
// ---------------------------------------------------------------------------

/**
 * The line match is a strategy the orchestrator is given (DO14): it receives
 * each source's lines and the call's terms, its hits are the answer's, on the
 * sequential path and on the batched path alike; the orchestrator has no
 * match of its own.
 */
describe('D23b: the line match is a strategy (DO14)', () => {
  interface Seen {
    lines: readonly string[];
    input: ScanInput;
  }

  /** A strategy answering one hit on each source's second line, its own words. */
  function recording(): { strategy: LineMatchStrategy; seen: Seen[] } {
    const seen: Seen[] = [];
    return {
      seen,
      strategy: {
        match(lines, input) {
          seen.push({ lines, input });
          return {
            hits: [{ line: 2, snippet: 'chosen by the strategy' }],
            capped: false,
          };
        },
      },
    };
  }

  const ASKED = {
    query: 'never-in-the-source',
    query2: 'second',
    exclude: ['dropped'],
    exclude_comments: true,
    packages: ['ZPKG'],
    max_hits_per_object: 7,
  };

  describe('the orchestrator matches lines through the strategy it is given', () => {
    it('on the sequential path', async () => {
      const { strategy, seen } = recording();
      const result = await runSearchSource(
        {
          lineMatch: strategy,
          sapAnswers: skipSapAnswers,
          fetchPackageContents: async (name) =>
            listing(name, [
              {
                name: 'ZPROG',
                type: 'PROG/P',
                packageName: 'ZPKG',
                isPackage: false,
              },
            ]),
          sourceReader: sourcesFrom({ 'PROG:ZPROG': 'first\nsecond' }),
          resolvePackages: exactPackages,
        },
        ASKED,
      );
      assert.deepStrictEqual(seen, [
        {
          lines: ['first', 'second'],
          input: {
            query: 'never-in-the-source',
            query2: 'second',
            exclude: ['dropped'],
            exclude_comments: true,
            max_hits: 7,
            abap_statements: true,
          },
        },
      ]);
      assert.equal(result.results.length, 1);
      assertMatchObject(result.results[0], {
        object_name: 'ZPROG',
        line: 2,
        snippet: 'chosen by the strategy',
      });
    });

    it('on the batched path', async () => {
      const repository: Repository = {
        nodes: {
          [nodeKey('ZPKG')]: { types: [{ type: 'PROG/P', nodeId: '000020' }] },
          [nodeKey('ZPKG', '20')]: {
            objects: [{ type: 'PROG/P', name: 'ZPROG' }],
          },
        },
        sources: { 'PROGRAM ZPROG': 'first\nsecond' },
        fugrChildren: {},
        masks: {},
      };
      const fake = standOn(repository);
      const { strategy, seen } = recording();
      const result = await runSearchSourceWithContext(contextOn(fake), ASKED, {
        lineMatch: strategy,
        sapAnswers: skipSapAnswers,
      });
      // The batched version, served — one package, one target: every phase
      // of one read, so single requests.
      assert.equal(fake.envelopes.length, 0);
      assert.ok(fake.directs.length > 0);
      assert.deepStrictEqual(
        seen.map((s) => s.lines),
        [['first', 'second']],
      );
      assert.deepStrictEqual(seen[0]?.input, {
        query: 'never-in-the-source',
        query2: 'second',
        exclude: ['dropped'],
        exclude_comments: true,
        max_hits: 7,
        abap_statements: true,
      });
      assert.deepStrictEqual(
        result.results.map((h) => ('snippet' in h ? h.snippet : '')),
        ['chosen by the strategy'],
      );
    });
  });

  describe('the orchestrator has no line match of its own', () => {
    it('imports no matcher', () => {
      const source = fs.readFileSync(
        path.join(
          repositoryRoot(__dirname),
          'src',
          'lib',
          'search-source',
          'orchestrator.ts',
        ),
        'utf8',
      );
      assert.equal(source.includes("from './lineScanner'"), false);
      assert.equal(source.includes('scanLines'), false);
    });
  });
});

// ---------------------------------------------------------------------------
// D23b: hits and counters only (DO15, DO17, DO19)
// ---------------------------------------------------------------------------

/**
 * `SearchSource` answers hits and counters only (DO15, DO17, DO19): an object
 * without a hit is not listed; what cannot be read — a source, an object, a
 * package whose root is refused or missing, a refused type node or
 * subpackage (only its branch) — is skipped with no entry and not counted; a
 * credential refusal still ends the call. Each case runs on both paths — ADT
 * batch envelopes (`served`) and the sequential reads (`absent`) — with the
 * real handler and real clients over the stand's fake connection.
 */
describe('D23b: hits and counters only (DO15, DO17, DO19)', () => {
  const PATHS = [['served'], ['absent']] as const;

  /**
   * `ZPKG` holds a program with a hit, one without, one whose source is not
   * there and one SAP refuses; a class whose main source hits and whose first
   * local include SAP refuses; a function group whose first module SAP refuses
   * and whose second hits. `ZTWO` holds one program with a hit.
   */
  const REPO: Repository = {
    nodes: {
      [nodeKey('ZPKG')]: {
        types: [
          { type: 'PROG/P', nodeId: '000001' },
          { type: 'CLAS/OC', nodeId: '000002' },
          { type: 'FUGR/F', nodeId: '000003' },
        ],
      },
      [nodeKey('ZPKG', '1')]: {
        objects: [
          { type: 'PROG/P', name: 'ZHIT' },
          { type: 'PROG/P', name: 'ZMISS' },
          { type: 'PROG/P', name: 'ZGONE' },
          { type: 'PROG/P', name: 'ZBAD' },
        ],
      },
      [nodeKey('ZPKG', '2')]: { objects: [{ type: 'CLAS/OC', name: 'ZCL' }] },
      [nodeKey('ZPKG', '3')]: { objects: [{ type: 'FUGR/F', name: 'ZFG' }] },
      [nodeKey('ZTWO')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
      [nodeKey('ZTWO', '1')]: { objects: [{ type: 'PROG/P', name: 'ZTWOP' }] },
    },
    sources: {
      'PROGRAM ZHIT': 'marker here',
      'PROGRAM ZMISS': 'nothing here',
      'PROGRAM ZBAD': 'marker never read',
      'PROGRAM ZTWOP': 'marker two',
      'CLASS ZCL': 'marker main',
      'CLASSINCLUDE ZCL/DEFINITIONS': 'marker never read',
      'FM Z_FM_A': 'marker never read',
      'FM Z_FM_B': 'marker in b',
    },
    fugrChildren: {
      ZFG: [
        ['FUGR/FF', 'Z_FM_A'],
        ['FUGR/FF', 'Z_FM_B'],
      ],
    },
    masks: {},
  };

  const REFUSED: Model = {
    refuse: {
      'PROGRAM ZBAD': 500,
      'CLASSINCLUDE ZCL/DEFINITIONS': 500,
      'FM Z_FM_A': 500,
    },
  };

  const search = (
    fake: Fake,
    absent: boolean,
    args: Record<string, unknown> = {},
  ) => searchOn(fake, { query: 'marker', packages: ['ZPKG'], ...args }, absent);

  const hits = (payload: {
    results: Array<{
      object_name: string;
      include?: string;
      function_group_name?: string;
      line: number;
    }>;
  }) => payload.results.map((h) => `${hitLabel(h)}:${h.line}`);

  describe('SearchSource: only hits are answered (DO15)', () => {
    it('SearchSource does not declare emit_no_hits', () => {
      assert.ok(
        !Object.keys(TOOL_DEFINITION.inputSchema.shape).includes(
          'emit_no_hits',
        ),
      );
    });

    for (const [batch] of PATHS) {
      it(
        format(
          'an object without a hit is not in the answer; a call that still sends emit_no_hits has it dropped (%s)',
          batch,
        ),
        async () => {
          const absent = batch === 'absent';
          const plain = payloadOf(await search(standOn(REPO), absent));
          const sent = await search(standOn(REPO), absent, {
            emit_no_hits: true,
          });
          assert.equal(isError(sent), false);
          const payload = payloadOf(sent);
          assert.equal(payload.no_hits, undefined);
          assert.deepStrictEqual(payload, plain);
          assert.equal(
            payload.results.some(
              (h: { object_name: string }) => h.object_name === 'ZMISS',
            ),
            false,
          );
        },
      );
    }
  });

  describe('SearchSource: what cannot be read is skipped (DO17)', () => {
    for (const [batch] of PATHS) {
      it(
        format(
          'a source SAP refuses, a listed source that answers 404: skipped, no entry, no count (%s)',
          batch,
        ),
        async () => {
          const fake = standOn(REPO, REFUSED);
          const payload = payloadOf(await search(fake, batch === 'absent'));
          assert.equal(payload.failures, undefined);
          assert.deepStrictEqual(hits(payload), [
            'ZCL/ZCL:1',
            'ZHIT/ZHIT:1',
            'Z_FM_B@ZFG:1',
          ]);
          // A readable source beside a refused one of the same object is searched:
          // the function group's second module after its first was refused, the
          // class's main source beside its refused local include.
          const reads = sentUrls(fake);
          assert.ok(
            reads.includes(
              '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm_a/source/main?version=active',
            ),
          );
          assert.ok(
            reads.includes(
              '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm_b/source/main?version=active',
            ),
          );
        },
      );
    }

    it("a read that throws without SAP's answer is thrown (absent; DO22)", async () => {
      const fake = standOn(REPO, {
        ...REFUSED,
        throwOn: { 'PROGRAM ZHIT': 'socket hang up' },
      });
      assert.equal(isError(await search(fake, true)), true);
    });

    for (const [batch] of PATHS) {
      it(
        format('the counters count only what was done (%s)', batch),
        async () => {
          const fake = standOn(REPO, {
            refuse: { ...REFUSED.refuse, [nodeKey('ZNONE')]: 404 },
          });
          const payload = payloadOf(
            await search(fake, batch === 'absent', {
              packages: ['ZPKG', 'ZNONE'],
            }),
          );
          // ZPKG walked, ZNONE (its root 404) not; read: ZHIT, ZMISS, ZCL (its
          // main source), ZFG (its second module) — not ZGONE nor ZBAD; one
          // source each; with hits: ZHIT, ZCL, ZFG.
          assert.deepStrictEqual(payload.scanned, {
            objects: 4,
            sources: 4,
            objects_with_hits: 3,
          });
          assert.equal(payload.failures, undefined);
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format(
          'an object none of whose sources can be read is not in scanned.objects (%s)',
          batch,
        ),
        async () => {
          const fake = standOn(REPO, REFUSED);
          const payload = payloadOf(
            await search(fake, batch === 'absent', { object_filter: 'ZBAD' }),
          );
          assert.deepStrictEqual(payload.results, []);
          assert.deepStrictEqual(payload.scanned, {
            objects: 0,
            sources: 0,
            objects_with_hits: 0,
          });
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format(
          'a named package that does not exist (its root answers 404) is skipped: no entry, no package counted (%s)',
          batch,
        ),
        async () => {
          const fake = standOn(REPO, { refuse: { [nodeKey('ZNONE')]: 404 } });
          const payload = payloadOf(
            await search(fake, batch === 'absent', {
              packages: ['ZNONE', 'ZTWO'],
            }),
          );
          assert.equal(payload.failures, undefined);
          assert.deepStrictEqual(hits(payload), ['ZTWOP/ZTWOP:1']);
          assert.ok(!Object.keys(payload.scanned).includes('packages'));
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format(
          'a refused root is skipped: no entry, no package counted (%s)',
          batch,
        ),
        async () => {
          const fake = standOn(REPO, { refuse: { [nodeKey('ZPKG')]: 500 } });
          const payload = payloadOf(
            await search(fake, batch === 'absent', {
              packages: ['ZPKG', 'ZTWO'],
            }),
          );
          assert.equal(payload.failures, undefined);
          assert.deepStrictEqual(hits(payload), ['ZTWOP/ZTWOP:1']);
          assert.ok(!Object.keys(payload.scanned).includes('packages'));
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format(
          'a mask that matches no package answers no packages (%s)',
          batch,
        ),
        async () => {
          const payload = payloadOf(
            await search(standOn(REPO), batch === 'absent', {
              packages: ['ZNOTHING*'],
            }),
          );
          assert.deepStrictEqual(payload.results, []);
          assert.deepStrictEqual(payload.scanned, {
            objects: 0,
            sources: 0,
            objects_with_hits: 0,
          });
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format(
          'a credential refusal still ends the call: a walk, a source read (%s)',
          batch,
        ),
        async () => {
          const absent = batch === 'absent';
          const walk = await search(
            standOn(REPO, { refuse: { [nodeKey('ZPKG')]: 401 } }),
            absent,
          );
          assert.equal(isError(walk), true);
          const source = await search(
            standOn(REPO, { refuse: { 'PROGRAM ZHIT': 401 } }),
            absent,
          );
          assert.equal(isError(source), true);
        },
      );
    }
  });

  // ---------------------------------------------------------------------------
  // A shared source that fails
  // ---------------------------------------------------------------------------

  /** Two function groups name the same include; each has a module of its own. */
  const SHARED: Repository = {
    nodes: {
      [nodeKey('ZSHR')]: { types: [{ type: 'FUGR/F', nodeId: '000001' }] },
      [nodeKey('ZSHR', '1')]: {
        objects: [
          { type: 'FUGR/F', name: 'ZFG1' },
          { type: 'FUGR/F', name: 'ZFG2' },
        ],
      },
    },
    sources: {
      'INCLUDE LSHARED': 'marker shared',
      'FM Z_ONE': 'marker one',
      'FM Z_TWO': 'marker two',
    },
    fugrChildren: {
      ZFG1: [
        ['FUGR/I', 'LSHARED', '/sap/bc/adt/programs/includes/lshared'],
        ['FUGR/FF', 'Z_ONE'],
      ],
      ZFG2: [
        ['FUGR/I', 'LSHARED', '/sap/bc/adt/programs/includes/lshared'],
        ['FUGR/FF', 'Z_TWO'],
      ],
    },
    masks: {},
  };

  describe('SearchSource: a shared source that fails', () => {
    for (const [batch] of PATHS) {
      it(
        format(
          'is skipped for both owners: one request, no entry, the other sources still read (%s)',
          batch,
        ),
        async () => {
          const fake = standOn(SHARED, { refuse: { 'INCLUDE LSHARED': 500 } });
          const payload = payloadOf(
            await searchOn(
              fake,
              { query: 'marker', packages: ['ZSHR'] },
              batch === 'absent',
            ),
          );
          assert.deepStrictEqual(
            sentUrls(fake).filter((url) => url.includes('/programs/includes/')),
            [
              '/sap/bc/adt/programs/includes/lshared/source/main?version=active',
            ],
          );
          assert.equal(payload.failures, undefined);
          assert.deepStrictEqual(hits(payload), [
            'Z_ONE@ZFG1:1',
            'Z_TWO@ZFG2:1',
          ]);
        },
      );
    }
  });

  // ---------------------------------------------------------------------------
  // A refused level excludes only its branch (DO19)
  // ---------------------------------------------------------------------------

  /**
   * `ZTYP` lists two type nodes: programs (node 1) and classes (node 2).
   * `ZPAR` holds a program of its own and two subpackages, `ZKA` (one program)
   * and `ZKB` (one program).
   */
  const BRANCHES: Repository = {
    nodes: {
      [nodeKey('ZTYP')]: {
        types: [
          { type: 'PROG/P', nodeId: '000001' },
          { type: 'CLAS/OC', nodeId: '000002' },
        ],
      },
      [nodeKey('ZTYP', '1')]: { objects: [{ type: 'PROG/P', name: 'ZTPROG' }] },
      [nodeKey('ZTYP', '2')]: { objects: [{ type: 'CLAS/OC', name: 'ZTCL' }] },
      [nodeKey('ZPAR')]: {
        types: [
          { type: 'DEVC/K', nodeId: '000001' },
          { type: 'PROG/P', nodeId: '000002' },
        ],
      },
      [nodeKey('ZPAR', '1')]: {
        objects: [
          { type: 'DEVC/K', name: 'ZKA' },
          { type: 'DEVC/K', name: 'ZKB' },
        ],
      },
      [nodeKey('ZPAR', '2')]: { objects: [{ type: 'PROG/P', name: 'ZPARP' }] },
      [nodeKey('ZKA')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
      [nodeKey('ZKA', '1')]: { objects: [{ type: 'PROG/P', name: 'ZKAP' }] },
      [nodeKey('ZKB')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
      [nodeKey('ZKB', '1')]: { objects: [{ type: 'PROG/P', name: 'ZKBP' }] },
    },
    sources: {
      'PROGRAM ZTPROG': 'marker never read',
      'CLASS ZTCL': 'marker class',
      'PROGRAM ZPARP': 'marker parent',
      'PROGRAM ZKAP': 'marker sibling',
      'PROGRAM ZKBP': 'marker never read',
    },
    fugrChildren: {},
    masks: {},
  };

  const searchBranches = (
    model: Model,
    absent: boolean,
    packages: string[],
  ) => {
    const fake = standOn(BRANCHES, model);
    return {
      fake,
      result: searchOn(fake, { query: 'marker', packages }, absent),
    };
  };

  describe('SearchSource: a refused level excludes only its branch (DO19)', () => {
    for (const [batch, status] of [
      ['served', 500],
      ['absent', 500],
      ['served', 404],
      ['absent', 404],
    ] as const) {
      it(
        format(
          'a type node refused (%s, %d) excludes only that node',
          batch,
          status,
        ),
        async () => {
          const { fake, result } = searchBranches(
            { refuse: { [nodeKey('ZTYP', '1')]: status } },
            batch === 'absent',
            ['ZTYP'],
          );
          const payload = payloadOf(await result);
          assert.equal(isError(result), false);
          assert.deepStrictEqual(hits(payload), ['ZTCL/ZTCL:1']);
          assert.equal(
            sentUrls(fake).some((url) => url.includes('ztprog')),
            false,
          );
          assert.ok(!Object.keys(payload.scanned).includes('packages'));
          assert.equal(payload.failures, undefined);
        },
      );
    }

    for (const [batch, status] of [
      ['served', 500],
      ['absent', 500],
      ['served', 404],
      ['absent', 404],
    ] as const) {
      it(
        format(
          'a subpackage refused (%s, %d) excludes only its branch',
          batch,
          status,
        ),
        async () => {
          const { fake, result } = searchBranches(
            { refuse: { [nodeKey('ZKB')]: status } },
            batch === 'absent',
            ['ZPAR'],
          );
          const payload = payloadOf(await result);
          assert.deepStrictEqual(hits(payload), [
            'ZKAP/ZKAP:1',
            'ZPARP/ZPARP:1',
          ]);
          assert.equal(
            sentUrls(fake).some((url) =>
              url.includes('parent_name=ZKB&node_id'),
            ),
            false,
          );
          // ZPAR and ZKA walked; ZKB not.
          assert.ok(!Object.keys(payload.scanned).includes('packages'));
          assert.equal(payload.failures, undefined);
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format('a credential refusal at any level ends the call (%s)', batch),
        async () => {
          const absent = batch === 'absent';
          const node = await searchBranches(
            { refuse: { [nodeKey('ZTYP', '1')]: 401 } },
            absent,
            ['ZTYP'],
          ).result;
          assert.equal(isError(node), true);
          const sub = await searchBranches(
            { refuse: { [nodeKey('ZKB')]: 401 } },
            absent,
            ['ZPAR'],
          ).result;
          assert.equal(isError(sub), true);
        },
      );
    }
  });
});

// ---------------------------------------------------------------------------
// D23b: no paging (DO20)
// ---------------------------------------------------------------------------

/**
 * `SearchSource` reads every target in one run (DO20): no `max_objects`, no
 * `start_at`, no cursor in the answer; `max_hits_per_object` limits each
 * object only when given. Each case runs on both paths — ADT batch envelopes
 * (`served`) and the sequential reads (`absent`) — with the real handler and
 * real clients over the stand's fake connection.
 */
describe('D23b: no paging (DO20)', () => {
  const PATHS = [['served'], ['absent']] as const;

  /** `ZBIG` holds `count` programs, each with one hit. */
  function big(count: number): Repository {
    const programs = Array.from(
      { length: count },
      (_, i) => `ZP${String(i + 1).padStart(4, '0')}`,
    );
    return {
      nodes: {
        [nodeKey('ZBIG')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
        [nodeKey('ZBIG', '1')]: {
          objects: programs.map((name) => ({ type: 'PROG/P', name })),
        },
      },
      sources: Object.fromEntries(
        programs.map((name) => [`PROGRAM ${name}`, "WRITE 'marker'."]),
      ),
      fugrChildren: {},
      masks: {},
    };
  }

  /** `ZHITS` holds `ZMANY` (150 hits) and `ZFEW` (2 hits). */
  const HITS: Repository = {
    nodes: {
      [nodeKey('ZHITS')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
      [nodeKey('ZHITS', '1')]: {
        objects: [
          { type: 'PROG/P', name: 'ZMANY' },
          { type: 'PROG/P', name: 'ZFEW' },
        ],
      },
    },
    sources: {
      'PROGRAM ZMANY': Array.from({ length: 150 }, () => 'marker').join('\n'),
      'PROGRAM ZFEW': 'marker\nmarker',
    },
    fugrChildren: {},
    masks: {},
  };

  const count = (payload: { results: Array<{ object_name: string }> }) => {
    const out: Record<string, number> = {};
    for (const h of payload.results) {
      out[h.object_name] = (out[h.object_name] ?? 0) + 1;
    }
    return out;
  };

  describe('SearchSource: no paging (DO20)', () => {
    it('SearchSource does not declare max_objects or start_at; no field names a package or object limit', () => {
      const keys = Object.keys(TOOL_DEFINITION.inputSchema.shape);
      assert.ok(!keys.includes('max_objects'));
      assert.ok(!keys.includes('start_at'));
      assert.ok(!keys.includes('maxResults'));
      // The two limits are hit limits (DO23), none of packages or objects.
      assert.deepStrictEqual(
        keys.filter((k) => k.startsWith('max_')),
        ['max_hits_per_object', 'max_hits'],
      );
    });

    for (const [batch] of PATHS) {
      it(
        format(
          'every target is read in one call; the answer has no cursor fields (%s)',
          batch,
        ),
        async () => {
          const result = await searchOn(
            standOn(big(501)),
            { query: 'marker', packages: ['ZBIG'] },
            batch === 'absent',
            4000,
          );
          assert.equal(isError(result), false);
          const payload = payloadOf(result);
          assert.equal(payload.results.length, 501);
          assert.equal(payload.scanned.objects, 501);
          assert.equal(payload.total_targets, undefined);
          assert.equal(payload.next_start_at, undefined);
          assert.deepStrictEqual(payload.truncated, { by_object_cap: false });
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format(
          'a call that still sends max_objects or start_at has them dropped (%s)',
          batch,
        ),
        async () => {
          const absent = batch === 'absent';
          const plain = payloadOf(
            await searchOn(
              standOn(big(5)),
              { query: 'marker', packages: ['ZBIG'] },
              absent,
            ),
          );
          // Arguments the schema no longer names, as a client still sends them.
          const removed = {
            query: 'marker',
            packages: ['ZBIG'],
            max_objects: 2,
            start_at: 3,
          };
          const sent = await searchOn(standOn(big(5)), removed, absent);
          assert.equal(isError(sent), false);
          assert.deepStrictEqual(payloadOf(sent), plain);
          assert.equal(plain.results.length, 5);
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format('max_hits_per_object absent means no limit (%s)', batch),
        async () => {
          const payload = payloadOf(
            await searchOn(
              standOn(HITS),
              { query: 'marker', packages: ['ZHITS'] },
              batch === 'absent',
            ),
          );
          assert.deepStrictEqual(count(payload), { ZMANY: 150, ZFEW: 2 });
          assert.equal(payload.truncated.by_object_cap, false);
        },
      );
    }

    for (const [batch] of PATHS) {
      it(
        format(
          'max_hits_per_object given limits each object; the flag is set by the object that passed it (%s)',
          batch,
        ),
        async () => {
          const payload = payloadOf(
            await searchOn(
              standOn(HITS),
              { query: 'marker', packages: ['ZHITS'], max_hits_per_object: 3 },
              batch === 'absent',
            ),
          );
          assert.deepStrictEqual(count(payload), { ZMANY: 3, ZFEW: 2 });
          assert.equal(payload.truncated.by_object_cap, true);
        },
      );
    }
  });
});

// ---------------------------------------------------------------------------
// D23b: the package masks on the wire
// ---------------------------------------------------------------------------

/**
 * Pins of the package masks on the wire (D23b Step 6): the quick searches the
 * real client sends for a mask — the doubling sequence of `maxResults`, a `?`
 * mask sent as given — and none for an exact name with a literal `_`.
 *
 * The corpus records no quick-search exchange, so the answers are documents
 * of the shape the quick search answers (`adtcore:objectReferences`); a live
 * capture is owed (D23b Step 7).
 */
describe('D23b: the package masks on the wire', () => {
  /** A quick-search answer naming `count` packages. */
  const answerOf = (count: number) => ({
    status: 200,
    data: `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">${Array.from(
      { length: count },
      (_, i) => {
        const name = `ZP${String(i + 1).padStart(6, '0')}`;
        return `<adtcore:objectReference adtcore:uri="/sap/bc/adt/packages/${name.toLowerCase()}" adtcore:type="DEVC/K" adtcore:name="${name}" adtcore:packageName="${name}"/>`;
      },
    ).join('')}</adtcore:objectReferences>`,
  });

  /** The query parameters of a recorded request: its URL's, then its params. */
  function paramsOf(request: { url: string; params?: unknown }) {
    const url = new URL(request.url, 'https://system.invalid');
    const out: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      out[key] = value;
    });
    for (const [key, value] of Object.entries(
      (request.params ?? {}) as Record<string, unknown>,
    )) {
      out[key] = String(value);
    }
    return { path: url.pathname, query: out.query, maxResults: out.maxResults };
  }

  describe('the package masks on the wire', () => {
    it('a mask fills 1000, then 2000: three quick searches, maxResults doubled, the last answer used', async () => {
      const connection = recordingConnection([
        answerOf(1000),
        answerOf(2000),
        answerOf(2500),
      ]);
      const { packages } = await resolvePackagePatterns(
        {
          sapAnswers: skipSapAnswers,
          searchObjects: createPackagePatternResolver({
            connection,
            logger: undefined,
          }),
        },
        ['Z*'],
      );
      assert.deepStrictEqual(connection.requests.map(paramsOf), [
        {
          path: '/sap/bc/adt/repository/informationsystem/search',
          query: 'Z*',
          maxResults: '1000',
        },
        {
          path: '/sap/bc/adt/repository/informationsystem/search',
          query: 'Z*',
          maxResults: '2000',
        },
        {
          path: '/sap/bc/adt/repository/informationsystem/search',
          query: 'Z*',
          maxResults: '4000',
        },
      ]);
      assert.equal(packages.length, 2500);
    });

    it('a ? mask is sent as given', async () => {
      const connection = recordingConnection([answerOf(3)]);
      await resolvePackagePatterns(
        {
          sapAnswers: skipSapAnswers,
          searchObjects: createPackagePatternResolver({
            connection,
            logger: undefined,
          }),
        },
        ['Z?TEST'],
      );
      assert.deepStrictEqual(connection.requests.map(paramsOf), [
        {
          path: '/sap/bc/adt/repository/informationsystem/search',
          query: 'Z?TEST',
          maxResults: '1000',
        },
      ]);
    });

    it('an exact name with a literal _ sends no quick search', async () => {
      const connection = recordingConnection([]);
      const { packages } = await resolvePackagePatterns(
        {
          sapAnswers: skipSapAnswers,
          searchObjects: createPackagePatternResolver({
            connection,
            logger: undefined,
          }),
        },
        ['Z_PKG'],
      );
      assert.deepStrictEqual(connection.requests, []);
      assert.deepStrictEqual(packages, ['Z_PKG']);
    });
  });
});

// ---------------------------------------------------------------------------
// D23b: a function module is its own scan object (DO18)
// ---------------------------------------------------------------------------

describe('D23b: a function module is its own scan object (DO18)', () => {
  const GG = '/sap/bc/adt/functions/groups/zfg';
  /**
   * `ZGRP` holds the function group `ZFG`: modules `Z_FM_A` (three hits) and
   * `Z_FM_B` (one), the function include `LZFGTOP` (one) and the include
   * `LZFGNOURI` (none).
   */
  const GROUP: Repository = {
    nodes: {
      [nodeKey('ZGRP')]: { types: [{ type: 'FUGR/F', nodeId: '000001' }] },
      [nodeKey('ZGRP', '1')]: { objects: [{ type: 'FUGR/F', name: 'ZFG' }] },
    },
    sources: {
      'FM Z_FM_A': 'marker a1\nmarker a2\nmarker a3',
      'FM Z_FM_B': 'marker b',
      'FINCLUDE ZFG/LZFGTOP': 'marker top',
      'FINCLUDE ZFG/LZFGNOURI': 'nothing here',
    },
    fugrChildren: {
      ZFG: [
        ['FUGR/FF', 'Z_FM_A', `${GG}/fmodules/z_fm_a`],
        ['FUGR/FF', 'Z_FM_B', `${GG}/fmodules/z_fm_b`],
        ['FUGR/I', 'LZFGTOP', `${GG}/includes/lzfgtop`],
        ['FUGR/I', 'LZFGNOURI'],
      ],
    },
    masks: {},
  };
  const searchGroup = (absent: boolean, args: Record<string, unknown> = {}) =>
    searchOn(
      standOn(GROUP),
      { query: 'marker', packages: ['ZGRP'], ...args },
      absent,
    );
  const PATHS2 = [['served'], ['absent']] as const;

  for (const [batch] of PATHS2) {
    it(
      format(
        "a hit in a function module is the module's object, with function_group_name (%s)",
        batch,
      ),
      async () => {
        const payload = payloadOf(await searchGroup(batch === 'absent'));
        const moduleB = payload.results.filter(
          (h: { object_name: string }) => h.object_name === 'Z_FM_B',
        );
        assert.deepStrictEqual(moduleB, [
          {
            devclass: 'ZGRP',
            object_type: 'FUGR/FF',
            object_name: 'Z_FM_B',
            function_group_name: 'ZFG',
            line: 1,
            snippet: 'marker b',
          },
        ]);
        // Not listed under the group.
        assert.equal(
          payload.results.some(
            (h: { object_name: string; include?: string }) =>
              h.object_name === 'ZFG' && h.include === 'Z_FM_B',
          ),
          false,
        );
      },
    );
  }

  for (const [batch] of PATHS2) {
    it(
      format(
        "a hit in a group include is the include's own object: FUGR/I, with function_group_name (DO27) (%s)",
        batch,
      ),
      async () => {
        const payload = payloadOf(await searchGroup(batch === 'absent'));
        assert.deepStrictEqual(
          payload.results.filter(
            (h: { object_name: string }) => h.object_name === 'LZFGTOP',
          ),
          [
            {
              devclass: 'ZGRP',
              object_type: 'FUGR/I',
              object_name: 'LZFGTOP',
              function_group_name: 'ZFG',
              line: 1,
              snippet: 'marker top',
            },
          ],
        );
        // No hit is the group's.
        assert.deepStrictEqual(
          payload.results.filter(
            (h: { object_name: string }) => h.object_name === 'ZFG',
          ),
          [],
        );
      },
    );
  }

  for (const [batch] of PATHS2) {
    it(
      format(
        'a group, its modules and its includes are counted as separate objects (%s)',
        batch,
      ),
      async () => {
        const payload = payloadOf(await searchGroup(batch === 'absent'));
        // Two modules and two includes read; the include LZFGNOURI has no hit.
        assert.deepStrictEqual(payload.scanned, {
          objects: 4,
          sources: 4,
          objects_with_hits: 3,
        });
      },
    );
  }

  for (const [batch] of PATHS2) {
    it(
      format('each object has its own max_hits_per_object (%s)', batch),
      async () => {
        const absent = batch === 'absent';
        const capped = payloadOf(
          await searchGroup(absent, { max_hits_per_object: 2 }),
        );
        const counts = (payload: {
          results: Array<{ object_name: string }>;
        }) => {
          const out: Record<string, number> = {};
          for (const h of payload.results) {
            out[h.object_name] = (out[h.object_name] ?? 0) + 1;
          }
          return out;
        };
        assert.deepStrictEqual(counts(capped), {
          Z_FM_A: 2,
          Z_FM_B: 1,
          LZFGTOP: 1,
        });
        assert.equal(capped.truncated.by_object_cap, true);
        // No object passes 3 while their sum (5) does.
        const within = payloadOf(
          await searchGroup(absent, { max_hits_per_object: 3 }),
        );
        assert.deepStrictEqual(counts(within), {
          Z_FM_A: 3,
          Z_FM_B: 1,
          LZFGTOP: 1,
        });
        assert.equal(within.truncated.by_object_cap, false);
      },
    );
  }

  for (const [batch] of PATHS) {
    it(
      format(
        'each hit carries the arguments of exactly one read tool, chosen by object_type (and include for a class) (%s)',
        batch,
      ),
      async () => {
        const payload = payloadOf(
          await searchAll(standOn(ALL), batch === 'absent'),
        );
        const LOCAL: Record<string, string> = {
          definitions: 'GetLocalDefinitions',
          implementations: 'GetLocalTypes',
          macros: 'GetLocalMacros',
          testclasses: 'GetLocalTestClass',
        };
        type Hit = {
          object_type: string;
          object_name: string;
          include?: string;
          function_group_name?: string;
        };
        // One tool per object_type: the choice reads no name (DO27).
        const BY_TYPE: Record<
          string,
          [string, (hit: Hit) => Record<string, unknown>]
        > = {
          PROG: ['GetProgram', (h) => ({ program_name: h.object_name })],
          'PROG/I': ['GetInclude', (h) => ({ include_name: h.object_name })],
          'FUGR/FF': [
            'GetFunctionModule',
            (h) => ({
              function_module_name: h.object_name,
              function_group_name: h.function_group_name,
            }),
          ],
          'FUGR/I': [
            'GetFunctionInclude',
            (h) => ({
              function_group_name: h.function_group_name,
              include_name: h.object_name,
            }),
          ],
          INTF: ['GetInterface', (h) => ({ interface_name: h.object_name })],
          DDLS: ['GetDdl', (h) => ({ ddl_name: h.object_name })],
          BDEF: [
            'GetBehaviorDefinition',
            (h) => ({ behavior_definition_name: h.object_name }),
          ],
          DDLX: [
            'GetMetadataExtension',
            (h) => ({ metadata_extension_name: h.object_name }),
          ],
          SRVD: [
            'GetServiceDefinition',
            (h) => ({ service_definition_name: h.object_name }),
          ],
        };
        const checked: string[] = [];
        for (const hit of payload.results as Hit[]) {
          let tool: string;
          let args: Record<string, unknown>;
          if (hit.object_type === 'CLAS') {
            tool =
              hit.include === hit.object_name
                ? 'GetClass'
                : (LOCAL[hit.include ?? ''] ?? 'none');
            args = { class_name: hit.object_name };
          } else {
            const entry = BY_TYPE[hit.object_type];
            if (entry === undefined) {
              throw new Error(`unexpected type ${hit.object_type}`);
            }
            tool = entry[0];
            args = entry[1](hit);
          }
          // The other tool of the same main type takes other arguments: the
          // hit is read by exactly one.
          const twin: Record<string, string> = {
            GetProgram: 'GetInclude',
            GetInclude: 'GetProgram',
            GetFunctionModule: 'GetFunctionInclude',
            GetFunctionInclude: 'GetFunctionModule',
          };
          const other = twin[tool];
          if (other !== undefined) {
            assert.deepStrictEqual(
              {
                other,
                ok: READ_TOOLS[other]?.safeParse(args).success,
              },
              { other, ok: false },
            );
          }
          const schema = READ_TOOLS[tool];
          assert.deepStrictEqual(
            { tool, ok: schema?.safeParse(args).success },
            {
              tool,
              ok: true,
            },
          );
          checked.push(tool);
        }
        assert.deepStrictEqual(
          new Set(checked),
          new Set([
            'GetFunctionModule',
            'GetFunctionInclude',
            'GetInclude',
            'GetProgram',
            'GetClass',
            'GetLocalDefinitions',
            'GetLocalTypes',
            'GetLocalMacros',
            'GetLocalTestClass',
            'GetInterface',
            'GetDdl',
            'GetBehaviorDefinition',
            'GetMetadataExtension',
            'GetServiceDefinition',
          ]),
        );
      },
    );
  }
});

// ---------------------------------------------------------------------------
// D23b: the caller sets how much the answer holds (DO23)
// ---------------------------------------------------------------------------

describe('D23b: the caller sets how much the answer holds (DO23)', () => {
  /**
   * `ZLIM` holds a class `ZCL` (one hit in its main source, one in its local
   * definitions), a function group `ZFG` (one hit in its module `Z_FM`) and
   * programs `ZP1` (three hits), `ZP2` (two) and `ZP3` (one). In the scan's
   * order: ZCL, ZFG, ZP1, ZP2, ZP3.
   */
  const LIM: Repository = {
    nodes: {
      [nodeKey('ZLIM')]: {
        types: [
          { type: 'CLAS/OC', nodeId: '000001' },
          { type: 'FUGR/F', nodeId: '000002' },
          { type: 'PROG/P', nodeId: '000003' },
        ],
      },
      [nodeKey('ZLIM', '1')]: { objects: [{ type: 'CLAS/OC', name: 'ZCL' }] },
      [nodeKey('ZLIM', '2')]: { objects: [{ type: 'FUGR/F', name: 'ZFG' }] },
      [nodeKey('ZLIM', '3')]: {
        objects: [
          { type: 'PROG/P', name: 'ZP1' },
          { type: 'PROG/P', name: 'ZP2' },
          { type: 'PROG/P', name: 'ZP3' },
        ],
      },
    },
    sources: {
      'CLASS ZCL': 'marker main',
      'CLASSINCLUDE ZCL/DEFINITIONS': 'marker definitions',
      'FM Z_FM': 'marker module',
      'PROGRAM ZP1': 'marker 1\nmarker 2\nmarker 3',
      'PROGRAM ZP2': 'marker 1\nmarker 2',
      'PROGRAM ZP3': 'marker 1',
    },
    fugrChildren: { ZFG: [['FUGR/FF', 'Z_FM']] },
    masks: {},
  };
  const lim = (absent: boolean, args: Record<string, unknown> = {}) => {
    const fake = standOn(LIM);
    return {
      fake,
      result: searchOn(
        fake,
        { query: 'marker', packages: ['ZLIM'], ...args },
        absent,
      ),
    };
  };
  const sourceRequests = (fake: Fake) =>
    sentUrls(fake).filter(
      (url) =>
        !url.includes('/repository/nodestructure') &&
        !url.includes('/repository/objectstructure'),
    );
  const P = [['served'], ['absent']] as const;

  it('the schema offers answer, max_hits and max_hits_per_object; a wrong answer is refused', () => {
    const shape = TOOL_DEFINITION.inputSchema.shape;
    {
      const actual = Object.keys(shape);
      for (const expected of ['answer', 'max_hits', 'max_hits_per_object']) {
        assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
      }
    }
    const ok = { query: 'x', packages: ['Z'] };
    for (const answer of ['objects', 'lines', 'snippets']) {
      assert.equal(
        TOOL_DEFINITION.inputSchema.safeParse({ ...ok, answer }).success,
        true,
      );
    }
    assert.equal(
      TOOL_DEFINITION.inputSchema.safeParse({ ...ok, answer: 'words' }).success,
      false,
    );
  });

  for (const [batch] of P) {
    it(
      format('with no control the answer is the snippets level (%s)', batch),
      async () => {
        const absent = batch === 'absent';
        const plain = payloadOf(await lim(absent).result);
        const snippets = payloadOf(
          await lim(absent, { answer: 'snippets' }).result,
        );
        assert.deepStrictEqual(snippets, plain);
        assert.deepStrictEqual(plain.results[0], {
          devclass: 'ZLIM',
          object_type: 'CLAS',
          object_name: 'ZCL',
          include: 'ZCL',
          line: 1,
          snippet: 'marker main',
        });
        assert.deepStrictEqual(plain.truncated, { by_object_cap: false });
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'answer objects names each object and include with its hit count (%s)',
        batch,
      ),
      async () => {
        const payload = payloadOf(
          await lim(batch === 'absent', { answer: 'objects' }).result,
        );
        assert.deepStrictEqual(payload.results, [
          {
            devclass: 'ZLIM',
            object_type: 'CLAS',
            object_name: 'ZCL',
            include: 'ZCL',
            hits: 1,
          },
          {
            devclass: 'ZLIM',
            object_type: 'CLAS',
            object_name: 'ZCL',
            include: 'definitions',
            hits: 1,
          },
          {
            devclass: 'ZLIM',
            object_type: 'PROG',
            object_name: 'ZP1',
            include: 'ZP1',
            hits: 3,
          },
          {
            devclass: 'ZLIM',
            object_type: 'PROG',
            object_name: 'ZP2',
            include: 'ZP2',
            hits: 2,
          },
          {
            devclass: 'ZLIM',
            object_type: 'PROG',
            object_name: 'ZP3',
            include: 'ZP3',
            hits: 1,
          },
          {
            devclass: 'ZLIM',
            object_type: 'FUGR/FF',
            object_name: 'Z_FM',
            function_group_name: 'ZFG',
            hits: 1,
          },
        ]);
      },
    );
  }

  for (const [batch] of P) {
    it(
      format('answer lines carries line numbers and no snippets (%s)', batch),
      async () => {
        const payload = payloadOf(
          await lim(batch === 'absent', { answer: 'lines' }).result,
        );
        assert.deepStrictEqual(payload.results[0], {
          devclass: 'ZLIM',
          object_type: 'CLAS',
          object_name: 'ZCL',
          include: 'ZCL',
          line: 1,
        });
        assert.equal(
          payload.results.some((h: { snippet?: string }) => 'snippet' in h),
          false,
        );
        assert.equal(payload.results.length, 9);
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'max_hits stops reading; by_max_hits is set when anything is left (%s)',
        batch,
      ),
      async () => {
        const absent = batch === 'absent';
        const all = lim(absent);
        await all.result;
        const limited = lim(absent, { max_hits: 2 });
        const payload = payloadOf(await limited.result);
        // ZCL's main source and its definitions hold the two hits.
        assert.deepStrictEqual(payload.results.map(hitLabel), [
          'ZCL/ZCL',
          'ZCL/definitions',
        ]);
        assert.deepStrictEqual(payload.truncated, {
          by_object_cap: false,
          by_max_hits: true,
        });
        if (absent) {
          assert.ok(
            sourceRequests(limited.fake).length <
              sourceRequests(all.fake).length,
          );
        }
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'max_hits exactly at the end leaves by_max_hits false (%s)',
        batch,
      ),
      async () => {
        const payload = payloadOf(
          await lim(batch === 'absent', { max_hits: 9 }).result,
        );
        assert.equal(payload.results.length, 9);
        assert.deepStrictEqual(payload.truncated, {
          by_object_cap: false,
          by_max_hits: false,
        });
      },
    );
  }

  for (const [batch] of P) {
    it(
      format('max_hits counts hits after max_hits_per_object (%s)', batch),
      async () => {
        const payload = payloadOf(
          await lim(batch === 'absent', {
            object_types: ['PROG'],
            max_hits_per_object: 1,
            max_hits: 2,
          }).result,
        );
        assert.deepStrictEqual(payload.results.map(hitLabel), [
          'ZP1/ZP1',
          'ZP2/ZP2',
        ]);
        assert.deepStrictEqual(payload.truncated, {
          by_object_cap: true,
          by_max_hits: true,
        });
      },
    );
  }

  for (const [batch] of P) {
    it(
      format('objects counts only the hits answered (%s)', batch),
      async () => {
        const payload = payloadOf(
          await lim(batch === 'absent', {
            object_types: ['PROG'],
            answer: 'objects',
            max_hits_per_object: 2,
            max_hits: 3,
          }).result,
        );
        assert.deepStrictEqual(
          payload.results.map(
            (e: { object_name: string; hits: number }) =>
              `${e.object_name}:${e.hits}`,
          ),
          ['ZP1:2', 'ZP2:1'],
        );
      },
    );
  }

  for (const [batch] of P) {
    it(
      format('the counters report what was done until the stop (%s)', batch),
      async () => {
        const absent = batch === 'absent';
        const payload = payloadOf(
          await lim(absent, { object_types: ['PROG'], max_hits: 3 }).result,
        );
        assert.equal(payload.results.length, 3);
        // Both paths: ZP1 alone was read — with neither a parts bound nor
        // requests in flight set, the batched one's first round is one target.
        assert.deepStrictEqual(payload.scanned, {
          objects: 1,
          sources: 1,
          objects_with_hits: 1,
        });
      },
    );
  }

  /** `ZBIGL`: 305 programs, the first holding `firstHits` markers, every other one. */
  const bigList = (firstHits = 1): Repository => {
    const names = Array.from(
      { length: 305 },
      (_, i) => `ZQ${String(i + 1).padStart(4, '0')}`,
    );
    return {
      nodes: {
        [nodeKey('ZBIGL')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
        [nodeKey('ZBIGL', '1')]: {
          objects: names.map((name) => ({ type: 'PROG/P', name })),
        },
      },
      sources: Object.fromEntries(
        names.map((name, i) => [
          `PROGRAM ${name}`,
          i === 0 ? Array(firstHits).fill('marker').join('\n') : 'marker',
        ]),
      ),
      fugrChildren: {},
      masks: {},
    };
  };
  // The targets of a round under `max_hits` are the consumer's bound; with
  // none given (nor requests in flight), one, then twice the last round.
  const BOUNDS = [
    ['no bound', undefined, 1, 1 + 2],
    ['bound 300', 300, 300, 300],
  ] as const;

  for (const [label, bound, round, read] of BOUNDS) {
    it(`max_hits given (${label}): the batched path reads as many targets as the hits need, not 305`, async () => {
      const batched = standOn(bigList());
      const sequential = standOn(bigList());
      const args = { query: 'marker', packages: ['ZBIGL'], max_hits: 2 };
      const a = payloadOf(await searchOn(batched, args, false, 4000, bound));
      const b = payloadOf(await searchOn(sequential, args, true, 4000));
      assert.equal(sourceRequests(batched).length, read);
      assert.equal(sourceRequests(sequential).length, 2);
      assert.deepStrictEqual(a.results, b.results);
      assert.deepStrictEqual(a.truncated, {
        by_object_cap: false,
        by_max_hits: true,
      });
      assert.deepStrictEqual(b.truncated, a.truncated);
      assert.equal(a.scanned.sources, read);
    });

    it(`max_hits reached in the first target (${label}): no further round is sent`, async () => {
      const batched = standOn(bigList(3));
      const args = { query: 'marker', packages: ['ZBIGL'], max_hits: 2 };
      const a = payloadOf(await searchOn(batched, args, false, 4000, bound));
      assert.equal(sourceRequests(batched).length, round);
      assert.equal(a.results.length, 2);
      assert.equal(a.truncated.by_max_hits, true);
    });

    it(`no max_hits (${label}): no cap and no early stop — every target read, every hit answered`, async () => {
      const batched = standOn(bigList(3));
      const args = { query: 'marker', packages: ['ZBIGL'] };
      const a = payloadOf(await searchOn(batched, args, false, 4000, bound));
      assert.equal(sourceRequests(batched).length, 305);
      assert.equal(a.results.length, 307);
      assert.equal(a.truncated.by_max_hits, undefined);
    });
  }
});

// ---------------------------------------------------------------------------
// D23b: the fixed classification and the SAP-answer strategy (DO22)
// ---------------------------------------------------------------------------

describe('D23b: the fixed classification and the SAP-answer strategy (DO22)', () => {
  /** A strategy recording every SAP answer it is handed, answering `answer`. */
  const recordingSap = (
    answer: (place: SapAnswerPlace) => SapAnswerDecision = () => 'skip',
  ) => {
    const seen: SapAnswerPlace[] = [];
    const strategy: SapAnswerStrategy = {
      decide(_failure, place) {
        seen.push(place);
        return answer(place);
      },
    };
    return { strategy, seen };
  };

  /**
   * One scan meeting a SAP 500 at every place: the mask `ZM*`, the named
   * root `ZNOPE`, `ZPAR`'s subpackage `ZKB`, `ZTYP`'s type node 1, the
   * function group `ZFG`'s structure, the program `ZBADP`, and the include
   * `LSH` two function groups name.
   */
  const EVERY: Repository = {
    nodes: {
      [nodeKey('ZPAR')]: {
        types: [
          { type: 'DEVC/K', nodeId: '000001' },
          { type: 'PROG/P', nodeId: '000002' },
          { type: 'FUGR/F', nodeId: '000003' },
        ],
      },
      [nodeKey('ZPAR', '1')]: { objects: [{ type: 'DEVC/K', name: 'ZKB' }] },
      [nodeKey('ZPAR', '2')]: {
        objects: [
          { type: 'PROG/P', name: 'ZBADP' },
          { type: 'PROG/P', name: 'ZGOODP' },
        ],
      },
      [nodeKey('ZPAR', '3')]: {
        objects: [
          { type: 'FUGR/F', name: 'ZFG' },
          { type: 'FUGR/F', name: 'ZFG1' },
          { type: 'FUGR/F', name: 'ZFG2' },
        ],
      },
      [nodeKey('ZTYP')]: {
        types: [
          { type: 'PROG/P', nodeId: '000001' },
          { type: 'CLAS/OC', nodeId: '000002' },
        ],
      },
      [nodeKey('ZTYP', '2')]: { objects: [{ type: 'CLAS/OC', name: 'ZTCL' }] },
    },
    sources: {
      'PROGRAM ZGOODP': 'marker good',
      'CLASS ZTCL': 'marker class',
    },
    fugrChildren: {
      ZFG1: [['FUGR/I', 'LSH', '/sap/bc/adt/programs/includes/lsh']],
      ZFG2: [['FUGR/I', 'LSH', '/sap/bc/adt/programs/includes/lsh']],
    },
    masks: { 'ZM*': ['ZPAR'] },
  };
  const EVERY_REFUSED: Model = {
    refuse: {
      'SEARCH ZM*': 500,
      [nodeKey('ZNOPE')]: 500,
      [nodeKey('ZKB')]: 500,
      [nodeKey('ZTYP', '1')]: 500,
      'STRUCTURE ZFG': 500,
      'PROGRAM ZBADP': 500,
      'INCLUDE LSH': 500,
    },
  };
  const ARGS = {
    query: 'marker',
    packages: ['ZM*', 'ZNOPE', 'ZPAR', 'ZTYP'],
  };
  /** `EVERY` with every place readable: only a refused key fails. */
  const EVERY_OK: Repository = {
    ...EVERY,
    nodes: {
      ...EVERY.nodes,
      [nodeKey('ZNOPE')]: {},
      [nodeKey('ZKB')]: {},
      [nodeKey('ZTYP', '1')]: { objects: [] },
    },
    sources: {
      ...EVERY.sources,
      'PROGRAM ZBADP': 'marker',
      'INCLUDE LSH': 'marker',
    },
  };
  const run = (
    fake: Fake,
    absent: boolean,
    sapAnswers: SapAnswerStrategy,
    args: OrchestratorInput = ARGS,
  ) =>
    runSearchSourceWithContext(
      contextOn(fake, absent ? 'absent' : 'served'),
      args,
      { lineMatch: substringLineMatch, sapAnswers },
    );
  const P = [['served'], ['absent']] as const;

  for (const [batch] of P) {
    it(
      format(
        'a recording strategy sees exactly one call per SAP answer, each with its place (%s)',
        batch,
      ),
      async () => {
        const { strategy, seen } = recordingSap();
        const result = await run(
          standOn(EVERY, EVERY_REFUSED),
          batch === 'absent',
          strategy,
        );
        const byKind = (kind: SapAnswerPlace['kind']) =>
          seen.filter((p) => p.kind === kind);
        assert.deepStrictEqual(byKind('mask'), [{ kind: 'mask', mask: 'ZM*' }]);
        assert.deepStrictEqual(byKind('package'), [
          { kind: 'package', package: 'ZNOPE' },
        ]);
        {
          const actual = byKind('level');
          for (const expected of [
            { kind: 'level', package: 'ZPAR', level: { subpackage: 'ZKB' } },
            {
              kind: 'level',
              package: 'ZTYP',
              level: { node: { id: '1', type: 'PROG/P' } },
            },
          ]) {
            assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
          }
        }
        assert.equal(byKind('level').length, 2);
        assert.deepStrictEqual(byKind('structure'), [
          {
            kind: 'structure',
            group: 'ZFG',
            uri: '/sap/bc/adt/functions/groups/zfg',
          },
        ]);
        // ZBADP once; LSH once, though two groups name it.
        assert.equal(byKind('source').length, 2);
        {
          const actual = byKind('source');
          for (const expected of [
            {
              kind: 'source',
              devclass: 'ZPAR',
              object_type: 'FUGR',
              object_name: 'ZFG1',
              source: {
                name: 'LSH',
                uri: '/sap/bc/adt/programs/includes/lsh/source/main',
                key: '/sap/bc/adt/programs/includes/lsh/source/main|active',
              },
            },
            {
              kind: 'source',
              devclass: 'ZPAR',
              object_type: 'PROG',
              object_name: 'ZBADP',
              source: {
                name: 'ZBADP',
                uri: '/sap/bc/adt/programs/programs/zbadp/source/main',
                key: '/sap/bc/adt/programs/programs/zbadp/source/main|active',
              },
            },
          ]) {
            assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
          }
        }
        assert.equal(seen.length, 7);
        // Every SAP answer skipped: the readable ones answer.
        assert.deepStrictEqual(result.results.map(hitLabel).sort(), [
          'ZGOODP/ZGOODP',
          'ZTCL/ZTCL',
        ]);
      },
    );
  }

  for (const [batch, kind] of [
    ['served', 'level'],
    ['absent', 'level'],
    ['served', 'structure'],
    ['absent', 'structure'],
    ['served', 'source'],
    ['absent', 'source'],
  ] as const) {
    it(
      format(
        "a strategy's throw for a SAP answer is thrown out of the call (%s, at the %s)",
        batch,
        kind,
      ),
      async () => {
        const { strategy } = recordingSap((place) =>
          place.kind === kind ? 'throw' : 'skip',
        );
        assert.notEqual(
          await rejectionOf(
            run(standOn(EVERY, EVERY_REFUSED), batch === 'absent', strategy),
          ),
          undefined,
        );
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        "a strategy's end ends the call, its skip skips, from each place (%s)",
        batch,
      ),
      async () => {
        for (const kind of [
          'mask',
          'package',
          'level',
          'structure',
          'source',
        ] as const) {
          const ending = recordingSap((place) =>
            place.kind === kind ? 'end' : 'skip',
          );
          assert.notEqual(
            await rejectionOf(
              run(
                standOn(EVERY, EVERY_REFUSED),
                batch === 'absent',
                ending.strategy,
              ),
            ),
            undefined,
          );
        }
        const skipping = recordingSap(() => 'skip');
        assert.notEqual(
          await run(
            standOn(EVERY, EVERY_REFUSED),
            batch === 'absent',
            skipping.strategy,
          ),
          undefined,
        );
      },
    );
  }

  for (const [batch, key] of [
    ['served', 'SEARCH ZM*'],
    ['absent', 'SEARCH ZM*'],
    ['served', nodeKey('ZNOPE')],
    ['absent', nodeKey('ZNOPE')],
    ['served', nodeKey('ZKB')],
    ['absent', nodeKey('ZKB')],
    ['served', nodeKey('ZTYP', '1')],
    ['absent', nodeKey('ZTYP', '1')],
    ['served', 'STRUCTURE ZFG'],
    ['absent', 'STRUCTURE ZFG'],
    ['served', 'PROGRAM ZBADP'],
    ['absent', 'PROGRAM ZBADP'],
  ] as const) {
    it(
      format(
        'an answered 401 ends the call, never handed to the strategy (%s, %s)',
        batch,
        key,
      ),
      async () => {
        const { strategy, seen } = recordingSap();
        assert.notEqual(
          await rejectionOf(
            run(
              standOn(EVERY_OK, { refuse: { [key]: 401 } }),
              batch === 'absent',
              strategy,
            ),
          ),
          undefined,
        );
        assert.deepStrictEqual(seen, []);
      },
    );
  }

  it('a failure with no response is thrown, never handed to the strategy (absent)', async () => {
    const { strategy, seen } = recordingSap();
    const fake = standOn(EVERY_OK, {
      throwOn: { 'PROGRAM ZBADP': 'socket hang up' },
    });
    assert.notEqual(await rejectionOf(run(fake, true, strategy)), undefined);
    assert.deepStrictEqual(seen, []);
  });

  describe('what the classification hands over, at a source and a structure (sequential deps)', () => {
    const PROG: PackageContentItem = {
      name: 'ZP',
      type: 'PROG/P',
      packageName: 'ZPKG',
      isPackage: false,
    };
    const GROUP: PackageContentItem = {
      name: 'ZG',
      type: 'FUGR/F',
      packageName: 'ZPKG',
      isPackage: false,
    };
    const refusalError = (status?: number): IAdtError => ({
      message: 'refused',
      origin: status === undefined ? 'refusal' : 'connection',
      ...(status !== undefined
        ? {
            response: {
              status,
              statusText: 'x',
              headers: {},
              data: '',
            },
          }
        : {}),
    });
    type Failing = { thrown: unknown } | { answered: IAdtError };
    const scanWith = async (
      failing: Failing,
      sapAnswers: SapAnswerStrategy,
      at: 'source' | 'structure',
    ) =>
      runSearchSource(
        {
          lineMatch: substringLineMatch,
          sapAnswers,
          fetchPackageContents: async (name) =>
            listing(name, [at === 'source' ? PROG : GROUP]),
          sourceReader: {
            async readSource() {
              if ('thrown' in failing) throw failing.thrown;
              return { ok: false, error: failing.answered };
            },
            async readStructure() {
              if (at === 'source') return { ok: true, value: [] };
              if ('thrown' in failing) throw failing.thrown;
              return { ok: false, error: failing.answered };
            },
          },
          resolvePackages: exactPackages,
        },
        { query: 'marker', packages: ['ZPKG'] },
      );
    // Each case builds its failure afresh, as every SAP answer is a new object.
    const SAP_ANSWERS: Array<[string, () => Failing]> = [
      [
        'an answered 500 of origin connection with a response',
        () => ({ answered: refusalError(500) }),
      ],
      [
        'an answered 404 of origin connection with a response',
        () => ({ answered: refusalError(404) }),
      ],
      [
        'an origin refusal failure without a response',
        () => ({ answered: refusalError() }),
      ],
      [
        'a carried ADT failure with a response',
        () => ({
          thrown: carryingFailure(
            new Error('carried'),
            refusalError(500),
            'read program',
          ),
        }),
      ],
      [
        'a raw transport failure with a response and a status',
        () => ({
          thrown: Object.assign(new Error('raw'), {
            response: { status: 503 },
          }),
        }),
      ],
    ];
    for (const [_name, at, failing] of SAP_ANSWERS.flatMap(
      ([name, failing]) => [
        [name, 'source', failing] as const,
        [name, 'structure', failing] as const,
      ],
    )) {
      it(
        format(
          '%s is handed to the strategy and skipped by the shipped one (at the %s)',
          _name,
          at,
        ),
        async () => {
          const { strategy, seen } = recordingSap();
          await scanWith(failing(), strategy, at);
          assert.deepStrictEqual(
            seen.map((p) => p.kind),
            [at],
          );
          assert.notEqual(
            await scanWith(failing(), skipSapAnswers, at),
            undefined,
          );
        },
      );
    }

    const NEVER: Array<[string, () => unknown]> = [
      ['a TypeError', () => new TypeError('a defect')],
      ['a RangeError', () => new RangeError('a defect')],
      ['a thrown primitive', () => 'a primitive'],
      [
        'a failure with no response and origin connection',
        () =>
          carryingFailure(
            new Error('down'),
            { message: 'down', origin: 'connection' },
            'read program',
          ),
      ],
      [
        'a credential refusal',
        () =>
          new AuthRefusedError(
            authError['credential-refused']({ credential: 'token' }),
            'request',
          ),
      ],
      [
        'an answered 401',
        () =>
          carryingFailure(new Error('401'), refusalError(401), 'read program'),
      ],
    ];
    for (const [_name, at, make] of NEVER.flatMap(([name, thrown]) => [
      [name, 'source', thrown] as const,
      [name, 'structure', thrown] as const,
    ])) {
      it(
        format(
          '%s is never handed to the strategy (at the %s): the call fails with it',
          _name,
          at,
        ),
        async () => {
          const thrown = make();
          const { strategy, seen } = recordingSap();
          const rejected = rejectionOf(scanWith({ thrown }, strategy, at));
          if (typeof thrown === 'string')
            assert.notEqual(await rejected, undefined);
          else assert.equal(await rejected, thrown);
          assert.deepStrictEqual(seen, []);
        },
      );
    }

    it('a thrown primitive leaves the handler as the same primitive', async () => {
      const decided = rejectionOf(
        scanWith({ thrown: 'a primitive' }, skipSapAnswers, 'source'),
      );
      assert.notEqual(await decided, undefined);
      try {
        await scanWith({ thrown: 'a primitive' }, skipSapAnswers, 'source');
      } catch (carried) {
        assert.equal(undecided(carried), 'a primitive');
      }
    });
  });

  describe('envelopes (batched path), through the real client conversion', () => {
    /** The stand, its envelope failing with `error` when a part's key starts with `prefix`. */
    const failingEnvelope = (prefix: string, error: () => never) =>
      standOn(
        EVERY_OK,
        {},
        {
          envelope: (parts) => {
            if (parts.some((p) => keyOf(p.url).startsWith(prefix))) error();
            return undefined as never;
          },
        },
      );
    for (const [_name, prefix, status] of [
      ['a mask-search phase', 'SEARCH ', 500],
      ['a walk-level phase', 'NODE ', 500],
      // Its 500 has the sources read by themselves: batch/searchSource.test.ts.
      ['a structure-and-source phase', 'STRUCTURE ', 503],
    ] as const) {
      it(
        format(
          'any other envelope failure is thrown, never handed to the strategy: %s',
          _name,
        ),
        async () => {
          const { strategy, seen } = recordingSap();
          assert.notEqual(
            await rejectionOf(
              run(
                failingEnvelope(prefix, () => {
                  throw statusError(status, 'Failed');
                }),
                false,
                strategy,
                // Two masks: a mask-search phase of one is no envelope.
                { ...ARGS, packages: [...ARGS.packages, 'ZQ*'] },
              ),
            ),
            undefined,
          );
          assert.deepStrictEqual(seen, []);
        },
      );
    }

    it("a credential refusal as the envelope's error ends the call", async () => {
      const { strategy, seen } = recordingSap();
      assert.notEqual(
        await rejectionOf(
          run(
            failingEnvelope('NODE ', () => {
              throw new AuthRefusedError(
                authError['credential-refused']({ credential: 'token' }),
                'request',
              );
            }),
            false,
            strategy,
          ),
        ),
        undefined,
      );
      assert.deepStrictEqual(seen, []);
    });

    it('an envelope answered with the outer 404 is no failure: the sequential fallback reads the same parts', async () => {
      const { strategy, seen } = recordingSap();
      const fake = standOn(
        EVERY_OK,
        {},
        {
          envelope: () => {
            throw statusError(404, 'Not Found');
          },
        },
      );
      const result = await run(fake, false, strategy);
      assert.equal(fake.envelopes.length, 1);
      assert.ok(fake.directs.length > 0);
      assert.ok(result.results.length > 0);
      assert.deepStrictEqual(seen, []);
    });
  });

  it('the classification lives in one module: no other search-source module reads a credential failure', () => {
    const dir = path.join(
      repositoryRoot(__dirname),
      'src',
      'lib',
      'search-source',
    );
    for (const file of fs.readdirSync(dir)) {
      if (file === 'readFailure.ts') continue;
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      assert.deepStrictEqual(
        {
          file,
          reads:
            text.includes('isCredentialFailure') ||
            text.includes('endsTheCall'),
        },
        { file, reads: false },
      );
    }
  });
});

// ---------------------------------------------------------------------------
// D23b: the handler takes the server's strategies (DO22, DO24)
// ---------------------------------------------------------------------------

describe("D23b: the handler takes the server's strategies (DO22, DO24)", () => {
  const P = [['served'], ['absent']] as const;
  /** The context of a call on `fake`, with the server's strategies set. */
  const withStrategies = (
    fake: Fake,
    absent: boolean,
    fields: Pick<HandlerContext, 'sapAnswerStrategy' | 'lineMatchStrategy'>,
  ): HandlerContext => ({
    ...contextOn(fake, absent ? 'absent' : 'served'),
    ...fields,
  });

  for (const [batch] of P) {
    it(
      format(
        "the context's SAP-answer strategy is asked for a SAP answer and obeyed (%s)",
        batch,
      ),
      async () => {
        const absent = batch === 'absent';
        for (const [decision, failed] of [
          ['skip', false],
          ['end', true],
          ['throw', true],
        ] as const) {
          const asked: string[] = [];
          const result = await searchSourceFull(
            withStrategies(
              standOn(ALL, { refuse: { 'PROGRAM ZPROG': 500 } }),
              absent,
              {
                sapAnswerStrategy: {
                  decide(_failure, place) {
                    asked.push(place.kind);
                    return decision;
                  },
                },
              },
            ),
            { query: 'marker', packages: ['ZALL'] },
          );
          assert.deepStrictEqual(
            { decision, asked },
            { decision, asked: ['source'] },
          );
          assert.equal(isError(result), failed);
        }
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        "the context's line match is used for every source, with all its lines and the call's terms; its capped sets by_object_cap (%s)",
        batch,
      ),
      async () => {
        const seen: Array<{ lines: readonly string[]; input: ScanInput }> = [];
        const result = await searchSourceFull(
          withStrategies(standOn(ALL), batch === 'absent', {
            lineMatchStrategy: {
              match(lines, input) {
                seen.push({ lines, input });
                return {
                  hits: [{ line: 1, snippet: 'chosen' }],
                  capped: lines[0] === 'marker program',
                };
              },
            },
          }),
          {
            query: 'marker',
            query2: 'second',
            exclude: ['dropped'],
            exclude_comments: true,
            packages: ['ZALL'],
          },
        );
        // Program, include, class main and four local includes, interface,
        // two modules, a function include and an include, CDS, BDEF, DDLX, SRVD.
        assert.deepStrictEqual(
          seen.map((s) => s.lines[0]).sort(),
          Object.values(ALL.sources).sort(),
        );
        for (const { input } of seen) {
          assertMatchObject(input, {
            query: 'marker',
            query2: 'second',
            exclude: ['dropped'],
            exclude_comments: true,
          });
        }
        const payload = payloadOf(result);
        assert.equal(payload.results.length, seen.length);
        assert.equal(
          payload.results.every(
            (h: { snippet: string }) => h.snippet === 'chosen',
          ),
          true,
        );
        assert.equal(payload.truncated.by_object_cap, true);
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'without the fields the shipped strategies answer: a SAP answer skipped, the substring match (%s)',
        batch,
      ),
      async () => {
        const result = await searchSourceFull(
          contextOn(
            standOn(ALL, { refuse: { 'PROGRAM ZPROG': 500 } }),
            batch === 'absent' ? 'absent' : 'served',
          ),
          { query: 'MARKER CDS', packages: ['ZALL'] },
        );
        assert.equal(isError(result), false);
        assert.deepStrictEqual(payloadOf(result).results.map(hitLabel), [
          'ZDDL/ZDDL',
        ]);
      },
    );
  }
});

// ---------------------------------------------------------------------------
// D23b: Codex round on 4e — a raw 401, the handler's boundary, an absence
// ---------------------------------------------------------------------------

const P_ALL = [['served'], ['absent']] as const;

describe('D23b: a raw 401 ends the call, never a SAP answer (DO22)', () => {
  /** A raw transport failure carrying SAP's 401: no ADT error, no Error. */
  const raw401 = () => ({ response: { status: 401 } });
  const recording = () => {
    const asked: string[] = [];
    const strategy: SapAnswerStrategy = {
      decide(_failure, place) {
        asked.push(place.kind);
        return 'skip';
      },
    };
    return { strategy, asked };
  };
  const PROG: PackageContentItem = {
    name: 'ZP',
    type: 'PROG/P',
    packageName: 'ZPKG',
    isPackage: false,
  };
  const GROUP: PackageContentItem = { ...PROG, name: 'ZG', type: 'FUGR/F' };

  for (const at of ['source', 'structure'] as const) {
    it(
      format(
        'at a %s read: the call rejects with it and the strategy is never asked',
        at,
      ),
      async () => {
        const { strategy, asked } = recording();
        const thrown = raw401();
        assert.equal(
          await rejectionOf(
            runSearchSource(
              {
                lineMatch: substringLineMatch,
                sapAnswers: strategy,
                fetchPackageContents: async (name) =>
                  listing(name, [at === 'source' ? PROG : GROUP]),
                sourceReader: {
                  async readSource() {
                    throw thrown;
                  },
                  async readStructure() {
                    if (at === 'source') return { ok: true, value: [] };
                    throw thrown;
                  },
                },
                resolvePackages: exactPackages,
              },
              { query: 'marker', packages: ['ZPKG'] },
            ),
          ),
          thrown,
        );
        assert.deepStrictEqual(asked, []);
      },
    );
  }

  it('at a mask search: the call rejects with it and the strategy is never asked', async () => {
    const { strategy, asked } = recording();
    const thrown = raw401();
    assert.equal(
      await rejectionOf(
        resolvePackagePatterns(
          {
            sapAnswers: strategy,
            searchObjects: async () => {
              throw thrown;
            },
          },
          ['Z*'],
        ),
      ),
      thrown,
    );
    assert.deepStrictEqual(asked, []);
  });

  for (const [batch] of P_ALL) {
    it(
      format(
        'at a walk level and as an envelope error (%s): the call ends, the strategy never asked',
        batch,
      ),
      async () => {
        const absent = batch === 'absent';
        const { strategy, asked } = recording();
        const fake = standOn(
          ONE,
          {},
          {
            envelope: (parts) => {
              if (parts.some((p) => keyOf(p.url).startsWith('NODE '))) {
                throw raw401();
              }
              return undefined as never;
            },
            direct: () => {
              throw raw401();
            },
          },
        );
        assert.notEqual(
          await rejectionOf(
            runSearchSourceWithContext(
              contextOn(fake, absent ? 'absent' : 'served'),
              { query: 'marker', packages: ['ZONE'] },
              { lineMatch: substringLineMatch, sapAnswers: strategy },
            ),
          ),
          undefined,
        );
        assert.deepStrictEqual(asked, []);
      },
    );
  }
});

describe("D23b: the handler's boundary: a decided value leaves the handler as it was thrown", () => {
  for (const [_name, value] of [
    ['a primitive', 'a primitive'],
    ['a structured value', { code: 'Z1', detail: [1, 2] }],
  ]) {
    it(
      format('%s thrown inside the scan is answered as itself', _name),
      async () => {
        const result = await searchSourceFull(
          {
            ...contextOn(standOn(ONE), 'absent'),
            lineMatchStrategy: {
              match() {
                throw value;
              },
            },
          },
          { query: 'marker', packages: ['ZONE'] },
        );
        assert.deepStrictEqual(result, return_error(value));
      },
    );
  }
});

describe("D23b: a class's local include that SAP answers 404 is an absence, never a failed read (D23a)", () => {
  for (const [batch] of P_ALL) {
    it(
      format(
        'the SAP-answer strategy is never asked for it; the class is read (%s)',
        batch,
      ),
      async () => {
        const asked: string[] = [];
        const result = await runSearchSourceWithContext(
          contextOn(
            standOn(ALL, {
              refuseWith: {
                'CLASSINCLUDE ZCL/MACROS': {
                  status: 404,
                  body: NOT_FOUND_BODY,
                },
              },
            }),
            batch === 'absent' ? 'absent' : 'served',
          ),
          { query: 'marker', packages: ['ZALL'], object_types: ['CLAS'] },
          {
            lineMatch: substringLineMatch,
            sapAnswers: {
              decide(_failure, place) {
                asked.push(place.kind);
                return 'throw';
              },
            },
          },
        );
        assert.deepStrictEqual(asked, []);
        assert.deepStrictEqual(result.results.map(hitLabel), [
          'ZCL/ZCL',
          'ZCL/definitions',
          'ZCL/implementations',
          'ZCL/testclasses',
        ]);
      },
    );
  }
});

// ---------------------------------------------------------------------------
// D23b: a hit's type is its ADT code where the main type is ambiguous (DO27)
// ---------------------------------------------------------------------------

describe("D23b: a hit's type is its ADT code where the main type is ambiguous (DO27)", () => {
  const GZ = '/sap/bc/adt/functions/groups/zgz';
  /**
   * `ZCODE` holds a program `ZCPROG`, a program include `ZCINCL` and the
   * function group `ZGZ`: its module `Z_GZ_FM` (two hits), its include
   * `LZGZTOP` addressed under the group (two hits), its include `LZGZNOURI`
   * with no address (one hit) and its include `LZGZPROG` addressed under
   * `/programs/includes/` (one hit).
   */
  const CODES: Repository = {
    nodes: {
      [nodeKey('ZCODE')]: {
        types: [
          { type: 'PROG/P', nodeId: '000001' },
          { type: 'PROG/I', nodeId: '000002' },
          { type: 'FUGR/F', nodeId: '000003' },
        ],
      },
      [nodeKey('ZCODE', '1')]: {
        objects: [{ type: 'PROG/P', name: 'ZCPROG' }],
      },
      [nodeKey('ZCODE', '2')]: {
        objects: [{ type: 'PROG/I', name: 'ZCINCL' }],
      },
      [nodeKey('ZCODE', '3')]: { objects: [{ type: 'FUGR/F', name: 'ZGZ' }] },
    },
    sources: {
      'PROGRAM ZCPROG': 'marker program',
      'INCLUDE ZCINCL': 'marker program include',
      'FM Z_GZ_FM': 'marker module 1\nmarker module 2',
      'FINCLUDE ZGZ/LZGZTOP': 'marker top 1\nmarker top 2',
      'FINCLUDE ZGZ/LZGZNOURI': 'marker no address',
      'INCLUDE LZGZPROG': 'marker program-addressed',
    },
    fugrChildren: {
      ZGZ: [
        ['FUGR/FF', 'Z_GZ_FM', `${GZ}/fmodules/z_gz_fm`],
        ['FUGR/I', 'LZGZTOP', `${GZ}/includes/lzgztop`],
        ['FUGR/I', 'LZGZNOURI'],
        ['FUGR/I', 'LZGZPROG', '/sap/bc/adt/programs/includes/lzgzprog'],
      ],
    },
    masks: {},
  };
  const searchCodes = (
    fake: Fake,
    absent: boolean,
    args: Record<string, unknown> = {},
  ) =>
    searchOn(fake, { query: 'marker', packages: ['ZCODE'], ...args }, absent);
  const P = [['served'], ['absent']] as const;
  const firstOf = (results: Array<Record<string, unknown>>, name: string) =>
    results.find((h) => h.object_name === name);

  for (const [batch] of P) {
    it(
      format(
        'a program include hit is PROG/I; a program hit stays PROG (%s)',
        batch,
      ),
      async () => {
        const { results } = payloadOf(
          await searchCodes(standOn(CODES), batch === 'absent'),
        );
        assertMatchObject(firstOf(results, 'ZCINCL'), {
          object_type: 'PROG/I',
          object_name: 'ZCINCL',
        });
        assertMatchObject(firstOf(results, 'ZCPROG'), {
          object_type: 'PROG',
          object_name: 'ZCPROG',
        });
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'a group include addressed under the group is FUGR/I, with function_group_name; one under /programs/includes/ is PROG/I (%s)',
        batch,
      ),
      async () => {
        const { results } = payloadOf(
          await searchCodes(standOn(CODES), batch === 'absent'),
        );
        assert.deepStrictEqual(firstOf(results, 'LZGZTOP'), {
          devclass: 'ZCODE',
          object_type: 'FUGR/I',
          object_name: 'LZGZTOP',
          function_group_name: 'ZGZ',
          line: 1,
          snippet: 'marker top 1',
        });
        assertMatchObject(firstOf(results, 'LZGZPROG'), {
          devclass: 'ZCODE',
          object_type: 'PROG/I',
          object_name: 'LZGZPROG',
        });
        assert.equal(
          firstOf(results, 'LZGZPROG')?.function_group_name,
          undefined,
        );
        // No hit is answered as the group's.
        assert.deepStrictEqual(
          results.filter(
            (h: { object_name: string }) => h.object_name === 'ZGZ',
          ),
          [],
        );
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'a FUGR/I node without objecturi is read by the function include reader, its hit FUGR/I (%s)',
        batch,
      ),
      async () => {
        const fake = standOn(CODES);
        const { results } = payloadOf(
          await searchCodes(fake, batch === 'absent'),
        );
        const reads = sentUrls(fake);
        assert.ok(
          reads.includes(
            '/sap/bc/adt/functions/groups/zgz/includes/lzgznouri/source/main?version=active',
          ),
        );
        assert.equal(
          reads.some((url) => url.includes('/programs/includes/lzgznouri')),
          false,
        );
        assertMatchObject(firstOf(results, 'LZGZNOURI'), {
          object_type: 'FUGR/I',
          function_group_name: 'ZGZ',
        });
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'a group include is counted apart from its group, with its own allowance and capped flag (%s)',
        batch,
      ),
      async () => {
        const absent = batch === 'absent';
        const all = payloadOf(
          await searchCodes(standOn(CODES), absent, {
            object_types: ['FUGR'],
          }),
        );
        // The module and each of the three includes: four objects, each with hits.
        assert.deepStrictEqual(all.scanned, {
          objects: 4,
          sources: 4,
          objects_with_hits: 4,
        });
        const capped = payloadOf(
          await searchCodes(standOn(CODES), absent, {
            object_types: ['FUGR'],
            max_hits_per_object: 1,
          }),
        );
        const counts: Record<string, number> = {};
        for (const h of capped.results as Array<{ object_name: string }>) {
          counts[h.object_name] = (counts[h.object_name] ?? 0) + 1;
        }
        assert.deepStrictEqual(counts, {
          Z_GZ_FM: 1,
          LZGZTOP: 1,
          LZGZNOURI: 1,
          LZGZPROG: 1,
        });
        assert.equal(capped.truncated.by_object_cap, true);
        // Only the include passes its own limit: its flag alone sets the cap.
        const onlyTop = payloadOf(
          await searchCodes(
            standOn({
              ...CODES,
              sources: { ...CODES.sources, 'FM Z_GZ_FM': 'marker module 1' },
            }),
            absent,
            { object_types: ['FUGR'], max_hits_per_object: 1 },
          ),
        );
        assert.equal(onlyTop.truncated.by_object_cap, true);
        const none = payloadOf(
          await searchCodes(
            standOn({
              ...CODES,
              sources: {
                ...CODES.sources,
                'FM Z_GZ_FM': 'marker module 1',
                'FINCLUDE ZGZ/LZGZTOP': 'marker top 1',
              },
            }),
            absent,
            { object_types: ['FUGR'], max_hits_per_object: 1 },
          ),
        );
        assert.equal(none.truncated.by_object_cap, false);
      },
    );
  }

  for (const [batch] of P) {
    it(format("the hit's type per scan type (%s)", batch), async () => {
      const { results } = payloadOf(
        await searchAll(standOn(ALL), batch === 'absent'),
      );
      const types: Record<string, string> = {};
      for (const h of results as Array<{
        object_name: string;
        object_type: string;
      }>) {
        types[h.object_name] = h.object_type;
      }
      assert.deepStrictEqual(types, {
        ZPROG: 'PROG',
        ZINCL: 'PROG/I',
        ZCL: 'CLAS',
        ZIF: 'INTF',
        Z_FM: 'FUGR/FF',
        VIEWPROC_ZFG: 'FUGR/FF',
        LZFGTOP: 'FUGR/I',
        LZFGNOURI: 'FUGR/I',
        ZDDL: 'DDLS',
        ZBDEF: 'BDEF',
        ZDDLX: 'DDLX',
        ZSRVD: 'SRVD',
      });
    });
  }

  it('object_types keeps its family values: no code value is accepted', () => {
    for (const value of ['PROG/I', 'FUGR/I', 'FUGR/FF']) {
      assert.equal(
        TOOL_DEFINITION.inputSchema.safeParse({
          query: 'x',
          packages: ['Z'],
          object_types: [value],
        }).success,
        false,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// D23b: a program include is one object, however many groups list it (DO28)
// ---------------------------------------------------------------------------

describe('D23b: a program include is one object, however many groups list it (DO28)', () => {
  const INC_URI = '/sap/bc/adt/programs/includes/lzshared';
  /**
   * `ZDUPA` holds the function groups `ZGA` and `ZGB`, each with a module of
   * its own (one hit) and both listing the program include `LZSHARED` (two
   * hits) under `/programs/includes/`, and the group `ZGC` with a module
   * (one hit); `ZDUPB` holds `LZSHARED` as its own `PROG/I` node.
   */
  const DUP: Repository = {
    nodes: {
      [nodeKey('ZDUPA')]: { types: [{ type: 'FUGR/F', nodeId: '000001' }] },
      [nodeKey('ZDUPA', '1')]: {
        objects: [
          { type: 'FUGR/F', name: 'ZGA' },
          { type: 'FUGR/F', name: 'ZGB' },
          { type: 'FUGR/F', name: 'ZGC' },
        ],
      },
      [nodeKey('ZDUPB')]: { types: [{ type: 'PROG/I', nodeId: '000001' }] },
      [nodeKey('ZDUPB', '1')]: {
        objects: [{ type: 'PROG/I', name: 'LZSHARED' }],
      },
    },
    sources: {
      'FM Z_GA_FM': 'marker a',
      'FM Z_GB_FM': 'marker b',
      'FM Z_GC_FM': 'marker c',
      'INCLUDE LZSHARED': 'marker shared 1\nmarker shared 2',
    },
    fugrChildren: {
      ZGA: [
        [
          'FUGR/FF',
          'Z_GA_FM',
          '/sap/bc/adt/functions/groups/zga/fmodules/z_ga_fm',
        ],
        ['FUGR/I', 'LZSHARED', INC_URI],
      ],
      ZGB: [
        [
          'FUGR/FF',
          'Z_GB_FM',
          '/sap/bc/adt/functions/groups/zgb/fmodules/z_gb_fm',
        ],
        ['FUGR/I', 'LZSHARED', INC_URI],
      ],
      ZGC: [
        [
          'FUGR/FF',
          'Z_GC_FM',
          '/sap/bc/adt/functions/groups/zgc/fmodules/z_gc_fm',
        ],
      ],
    },
    masks: {},
  };
  const P = [['served'], ['absent']] as const;
  const search = (
    fake: Fake,
    absent: boolean,
    args: Omit<SearchArgs, 'query'>,
  ) => searchOn(fake, { query: 'marker', ...args }, absent);
  /** A hit as the tests read it. */
  interface Hit {
    object_name: string;
    devclass: string;
    line: number;
  }
  const shared = (results: Hit[]) =>
    results.filter((h) => h.object_name === 'LZSHARED');
  const sharedReads = (fake: Fake) =>
    sentUrls(fake).filter((url) => url.startsWith(`${INC_URI}/`));

  for (const [batch] of P) {
    it(
      format(
        'two groups listing one include: its hits once, counted once (%s)',
        batch,
      ),
      async () => {
        const absent = batch === 'absent';
        const fake = standOn(DUP);
        const snippets = payloadOf(
          await search(fake, absent, { packages: ['ZDUPA'] }),
        );
        assert.deepStrictEqual(shared(snippets.results), [
          {
            devclass: 'ZDUPA',
            object_type: 'PROG/I',
            object_name: 'LZSHARED',
            include: 'LZSHARED',
            line: 1,
            snippet: 'marker shared 1',
          },
          {
            devclass: 'ZDUPA',
            object_type: 'PROG/I',
            object_name: 'LZSHARED',
            include: 'LZSHARED',
            line: 2,
            snippet: 'marker shared 2',
          },
        ]);
        // Three modules and the one include.
        assert.deepStrictEqual(snippets.scanned, {
          objects: 4,
          sources: 4,
          objects_with_hits: 4,
        });
        assert.equal(sharedReads(fake).length, 1);
        const objects = payloadOf(
          await search(standOn(DUP), absent, {
            packages: ['ZDUPA'],
            answer: 'objects',
          }),
        );
        assert.deepStrictEqual(shared(objects.results), [
          {
            devclass: 'ZDUPA',
            object_type: 'PROG/I',
            object_name: 'LZSHARED',
            include: 'LZSHARED',
            hits: 2,
          },
        ]);
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        "a package's own PROG/I node also listed by a group: one object, the group's occurrence answers (%s)",
        batch,
      ),
      async () => {
        const fake = standOn(DUP);
        const { results, scanned } = payloadOf(
          await search(fake, batch === 'absent', {
            packages: ['ZDUPA', 'ZDUPB'],
          }),
        );
        assert.deepStrictEqual(
          shared(results).map((h) => `${h.devclass}:${h.line}`),
          ['ZDUPA:1', 'ZDUPA:2'],
        );
        assert.deepStrictEqual(scanned, {
          objects: 4,
          sources: 4,
          objects_with_hits: 4,
        });
        assert.equal(sharedReads(fake).length, 1);
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'one max_hits_per_object allowance across the listings (%s)',
        batch,
      ),
      async () => {
        const { results, truncated, scanned } = payloadOf(
          await search(standOn(DUP), batch === 'absent', {
            packages: ['ZDUPA', 'ZDUPB'],
            max_hits_per_object: 1,
          }),
        );
        assert.deepStrictEqual(
          shared(results).map((h) => `${h.devclass}:${h.line}`),
          ['ZDUPA:1'],
        );
        assert.equal(truncated.by_object_cap, true);
        assert.deepStrictEqual(scanned, {
          objects: 4,
          sources: 4,
          objects_with_hits: 4,
        });
      },
    );
  }

  for (const [batch] of P) {
    it(
      format(
        'a later listing takes no room of max_hits: the hits after it still answer (%s)',
        batch,
      ),
      async () => {
        // Walk order: Z_GA_FM (1), LZSHARED under ZGA (2), Z_GB_FM (1),
        // LZSHARED under ZGB (nothing), Z_GC_FM (1): five hits hold max_hits.
        const { results, truncated } = payloadOf(
          await search(standOn(DUP), batch === 'absent', {
            packages: ['ZDUPA'],
            max_hits: 5,
          }),
        );
        assert.deepStrictEqual(results.map(hitLabel), [
          'LZSHARED/LZSHARED',
          'LZSHARED/LZSHARED',
          'Z_GA_FM@ZGA',
          'Z_GB_FM@ZGB',
          'Z_GC_FM@ZGC',
        ]);
        assert.equal(truncated.by_max_hits, false);
      },
    );
  }

  it('the first occurrence in walk order answers, however the reads finish', async () => {
    const GROUP_A: PackageContentItem = {
      name: 'ZGA',
      type: 'FUGR/F',
      packageName: 'ZPA',
      isPackage: false,
    };
    const GROUP_B: PackageContentItem = {
      ...GROUP_A,
      name: 'ZGB',
      packageName: 'ZPB',
    };
    const events: string[] = [];
    const fake = sourcesFrom(
      { 'INC:LZSHARED': 'marker shared 1\nmarker shared 2' },
      (read) => events.push(`read ${read.name}`),
    );
    // Each group lists the include under `/programs/includes/`.
    const listed = {
      ok: true as const,
      value: [
        {
          objecttype: 'FUGR/I',
          objectname: 'LZSHARED',
          objecturi: INC_URI,
        },
      ],
    };
    // The first group's structure answers only once the second group's
    // include was read and its scan has run on: the later occurrence finishes
    // first.
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reader = readingOnce({
      readSource: (read) => {
        const answer = fake.readSource(read);
        setImmediate(release);
        return answer;
      },
      readStructure: async (group) => {
        if (group === 'ZGA') {
          await gate;
          events.push('structure ZGA');
        } else {
          events.push(`structure ${group}`);
        }
        return listed;
      },
    });
    const result = await runSearchSource(
      {
        lineMatch: substringLineMatch,
        sapAnswers: skipSapAnswers,
        fetchPackageContents: async (name) =>
          listing(name, name === 'ZPA' ? [GROUP_A] : [GROUP_B]),
        sourceReader: reader,
        resolvePackages: exactPackages,
      },
      { query: 'marker', packages: ['ZPA', 'ZPB'], concurrency: 2 },
    );
    // The second group's include was read before the first group's
    // structure answered.
    assert.deepStrictEqual(events, [
      'structure ZGB',
      'read LZSHARED',
      'structure ZGA',
    ]);
    assert.deepStrictEqual(
      result.results.map((h) => `${h.devclass}:${h.object_name}`),
      ['ZPA:LZSHARED', 'ZPA:LZSHARED'],
    );
    assert.deepStrictEqual(result.scanned, {
      objects: 1,
      sources: 1,
      objects_with_hits: 1,
    });
  });

  it('counts a shared include once toward max_hits when the earlier target takes it over', async () => {
    const events: string[] = [];
    async function scan(concurrency: number) {
      let releaseEarlierGroup = () => {};
      const laterMatched = new Promise<void>((resolve) => {
        releaseEarlierGroup = resolve;
      });
      let releaseLaterTail = () => {};
      const earlierTookOver = new Promise<void>((resolve) => {
        releaseLaterTail = resolve;
      });
      const fake = sourcesFrom({
        'INC:LZSHARED': 'marker shared 1\nmarker shared 2',
        'INC:LZTAILA': '',
        'INC:LZTAILB': '',
        'PROG:ZREPORT': 'marker report',
      });
      // The later target finds the shared hits first, then waits on its tail
      // so it cannot schedule the program until the earlier target takes over.
      const reader = readingOnce({
        async readSource(read) {
          if (read.name === 'LZTAILA') releaseLaterTail();
          if (concurrency > 1 && read.name === 'LZTAILB') await earlierTookOver;
          return fake.readSource(read);
        },
        async readStructure(group) {
          if (concurrency > 1 && group === 'ZGA') await laterMatched;
          if (concurrency > 1) events.push(group);
          const tail = group === 'ZGA' ? 'LZTAILA' : 'LZTAILB';
          return {
            ok: true,
            value: [
              {
                objecttype: 'FUGR/I',
                objectname: 'LZSHARED',
                objecturi: INC_URI,
              },
              {
                objecttype: 'FUGR/I',
                objectname: tail,
                objecturi: `/sap/bc/adt/programs/includes/${tail.toLowerCase()}`,
              },
            ],
          };
        },
      });
      return runSearchSource(
        {
          lineMatch: {
            match(lines, input) {
              const answer = substringLineMatch.match(lines, input);
              if (lines[0] === 'marker shared 1') releaseEarlierGroup();
              return answer;
            },
          },
          sapAnswers: skipSapAnswers,
          fetchPackageContents: async (packageName) => {
            const name = packageName === 'ZPA' ? 'ZGA' : 'ZGB';
            const group: PackageContentItem = {
              name,
              type: 'FUGR/F',
              packageName,
              isPackage: false,
            };
            return packageName === 'ZPA'
              ? [group]
              : [group, { ...group, name: 'ZREPORT', type: 'PROG/P' }];
          },
          sourceReader: reader,
          resolvePackages: exactPackages,
        },
        { query: 'marker', packages: ['ZPA', 'ZPB'], concurrency, max_hits: 3 },
      );
    }

    const sequential = await scan(1);
    const parallel = await scan(2);
    assert.deepStrictEqual(events, ['ZGB', 'ZGA']);
    assert.deepStrictEqual(parallel, sequential);
    assert.deepStrictEqual(
      parallel.results.map((hit) => [hit.devclass, hit.object_name]),
      [
        ['ZPA', 'LZSHARED'],
        ['ZPA', 'LZSHARED'],
        ['ZPB', 'ZREPORT'],
      ],
    );
    assert.deepStrictEqual(parallel.truncated, {
      by_object_cap: false,
      by_max_hits: false,
    });
    assert.deepStrictEqual(parallel.scanned, {
      objects: 4,
      sources: 4,
      objects_with_hits: 2,
    });
  });
});

describe('parallel SearchSource hit limits', () => {
  async function scanPrograms(
    concurrency: number,
    programs: Readonly<Record<string, string>>,
  ) {
    const reads: string[] = [];
    const sourceReader = sourcesFrom(
      Object.fromEntries(
        Object.entries(programs).map(([name, source]) => [
          `PROG:${name}`,
          source,
        ]),
      ),
      (read) => reads.push(read.name),
    );
    const result = await runSearchSource(
      {
        lineMatch: substringLineMatch,
        sapAnswers: skipSapAnswers,
        fetchPackageContents: async (packageName) =>
          Object.keys(programs).map((name) => ({
            name,
            type: 'PROG/P',
            packageName,
            isPackage: false,
          })),
        sourceReader,
        resolvePackages: exactPackages,
      },
      {
        query: 'marker',
        packages: ['ZSCAN'],
        concurrency,
        max_hits: 1,
        max_hits_per_object: 2,
      },
    );
    return { result, reads };
  }

  it('ignores an object cap in a later target read in flight beyond max_hits', async () => {
    const programs = { ZA: 'marker', ZB: 'marker\n'.repeat(4) };
    const sequential = await scanPrograms(1, programs);
    const parallel = await scanPrograms(2, programs);
    assert.deepStrictEqual(sequential.reads, ['ZA']);
    assert.deepStrictEqual(parallel.reads, ['ZA', 'ZB']);
    assert.deepStrictEqual(parallel.result.results, sequential.result.results);
    assert.deepStrictEqual(parallel.result.results.map(hitLabel), ['ZA/ZA']);
    assert.deepStrictEqual(
      parallel.result.truncated,
      sequential.result.truncated,
    );
    assert.deepStrictEqual(parallel.result.truncated, {
      by_object_cap: false,
      by_max_hits: true,
    });
  });

  it('reports only the total cap when it cuts an object before its own cap', async () => {
    const { result } = await scanPrograms(1, { ZA: 'marker\n'.repeat(5) });
    assert.deepStrictEqual(result.results.map(hitLabel), ['ZA/ZA']);
    assert.deepStrictEqual(result.truncated, {
      by_object_cap: false,
      by_max_hits: true,
    });
  });

  it('reports unread targets at an exact cap even when they hold no more hits', async () => {
    const programs = { ZA: 'marker', ZB: 'unrelated source' };
    const sequential = await scanPrograms(1, programs);
    const parallel = await scanPrograms(2, programs);
    assert.deepStrictEqual(sequential.reads, ['ZA']);
    assert.deepStrictEqual(parallel.reads, ['ZA', 'ZB']);
    assert.deepStrictEqual(parallel.result.results, sequential.result.results);
    assert.deepStrictEqual(parallel.result.results.map(hitLabel), ['ZA/ZA']);
    assert.deepStrictEqual(sequential.result.truncated, {
      by_object_cap: false,
      by_max_hits: true,
    });
    assert.deepStrictEqual(parallel.result.truncated, {
      by_object_cap: false,
      by_max_hits: false,
    });
  });

  const names = ['ZCL', 'ZA', 'ZB', 'ZC'];
  const items = names.map(
    (name): PackageContentItem => ({
      name,
      type: name === 'ZCL' ? 'CLAS/OC' : 'PROG/P',
      packageName: 'ZSCAN',
      isPackage: false,
    }),
  );
  const sources = {
    'CLAS:ZCL': 'marker main',
    'CLASINC:ZCL/definitions': 'marker definitions\nmarker capped',
    'CLASINC:ZCL/implementations': '',
    'CLASINC:ZCL/macros': '',
    'CLASINC:ZCL/testclasses': '',
    'PROG:ZA': 'marker A1\nmarker A2',
    'PROG:ZB': 'marker B',
    'PROG:ZC': 'marker C',
  };

  async function scan(concurrency: number, max_hits?: number) {
    const started: string[] = [];
    const finished: string[] = [];
    let announceFirst = () => {};
    const firstStarted = new Promise<void>((resolve) => {
      announceFirst = resolve;
    });
    let releaseClass = () => {};
    const classCanFinish = new Promise<void>((resolve) => {
      releaseClass = resolve;
    });
    const reader = sourcesFrom(sources);
    const result = runSearchSource(
      {
        lineMatch: {
          match(lines, input) {
            const answer = substringLineMatch.match(lines, input);
            if (lines[0] === sources['PROG:ZB']) releaseClass();
            return answer;
          },
        },
        sapAnswers: skipSapAnswers,
        fetchPackageContents: async (name) => listing(name, items),
        sourceReader: {
          ...reader,
          async readSource(read) {
            const key = fakeKeyOf(read);
            started.push(key);
            if (key === 'CLAS:ZCL') {
              announceFirst();
              if (concurrency > 1) await classCanFinish;
            }
            const answer = await reader.readSource(read);
            finished.push(key);
            return answer;
          },
        },
        resolvePackages: exactPackages,
      },
      {
        query: 'marker',
        packages: ['ZSCAN'],
        concurrency,
        max_hits,
        max_hits_per_object: 2,
      },
    );
    if (concurrency > 1) {
      await firstStarted;
      // The first read is still pending when the other two start.
      if (started.length < concurrency) releaseClass();
      assert.deepStrictEqual(started, ['CLAS:ZCL', 'PROG:ZA', 'PROG:ZB']);
    }
    return { result: await result, started, finished };
  }

  it('selects the sequential hits when later targets fill the limit first', async () => {
    const sequential = await scan(1, 3);
    const parallel = await scan(3, 3);
    assert.deepStrictEqual(parallel.finished.slice(0, 3), [
      'PROG:ZA',
      'PROG:ZB',
      'CLAS:ZCL',
    ]);
    assert.deepStrictEqual(parallel.result.results, sequential.result.results);
    assert.deepStrictEqual(parallel.result.results.map(hitLabel), [
      'ZA/ZA',
      'ZCL/ZCL',
      'ZCL/definitions',
    ]);
    assert.deepStrictEqual(parallel.result.truncated, {
      by_object_cap: true,
      by_max_hits: true,
    });
    assert.equal(
      parallel.result.truncated.by_max_hits,
      sequential.result.truncated.by_max_hits,
    );
  });

  it('stops starting targets when their shared hits fill the limit and finishes in-flight targets', async () => {
    const { started, finished, result } = await scan(3, 3);
    assert.equal(started.includes('PROG:ZC'), false);
    assert.deepStrictEqual([...finished].sort(), [...started].sort());
    assert.ok(finished.includes('CLASINC:ZCL/testclasses'));
    assert.deepStrictEqual(result.scanned, {
      objects: 3,
      sources: 7,
      objects_with_hits: 3,
    });
  });

  it('reads all targets without a total limit or when the limit is exactly the total', async () => {
    const sequential = await scan(1);
    const unlimited = await scan(3);
    assert.deepStrictEqual(unlimited.result, sequential.result);
    assert.deepStrictEqual(
      [...unlimited.finished].sort(),
      [...Object.keys(sources)].sort(),
    );

    const exact = await scan(3, 6);
    assert.deepStrictEqual(exact.result, {
      ...sequential.result,
      truncated: { by_object_cap: true, by_max_hits: false },
    });
  });
});
