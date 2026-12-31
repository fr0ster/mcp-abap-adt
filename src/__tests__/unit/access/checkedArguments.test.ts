/**
 * Which tools the call-time checks read, and what they read (spec §3.3,
 * Appendix B): over the full and compact sets as registered (data tools
 * served), the tools with a package or request argument that the `-ro` twins
 * do not serve; the tables of the two table reads; what a call's arguments
 * make of them.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { compactToolSet } from '../../../../compact/src/launcher';
import {
  accessCallOf,
  type CheckedArguments,
  checkedArgumentsOf,
  isPackageCreate,
} from '../../../lib/access/checkedArguments';
import { COMPACT_MODIFY_TOOL_NAMES } from '../../../lib/access/compactModifyTools';
import {
  COMPACT_READ_ONLY_TOOL_NAMES,
  readsByAction,
} from '../../../lib/access/compactReadOnlyTools';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import {
  fullToolSet,
  readOnlyToolNames,
  type ServedTransport,
  type ToolSet,
} from '../../../lib/toolSet';
import {
  compactReadOnlyToolSet as compactRoSet,
  coreReadOnlyToolSet as coreRoSet,
} from '../../helpers/readOnlySets';

const TRANSPORTS: readonly ServedTransport[] = ['stdio', 'http'];

/** Every entry `set` serves on any transport, the data tools included, by name. */
function entriesOf(set: ToolSet): ReadonlyMap<string, HandlerEntry> {
  const out = new Map<string, HandlerEntry>();
  for (const transport of TRANSPORTS) {
    for (const group of set.groups(noConnectionContext(), transport, {
      dataTools: true,
    })) {
      for (const entry of group.getHandlers()) {
        out.set(entry.toolDefinition.name, entry);
      }
    }
  }
  return out;
}

const READ_ONLY: ReadonlySet<string> = new Set([
  ...entriesOf(coreRoSet).keys(),
  ...entriesOf(compactRoSet).keys(),
]);

/** Tool → the package and request arguments checked on it. */
function checkedOf(set: ToolSet): Map<string, CheckedArguments> {
  const out = new Map<string, CheckedArguments>();
  for (const [name, entry] of entriesOf(set)) {
    const checked = checkedArgumentsOf(
      entry.toolDefinition,
      readOnlyToolNames(),
    );
    if (checked !== undefined && argumentsOf(checked).length > 0) {
      out.set(name, checked);
    }
  }
  return out;
}

/** Appendix B, by the arguments each tool declares. */
const FULL: ReadonlyArray<readonly [readonly string[], readonly string[]]> = [
  [
    [
      'UpdateTableType',
      'UpdateTableSettings',
      'UpdateTextElements',
      'DeleteDomain',
      'DeleteTableType',
      'UpdateMessageClass',
      'DeleteMessageClass',
      'CreateMessageClassMessage',
      'UpdateMessageClassMessage',
      'DeleteMessageClassMessage',
      'DeleteDataElement',
      'UpdateTable',
      'DeleteTable',
      'UpdateStructure',
      'DeleteStructure',
      'UpdateDdl',
      'DeleteDdl',
      'UpdateServiceDefinition',
      'DeleteServiceDefinition',
      'DeleteServiceBinding',
      'UpdateClass',
      'DeleteClass',
      'CreateUnitTest',
      'UpdateUnitTest',
      'DeleteUnitTest',
      'UpdateCdsUnitTest',
      'DeleteCdsUnitTest',
      'CreateProgramUnitTest',
      'UpdateProgramUnitTest',
      'CreateFunctionGroupUnitTest',
      'UpdateFunctionGroupUnitTest',
      'UpdateLocalTestClass',
      'DeleteLocalTestClass',
      'UpdateLocalTypes',
      'DeleteLocalTypes',
      'UpdateLocalDefinitions',
      'DeleteLocalDefinitions',
      'UpdateLocalMacros',
      'DeleteLocalMacros',
      'UpdateInclude',
      'UpdateIncludeMetadata',
      'UpdateSourcePart',
      'DeleteInclude',
      'UpdateTypeGroup',
      'DeleteTypeGroup',
      'UpdateAdobeForm',
      'DeleteAdobeForm',
      'UpdateCheckVariant',
      'DeleteCheckVariant',
      'UpdateProgram',
      'DeleteProgram',
      'UpdateInterface',
      'DeleteInterface',
      'UpdateFunctionGroup',
      'DeleteFunctionGroup',
      'CreateFunctionModule',
      'UpdateFunctionModule',
      'DeleteFunctionModule',
      'CreateFunctionInclude',
      'UpdateFunctionInclude',
      'DeleteFunctionInclude',
      'UpdateBehaviorDefinition',
      'DeleteBehaviorDefinition',
      'UpdateBehaviorImplementation',
      'DeleteBehaviorImplementation',
      'UpdateMetadataExtension',
      'DeleteMetadataExtension',
    ],
    ['transport_request'],
  ],
  [
    [
      'UpdatePackage',
      'DeletePackage',
      'CreateDomain',
      'CreateTableType',
      'UpdateDomain',
      'CreateMessageClass',
      'CreateDataElement',
      'UpdateDataElement',
      'CreateTable',
      'CreateStructure',
      'CreateDdl',
      'CreateServiceDefinition',
      'CreateServiceBinding',
      'CreateClass',
      'CreateCdsUnitTest',
      'CreateInclude',
      'CreateTypeGroup',
      'CreateAdobeForm',
      'CreateCheckVariant',
      'CreateProgram',
      'CreateInterface',
      'CreateFunctionGroup',
      'CreateBehaviorDefinition',
      'CreateBehaviorImplementation',
      'CreateMetadataExtension',
    ],
    ['package_name', 'transport_request'],
  ],
  [['CreatePackage'], ['package_name', 'super_package', 'transport_request']],
  [
    ['CreateTransportTask', 'SortAndCompressTransportTask'],
    ['transport_number'],
  ],
  [
    ['AddTransportObject', 'RemoveTransportObject'],
    ['object_name', 'transport_number'],
  ],
  [
    ['MoveTransportObjects'],
    ['objects[].object_name', 'transport_number', 'target_number'],
  ],
  [['RunAbapUnit'], ['target.name']],
  [['ActivateObjects'], ['objects[].name']],
];

const COMPACT: ReadonlyArray<readonly [string, readonly string[]]> = [
  // HandlerWrite: create's, update's and delete's package and request,
  // lock's package object (`object_name`, PACKAGE) and activate's entries
  // and single form (`object_name` again).
  [
    'HandlerWrite',
    [
      'object_name',
      'object_name',
      'objects[].name',
      'package_name',
      'super_package',
      'transport_request',
    ],
  ],
  [
    'HandlerTransport',
    [
      'object_name',
      'objects[].object_name',
      'transport_number',
      'target_number',
    ],
  ],
  ['HandlerRun', ['target.name']],
];

const argumentsOf = (checked: CheckedArguments): string[] =>
  [
    ...checked.packages,
    ...(checked.packageTarget === undefined
      ? []
      : [`${checked.packageTarget}.name`]),
    ...checked.requests,
    ...(checked.packageObject === undefined ? [] : [checked.packageObject]),
    ...(checked.activation === undefined ? [] : ['objects[].name']),
    ...(checked.activation?.single === true ? ['object_name'] : []),
    ...(checked.transportEntries === 'list' ||
    checked.transportEntries === 'both'
      ? ['objects[].object_name']
      : []),
    ...(checked.transportEntries === 'object' ||
    checked.transportEntries === 'both'
      ? ['object_name']
      : []),
  ].sort();

describe('the checked package and request arguments', () => {
  it('the full set checks exactly the tools of Appendix B', () => {
    const expected = new Map<string, string[]>();
    for (const [tools, args] of FULL) {
      for (const tool of tools) expected.set(tool, [...args].sort());
    }
    const actual = checkedOf(fullToolSet);
    assert.deepEqual(
      Object.fromEntries(
        [...actual]
          .map(([tool, checked]) => [tool, argumentsOf(checked)] as const)
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
      Object.fromEntries([...expected].sort(([a], [b]) => a.localeCompare(b))),
    );
  });

  it('the compact set checks exactly the tools of Appendix B', () => {
    const actual = checkedOf(compactToolSet);
    assert.deepEqual(
      Object.fromEntries(
        [...actual]
          .map(([tool, checked]) => [tool, argumentsOf(checked)] as const)
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
      Object.fromEntries(
        COMPACT.map(([tool, args]) => [tool, [...args].sort()] as const).sort(
          ([a], [b]) => a.localeCompare(b),
        ),
      ),
    );
  });

  it('checks no read the -ro twins serve', () => {
    const full = checkedOf(fullToolSet);
    const compact = checkedOf(compactToolSet);
    for (const tool of ['GetPackage', 'GetTransport', 'HandlerRead']) {
      assert.equal(full.has(tool) || compact.has(tool), false, tool);
    }
  });

  it('never checks an argument that names no package or request', () => {
    const never = [
      'package_type',
      'transport_layer',
      'transport_type',
      'task_type',
      'include_subpackages',
      'include_tasks',
      'packages',
      'package_names',
    ];
    for (const set of [fullToolSet, compactToolSet]) {
      for (const [tool, checked] of checkedOf(set)) {
        for (const argument of argumentsOf(checked)) {
          assert.equal(never.includes(argument), false, `${tool}.${argument}`);
        }
      }
    }
  });
});

describe('the checked tables', () => {
  it('GetTableContents by table_name, HandlerGetData by object_name, and no other tool', () => {
    const tables = new Map<string, string>();
    for (const set of [fullToolSet, compactToolSet]) {
      for (const [name, entry] of entriesOf(set)) {
        const table = checkedArgumentsOf(
          entry.toolDefinition,
          readOnlyToolNames(),
        )?.table;
        if (table !== undefined) tables.set(name, table);
      }
    }
    assert.deepEqual(Object.fromEntries(tables), {
      GetTableContents: 'table_name',
      HandlerGetData: 'object_name',
    });
  });
});

describe('the checked SQL queries (#443)', () => {
  it('GetSqlQuery and HandlerGetData by sql_query, and no other tool', () => {
    const queries = new Map<string, string>();
    for (const set of [fullToolSet, compactToolSet]) {
      for (const [name, entry] of entriesOf(set)) {
        const sql = checkedArgumentsOf(
          entry.toolDefinition,
          readOnlyToolNames(),
        )?.sql;
        if (sql !== undefined) queries.set(name, sql);
      }
    }
    assert.deepEqual(Object.fromEntries(queries), {
      GetSqlQuery: 'sql_query',
      HandlerGetData: 'sql_query',
    });
  });

  it('names the query trimmed and as written, never upper-cased; a blank one not at all', () => {
    const checked: CheckedArguments = {
      packages: [],
      packageTarget: undefined,
      requests: [],
      table: 'object_name',
      sql: 'sql_query',
      fixedTables: [],
      typeTables: undefined,
      dispatch: undefined,
      packageObject: undefined,
      activation: undefined,
      transportEntries: undefined,
      readActions: [],
    };
    assert.deepEqual(
      accessCallOf('HandlerGetData', checked, {
        sql_query: ' select * from mara ',
      })?.queries,
      [{ argument: 'sql_query', value: 'select * from mara' }],
    );
    assert.equal(
      accessCallOf('HandlerGetData', checked, { sql_query: '  ' }),
      undefined,
    );
    assert.deepEqual(
      accessCallOf('HandlerGetData', checked, {
        sql_query: ' ',
        object_name: 'mara',
      }),
      {
        tool: 'HandlerGetData',
        dispatch: undefined,
        packages: [],
        requests: [],
        tables: [{ argument: 'object_name', value: 'MARA' }],
        queries: [],
        packageCreate: false,
      },
    );

    // Both stated: the query is what HandlerGetData reads, so its tables are
    // checked and object_name, left unread, is not named.
    assert.deepEqual(
      accessCallOf('HandlerGetData', checked, {
        sql_query: 'SELECT * FROM mara',
        object_name: 'marc',
      }),
      {
        tool: 'HandlerGetData',
        dispatch: undefined,
        packages: [],
        requests: [],
        tables: [],
        queries: [{ argument: 'sql_query', value: 'SELECT * FROM mara' }],
        packageCreate: false,
      },
    );
  });
});

describe('isPackageCreate', () => {
  it("is true for exactly CreatePackage and HandlerWrite's create with PACKAGE", () => {
    assert.equal(isPackageCreate('CreatePackage', {}), true);
    assert.equal(
      isPackageCreate('HandlerWrite', {
        action: 'create',
        object_type: 'PACKAGE',
      }),
      true,
    );
    assert.equal(
      isPackageCreate('HandlerWrite', {
        action: 'create',
        object_type: 'package',
      }),
      true,
    );
    assert.equal(isPackageCreate('CheckPackage', {}), false);
    assert.equal(
      isPackageCreate('HandlerWrite', {
        action: 'validate',
        object_type: 'PACKAGE',
      }),
      false,
    );
    assert.equal(
      isPackageCreate('HandlerWrite', {
        action: 'create',
        object_type: 'CLASS',
      }),
      false,
    );
  });
});

describe('accessCallOf', () => {
  const checked: CheckedArguments = {
    packages: ['package_name', 'super_package'],
    packageTarget: undefined,
    requests: ['transport_request'],
    table: undefined,
    sql: undefined,
    fixedTables: [],
    typeTables: undefined,
    dispatch: 'object_type',
    packageObject: undefined,
    activation: undefined,
    transportEntries: undefined,
    readActions: [],
  };
  const lock: CheckedArguments = {
    packages: ['super_package'],
    packageTarget: undefined,
    requests: [],
    table: undefined,
    sql: undefined,
    fixedTables: [],
    typeTables: undefined,
    dispatch: 'object_type',
    packageObject: 'object_name',
    activation: undefined,
    transportEntries: undefined,
    readActions: [],
  };

  it('names a package lock by its object_name, and its super_package nowhere', () => {
    for (const args of [
      { object_type: 'PACKAGE', object_name: 'zfoo' },
      { object_type: 'package', object_name: 'zfoo', super_package: 'ZROOT' },
    ]) {
      assert.deepEqual(accessCallOf('HandlerWrite', lock, args)?.packages, [
        { argument: 'object_name', value: 'ZFOO' },
      ]);
    }
  });

  it('names nothing for a lock of an object that is not a package', () => {
    assert.equal(
      accessCallOf('HandlerWrite', lock, {
        object_type: 'CLASS',
        object_name: 'ZCL_FOO',
      }),
      undefined,
    );
  });

  it('names a super_package only on a package create', () => {
    assert.deepEqual(
      accessCallOf('CheckPackage', checked, {
        package_name: 'zfoo',
        super_package: 'YROOT',
      })?.packages,
      [{ argument: 'package_name', value: 'ZFOO' }],
    );
  });

  it('names the string values, trimmed and upper-cased', () => {
    assert.deepEqual(
      accessCallOf('HandlerWrite', checked, {
        action: 'create',
        object_type: 'PACKAGE',
        package_name: ' zfoo ',
        super_package: 'ZROOT',
        transport_request: 'a4hk900123',
      }),
      {
        tool: 'HandlerWrite',
        dispatch: 'PACKAGE',
        packages: [
          { argument: 'package_name', value: 'ZFOO' },
          { argument: 'super_package', value: 'ZROOT' },
        ],
        requests: [{ argument: 'transport_request', value: 'A4HK900123' }],
        tables: [],
        queries: [],
        packageCreate: true,
      },
    );
  });

  it('names nothing for a number or a blank string (Review Focus 3)', () => {
    assert.equal(
      accessCallOf('CreateClass', checked, { package_name: 42 }),
      undefined,
    );
    assert.equal(
      accessCallOf('CreateClass', checked, { package_name: '  ' }),
      undefined,
    );
  });
});

describe('accessCallOf on a run target', () => {
  const checked: CheckedArguments = {
    packages: [],
    packageTarget: 'target',
    requests: [],
    table: undefined,
    sql: undefined,
    fixedTables: [],
    typeTables: undefined,
    dispatch: undefined,
    packageObject: undefined,
    activation: undefined,
    transportEntries: undefined,
    readActions: [],
  };

  it('names a package target as target.name, trimmed and upper-cased', () => {
    assert.deepEqual(
      accessCallOf('RunAbapUnit', checked, {
        target: { kind: 'package', name: ' zfoo ', include_subpackages: true },
      })?.packages,
      [{ argument: 'target.name', value: 'ZFOO' }],
    );
  });

  it('names nothing for an object target', () => {
    assert.equal(
      accessCallOf('RunAbapUnit', checked, {
        target: { kind: 'object', name: 'YCL_X', type: 'CLAS/OC' },
      }),
      undefined,
    );
  });
});

// HandlerWrite's reads send no change: their package and request
// arguments are not checked, as the read-only tools' were before the
// regroup (wave-2 review I4); its writes keep their checks.
describe('a read action of a tool that also writes', () => {
  const write = entriesOf(compactToolSet).get('HandlerWrite');
  assert.ok(write !== undefined);
  const checked = checkedArgumentsOf(write.toolDefinition, readOnlyToolNames());
  assert.ok(checked !== undefined);

  it('validate and delete_check name no package or request', () => {
    for (const args of [
      {
        action: 'validate',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        package_name: 'ZPKG',
      },
      { action: 'delete_check', object_type: 'PACKAGE', object_name: 'ZPKG' },
    ]) {
      assert.equal(accessCallOf('HandlerWrite', checked, args), undefined);
    }
  });

  it('create names its package and request as before', () => {
    assert.deepEqual(
      accessCallOf('HandlerWrite', checked, {
        action: 'create',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        package_name: 'ZPKG',
        transport_request: 'A4HK900001',
      })?.packages,
      [{ argument: 'package_name', value: 'ZPKG' }],
    );
  });
});

describe('readOnlyToolNames', () => {
  it('lists the compact read-only half and the data tool as their builders do', () => {
    assert.deepEqual(
      [...COMPACT_READ_ONLY_TOOL_NAMES].sort(),
      [...compactReadOnlyEntries(), ...compactDataEntries()]
        .map((entry) => entry.toolDefinition.name)
        .sort(),
    );
  });

  it('beside it, the writing half is listed as its builder does', () => {
    assert.deepEqual(
      [...COMPACT_MODIFY_TOOL_NAMES].sort(),
      compactModifyEntries()
        .map((entry) => entry.toolDefinition.name)
        .sort(),
    );
  });

  it('is the tools of the ro sets, but those that debug, run code, log a session off, are a read by action alone or also write', () => {
    const other = [...READ_ONLY].filter(
      (name) => !readOnlyToolNames().has(name),
    );
    const isDebugger = (name: string) =>
      ['Debug', 'AmdpDebug', 'HandlerDebug'].some((prefix) =>
        name.startsWith(prefix),
      );
    // core's 27 and its batch's 3; compact's one, HandlerDebug, its batch
    // among its actions.
    assert.equal(other.filter(isDebugger).length, 31);
    assert.deepEqual(
      other.filter((name) => !isDebugger(name)).sort(),
      [
        'RuntimeCreateProfilerTraceParameters',
        'RuntimeRunClass',
        'RuntimeRunProgram',
        'RunAbapUnit',
        'RunCdsUnitTest',
        'RunFunctionGroupUnitTest',
        'RunFunctionModuleUnitTest',
        'RunProgramUnitTest',
        'RunUnitTest',
        // HandlerRun runs code; the ro set serves it beside the reads.
        'HandlerRun',
        // HandlerWrite's reads are in the ro set, its writes beside them: it writes.
        'HandlerWrite',
        'LogoffLeftoverSession',
        // A read by its action alone: leftover_logoff ends sessions (T24 M-a).
        'HandlerSession',
      ].sort(),
    );
    for (const name of readOnlyToolNames()) {
      assert.ok(READ_ONLY.has(name), name);
    }
  });
});

describe('HandlerSession: a read by its action, never by its name (T24 M-a)', () => {
  it('is none of the read-only names; readsByAction decides each call', () => {
    // The set is keyed by name across transports: http's open/close tagged
    // the tool, and stdio's leftover_logoff went unchecked with it.
    assert.equal(readOnlyToolNames().has('HandlerSession'), false);
    assert.equal(
      readsByAction('HandlerSession', { action: 'leftover_list' }),
      true,
    );
    for (const action of ['leftover_logoff', 'open', 'close']) {
      assert.equal(readsByAction('HandlerSession', { action }), false, action);
    }
  });
});
