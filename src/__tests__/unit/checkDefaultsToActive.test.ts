import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { format } from 'node:util';
import { handleHandlerTest } from '../../../compact-readonly-entries/src/handlers/handleHandlerTest';
import { handleCheckBehaviorDefinition as bdefHigh } from '../../handlers/behavior_definition/high/handleCheckBehaviorDefinition';
import { handleCheckBehaviorDefinition as bdefLow } from '../../handlers/behavior_definition/low/handleCheckBehaviorDefinition';
import { handleCheckClass as clasHigh } from '../../handlers/class/high/handleCheckClass';
import { handleCheckClass as clasLow } from '../../handlers/class/low/handleCheckClass';
import { handleCheckObject as objectLow } from '../../handlers/common/low/handleCheckObject';
import { handleCheckDataElement as dtelHigh } from '../../handlers/data_element/high/handleCheckDataElement';
import { handleCheckDataElement as dtelLow } from '../../handlers/data_element/low/handleCheckDataElement';
import { handleCheckDdl as ddlHigh } from '../../handlers/ddl/high/handleCheckDdl';
import { handleCheckDdl as ddlLow } from '../../handlers/ddl/low/handleCheckDdl';
import { handleCheckMetadataExtension as ddlxHigh } from '../../handlers/ddlx/high/handleCheckMetadataExtension';
import { handleCheckMetadataExtension as ddlxLow } from '../../handlers/ddlx/low/handleCheckMetadataExtension';
import { handleCheckDomain as domaHigh } from '../../handlers/domain/high/handleCheckDomain';
import { handleCheckDomain as domaLow } from '../../handlers/domain/low/handleCheckDomain';
import { handleCheckFunctionGroup as fugrHigh } from '../../handlers/function/high/handleCheckFunctionGroup';
import { handleCheckFunctionModule as fmodHigh } from '../../handlers/function/high/handleCheckFunctionModule';
import { handleCheckFunctionGroup as fugrLow } from '../../handlers/function/low/handleCheckFunctionGroup';
import { handleCheckFunctionModule as fmodLow } from '../../handlers/function/low/handleCheckFunctionModule';
import { handleCheckInterface as intfHigh } from '../../handlers/interface/high/handleCheckInterface';
import { handleCheckInterface as intfLow } from '../../handlers/interface/low/handleCheckInterface';
import { handleCheckPackage as devcHigh } from '../../handlers/package/high/handleCheckPackage';
import { handleCheckPackage as devcLow } from '../../handlers/package/low/handleCheckPackage';
import { handleCheckProgram as progHigh } from '../../handlers/program/high/handleCheckProgram';
import { handleCheckProgram as progLow } from '../../handlers/program/low/handleCheckProgram';
import { handleCheckStructure as strucHigh } from '../../handlers/structure/high/handleCheckStructure';
import { handleCheckStructure as strucLow } from '../../handlers/structure/low/handleCheckStructure';
import { handleCheckTable as tablHigh } from '../../handlers/table/high/handleCheckTable';
import { handleCheckTable as tablLow } from '../../handlers/table/low/handleCheckTable';
import * as clients from '../../lib/clients';
import { parseStructure } from '../../lib/strategies/reading';
import { corpusBody } from '../helpers/adtCorpus';
import {
  fakeClientOf,
  okResponse,
  reading,
  refusedResponse,
} from '../helpers/fakeClient';
import { readsModuleIn } from '../helpers/functionModuleMetadata';
import { stateSystemKind } from '../helpers/systemKind';

// The declared variant the boundary checks a type argument against.
stateSystemKind('onprem');
mock.method(clients, 'createAdtClient', () => fakeClient);

/**
 * #181: a check names the version it runs on, and without `version` that is
 * the active one. adt-clients reads `status === 'active' ? 'active' :
 * 'inactive'`, so a missing status checked the inactive version, and a sound
 * object with no inactive version reported syntax errors that were not there.
 *
 * #498: a program has an inactive version only when its metadata says so, so
 * `version: 'inactive'` reads the program's metadata once and checks the
 * inactive version only when `adtcore:version="inactive"` is on the root
 * `program:abapProgram`; a function group is always checked in its active
 * version, whatever `version` asks. Every answer names the version actually
 * checked in `version`.
 */

const DOCUMENT = corpusBody('check-ddlx-active-version--01-checkrun');

let fakeClient: any;

const context = { connection: {} as any, logger: undefined };

/** A program's metadata document, active unless `inactive` says otherwise. */
const programMetadata = (inactive: boolean) =>
  `<program:abapProgram xmlns:program="http://www.sap.com/adt/programs/programs" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZP"${inactive ? ' adtcore:version="inactive"' : ''}/>`;

const documentReader = (document: string) => async () =>
  okResponse(reading(parseStructure(document), document, 200));

/** Records the version each check names; the metadata read is replaceable. */
const asking = (
  asked: unknown[],
  readMetadata: (...args: never[]) => unknown = readsModuleIn('ZG', 'ZFM'),
) => {
  const check = async (_config: unknown, version: unknown) => {
    asked.push(version);
    return okResponse(reading(parseStructure(DOCUMENT), DOCUMENT, 200));
  };
  // A function module's metadata names the group the cases give (#2).
  return fakeClientOf({ check, readMetadata });
};

/** Counts metadata reads, answering `readMetadata`. */
const countingMetadata = (answer: () => unknown) => {
  let reads = 0;
  const readMetadata = async () => {
    reads += 1;
    return answer();
  };
  return {
    readMetadata,
    get reads() {
      return reads;
    },
  };
};

const payloadOf = (result: any) => JSON.parse(result.content[0].text);

type Handler = (context: any, args: any) => Promise<any>;
const cases: Array<[string, Handler, Record<string, unknown>]> = [
  ['CheckInterfaceLow', intfLow, { interface_name: 'ZIF' }],
  ['CheckInterface', intfHigh, { interface_name: 'ZIF' }],
  ['CheckBehaviorDefinitionLow', bdefLow, { name: 'ZB' }],
  ['CheckBehaviorDefinition', bdefHigh, { name: 'ZB' }],
  ['CheckDomainLow', domaLow, { domain_name: 'ZD' }],
  ['CheckDomain', domaHigh, { domain_name: 'ZD' }],
  ['CheckDataElementLow', dtelLow, { data_element_name: 'ZE' }],
  ['CheckDataElement', dtelHigh, { data_element_name: 'ZE' }],
  ['CheckDdlLow', ddlLow, { ddl_name: 'ZV' }],
  ['CheckDdl', ddlHigh, { ddl_name: 'ZV' }],
  ['CheckStructureLow', strucLow, { structure_name: 'ZS' }],
  ['CheckStructure', strucHigh, { structure_name: 'ZS' }],
  ['CheckTableLow', tablLow, { table_name: 'ZT' }],
  ['CheckTable', tablHigh, { table_name: 'ZT' }],
  ['CheckClassLow', clasLow, { class_name: 'ZCL' }],
  ['CheckClass', clasHigh, { class_name: 'ZCL' }],
  [
    'CheckFunctionModuleLow',
    fmodLow,
    { function_group_name: 'ZG', function_module_name: 'ZFM' },
  ],
  [
    'CheckFunctionModule',
    fmodHigh,
    { function_group_name: 'ZG', function_module_name: 'ZFM' },
  ],
  ['CheckMetadataExtensionLow', ddlxLow, { name: 'ZX' }],
  ['CheckMetadataExtension', ddlxHigh, { name: 'ZX' }],
  ['CheckObjectLow', objectLow, { object_name: 'ZCL', object_type: 'class' }],
];

for (const [_name, handler, base] of cases) {
  describe(format('%s', _name), () => {
    it('checks the active version when no version is given', async () => {
      const asked: unknown[] = [];
      fakeClient = asking(asked);
      await handler(context, base);
      assert.deepStrictEqual(asked, ['active']);
    });

    it('checks the inactive version when version is inactive', async () => {
      const asked: unknown[] = [];
      fakeClient = asking(asked);
      await handler(context, { ...base, version: 'inactive' });
      assert.deepStrictEqual(asked, ['inactive']);
    });
  });
}

const PROGRAM_CASES: Array<[string, Handler, Record<string, unknown>]> = [
  ['CheckProgramLow', progLow, { program_name: 'ZP' }],
  ['CheckProgram', progHigh, { program_name: 'ZP' }],
  [
    'CheckObjectLow (program)',
    objectLow,
    { object_type: 'program', object_name: 'ZP' },
  ],
];

for (const [_name, handler, base] of PROGRAM_CASES) {
  describe(format('%s (#498)', _name), () => {
    it('checks active without reading metadata when version is omitted', async () => {
      const asked: unknown[] = [];
      const metadata = countingMetadata(documentReader(programMetadata(false)));
      fakeClient = asking(asked, metadata.readMetadata as any);
      const result = await handler(context, base);
      assert.deepStrictEqual(asked, ['active']);
      assert.equal(metadata.reads, 0);
      assert.equal(payloadOf(result).version, 'active');
    });

    it('checks active with inactive includes when the program has no inactive version', async () => {
      const asked: unknown[] = [];
      const metadata = countingMetadata(documentReader(programMetadata(false)));
      fakeClient = asking(asked, metadata.readMetadata as any);
      const result = await handler(context, { ...base, version: 'inactive' });
      assert.deepStrictEqual(asked, ['active']);
      assert.equal(metadata.reads, 1);
      assert.equal(payloadOf(result).version, 'active');
    });

    it('checks inactive when the metadata names an inactive version', async () => {
      const asked: unknown[] = [];
      const metadata = countingMetadata(documentReader(programMetadata(true)));
      fakeClient = asking(asked, metadata.readMetadata as any);
      const result = await handler(context, { ...base, version: 'inactive' });
      assert.deepStrictEqual(asked, ['inactive']);
      assert.equal(metadata.reads, 1);
      assert.equal(payloadOf(result).version, 'inactive');
    });

    it('answers the failed metadata read with its step and sends no check', async () => {
      const asked: unknown[] = [];
      const metadata = countingMetadata(() => refusedResponse('denied'));
      fakeClient = asking(asked, metadata.readMetadata as any);
      const result = await handler(context, { ...base, version: 'inactive' });
      assert.deepStrictEqual(asked, []);
      assert.equal(result.isError, true);
      const payload = payloadOf(result);
      assert.equal(payload.step, 'read program metadata');
      assert.equal(Object.hasOwn(payload, 'version'), false);
    });
  });
}

const FUNCTION_GROUP_CASES: Array<[string, Handler, Record<string, unknown>]> =
  [
    ['CheckFunctionGroupLow', fugrLow, { function_group_name: 'ZG' }],
    ['CheckFunctionGroup', fugrHigh, { function_group_name: 'ZG' }],
    [
      'CheckObjectLow (function_group)',
      objectLow,
      { object_type: 'function_group', object_name: 'ZG' },
    ],
  ];

for (const [_name, handler, base] of FUNCTION_GROUP_CASES) {
  describe(format('%s (#498)', _name), () => {
    for (const version of [undefined, 'active', 'inactive'] as const) {
      it(
        format(
          'checks active and answers version active for version %s',
          version,
        ),
        async () => {
          const asked: unknown[] = [];
          const metadata = countingMetadata(
            documentReader(programMetadata(false)),
          );
          fakeClient = asking(asked, metadata.readMetadata as any);
          const result = await handler(context, {
            ...base,
            ...(version === undefined ? {} : { version }),
          });
          assert.deepStrictEqual(asked, ['active']);
          assert.equal(metadata.reads, 0);
          assert.equal(payloadOf(result).version, 'active');
        },
      );
    }
  });
}

describe('HandlerTest syntax (#498)', () => {
  it('checks a program inactive only when its metadata names an inactive version', async () => {
    const asked: unknown[] = [];
    const metadata = countingMetadata(documentReader(programMetadata(true)));
    fakeClient = asking(asked, metadata.readMetadata as any);
    const result = await handleHandlerTest(context as any, {
      action: 'syntax',
      object_type: 'PROGRAM',
      object_name: 'ZP',
      version: 'inactive',
    });
    assert.deepStrictEqual(asked, ['inactive']);
    assert.equal(metadata.reads, 1);
    assert.equal(payloadOf(result).version, 'inactive');
  });

  it('checks a program active when its metadata has no inactive version', async () => {
    const asked: unknown[] = [];
    const metadata = countingMetadata(documentReader(programMetadata(false)));
    fakeClient = asking(asked, metadata.readMetadata as any);
    const result = await handleHandlerTest(context as any, {
      action: 'syntax',
      object_type: 'PROGRAM',
      object_name: 'ZP',
      version: 'inactive',
    });
    assert.deepStrictEqual(asked, ['active']);
    assert.equal(payloadOf(result).version, 'active');
  });

  it('checks a function group active whatever version asks', async () => {
    const asked: unknown[] = [];
    const metadata = countingMetadata(documentReader(programMetadata(false)));
    fakeClient = asking(asked, metadata.readMetadata as any);
    const result = await handleHandlerTest(context as any, {
      action: 'syntax',
      object_type: 'FUNCTION_GROUP',
      object_name: 'ZG',
      version: 'inactive',
    });
    assert.deepStrictEqual(asked, ['active']);
    assert.equal(metadata.reads, 0);
    assert.equal(payloadOf(result).version, 'active');
  });
});

describe('CheckPackage', () => {
  for (const [_n, handler] of [
    ['CheckPackageLow', devcLow],
    ['CheckPackage', devcHigh],
  ] as Array<[string, Handler]>) {
    it(format('%s checks the active version', _n), async () => {
      const asked: unknown[] = [];
      fakeClient = asking(asked);
      await handler(context, { package_name: 'ZPKG' });
      assert.deepStrictEqual(asked, ['active']);
    });
  }
});
