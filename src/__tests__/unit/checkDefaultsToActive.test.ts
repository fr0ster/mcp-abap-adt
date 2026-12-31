import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { format } from 'node:util';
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
import { fakeClientOf, okResponse, reading } from '../helpers/fakeClient';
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
 * A program and a function group are the exception (#498): several parts, each
 * active or inactive on its own, so without `version` none is named and SAP
 * takes each part as the caller has it.
 */

const DOCUMENT = corpusBody('check-ddlx-active-version--01-checkrun');

/** What a check that names no version is recorded as. */
const NO_VERSION = 'no version';

let fakeClient: any;

const context = { connection: {} as any, logger: undefined };

const asking = (asked: unknown[]) => {
  const check = async (_config: unknown, version: unknown) => {
    asked.push(version);
    return okResponse(reading(parseStructure(DOCUMENT), DOCUMENT, 200));
  };
  // A program or a function group not asked for `active`: no version (#498).
  const checkWorkingArea = async () => {
    asked.push(NO_VERSION);
    return okResponse(reading(parseStructure(DOCUMENT), DOCUMENT, 200));
  };
  // A function module's metadata names the group the cases give (#2).
  return fakeClientOf({
    check,
    checkWorkingArea,
    readMetadata: readsModuleIn('ZG', 'ZFM'),
  });
};

type Handler = (context: any, args: any) => Promise<any>;
const cases: Array<[string, Handler, Record<string, unknown>]> = [
  ['CheckProgramLow', progLow, { program_name: 'ZP' }],
  ['CheckProgram', progHigh, { program_name: 'ZP' }],
  ['CheckFunctionGroupLow', fugrLow, { function_group_name: 'ZG' }],
  ['CheckFunctionGroup', fugrHigh, { function_group_name: 'ZG' }],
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
  [
    'CheckObjectLow program',
    objectLow,
    { object_name: 'ZP', object_type: 'program' },
  ],
  [
    'CheckObjectLow function_group',
    objectLow,
    { object_name: 'ZG', object_type: 'function_group' },
  ],
];

/** The cases of an object made of several, each active or inactive (#498). */
const OF_SEVERAL_OBJECTS: ReadonlySet<string> = new Set([
  'CheckProgramLow',
  'CheckProgram',
  'CheckFunctionGroupLow',
  'CheckFunctionGroup',
  'CheckObjectLow program',
  'CheckObjectLow function_group',
]);

for (const [_name, handler, base] of cases) {
  describe(format('%s', _name), () => {
    const byDefault = OF_SEVERAL_OBJECTS.has(_name) ? NO_VERSION : 'active';
    it(format('checks %s when no version is given', byDefault), async () => {
      const asked: unknown[] = [];
      fakeClient = asking(asked);
      await handler(context, base);
      assert.deepStrictEqual(asked, [byDefault]);
    });

    it('checks the active version when it is asked for', async () => {
      const asked: unknown[] = [];
      fakeClient = asking(asked);
      await handler(context, { ...base, version: 'active' });
      assert.deepStrictEqual(asked, ['active']);
    });

    const inactive = OF_SEVERAL_OBJECTS.has(_name) ? NO_VERSION : 'inactive';
    it(format('checks %s when version is inactive', inactive), async () => {
      const asked: unknown[] = [];
      fakeClient = asking(asked);
      await handler(context, { ...base, version: 'inactive' });
      assert.deepStrictEqual(asked, [inactive]);
    });
  });
}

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
