/**
 * The fixture corpus of the analysis suites: a package `ZFIX_PKG` holding
 * two classes, a program and a table, served by a fake of the tools the
 * analysis scripts call — core (`GetPackageContents`, `GetObjectOutline`,
 * `GetSourcePart`) and compact (`HandlerGet` `contents`,
 * `HandlerGetPartial`), and the resource tools over a store in memory.
 *
 * - `ZCL_FIX_A=>RUN` calls `ZCL_FIX_B=>RUN`;
 * - `ZFIX_P`'s `START-OF-SELECTION` calls its FORM `F1` by `PERFORM f1`
 *   and a function module by a name in a variable (`CALL FUNCTION lv_name`).
 *
 * Beside the package, read by an object list:
 * - `ZFIX_Q`, whose `START-OF-SELECTION` holds dynamic calls (a PERFORM in
 *   a program held in a variable, a method name held in a variable, a
 *   chain of a dynamic and a literal function call), a call inside a string
 *   template and a `SUBMIT` of a program that shares its name with the
 *   class `ZDEST`;
 * - `ZFIX_R`, whose two event blocks cross INCLUDEs: one read whole, one
 *   with an INCLUDE SAP did not answer (`complete: false`).
 *
 * The answers carry what the scripts read of the real tools' structured
 * answers (`structuredContent.answer`, `kind: 'answer'`, its `data`), the
 * expanded parts as `handleGetSourcePart` shapes them.
 * Made-up names only.
 *
 * Given a connection, the fake answers the outline and parts reads with the
 * served tool entries over it instead (`servedEntries`).
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  type JsonValue,
  type McpResult,
  readParentMessage,
} from '../../../../script-runs/src/runner/wire';
import { servedEntries } from '../../../../src/__tests__/helpers/servedEntries';
import {
  batchNotRecordableWords,
  envelopeNotRecordableWords,
} from '../../../../src/lib/auth/serverRefusal';
import { type BatchSet, eligible } from '../../../../src/lib/batch/eligibility';
import { classOpening } from './classOpenings';
import { legacyRead } from './legacyRead';
import { bareText } from './storedCode';

/** A piece of an expanded part: lines of an include, or an INCLUDE not read. */
export type FixtureSegment =
  | {
      readonly kind: 'source';
      readonly include: string;
      readonly firstLine: number;
      readonly text: string;
    }
  | {
      readonly kind: 'gap';
      readonly include: string;
      readonly line: number;
      readonly name: string;
    };

/** One unit of code: what its outline element and its part answer. */
export interface FixtureUnit {
  /** An expanded part's pieces, in reading order; its `text` is their source joined. */
  readonly segments?: readonly FixtureSegment[];
  readonly type: string;
  readonly name: string;
  readonly scope: readonly string[];
  readonly side?: 'definition' | 'implementation';
  readonly occurrence?: number;
  readonly ref: string;
  readonly firstLine: number;
  readonly text: string;
}

export interface FixtureObject {
  readonly type: 'CLAS/OC' | 'PROG/P' | 'FUGR/F';
  readonly compact: 'CLASS' | 'PROGRAM' | 'FUNCTION_GROUP';
  readonly name: string;
  readonly include: string;
  readonly units: readonly FixtureUnit[];
  readonly declarations: readonly string[];
  /** A program's logical database, named in its metadata. */
  readonly logicalDatabase?: string;
  /** Its package; absent, the fixture package. */
  readonly package?: string;
  /** A program's main source; absent, its units' lines at their places, the lines between them empty. */
  readonly main?: string;
  /** Includes the outline lists (not units): a TOP include's declarations among them. */
  readonly includes?: readonly {
    readonly name: string;
    readonly include: string;
    readonly text: string;
  }[];
}

const A_RUN = ['  METHOD run.', '    zcl_fix_b=>run( ).', '  ENDMETHOD.'].join(
  '\n',
);
const B_RUN = ['  METHOD run.', "    WRITE 'b'.", '  ENDMETHOD.'].join('\n');
const P_START = [
  'START-OF-SELECTION.',
  '  DATA lv_name TYPE string.',
  "  lv_name = 'Z_FIX_FM'.",
  '  PERFORM f1.',
  '  CALL FUNCTION lv_name.',
].join('\n');
const P_F1 = ['FORM f1.', "  WRITE 'f1'.", 'ENDFORM.'].join('\n');

/** The objects of the package that have code, in the package's order. */
export const OBJECTS: readonly FixtureObject[] = [
  {
    type: 'CLAS/OC',
    compact: 'CLASS',
    name: 'ZCL_FIX_A',
    include: '/sap/bc/adt/oo/classes/zcl_fix_a/source/main',
    declarations: ['METHODS run.'],
    units: [
      {
        type: 'CLAS/OM',
        name: 'RUN',
        scope: ['ZCL_FIX_A'],
        side: 'definition',
        ref: 'ref-a-run-definition',
        firstLine: 4,
        text: '    METHODS run.',
      },
      {
        type: 'CLAS/OM',
        name: 'RUN',
        scope: ['ZCL_FIX_A'],
        side: 'implementation',
        ref: 'ref-a-run',
        firstLine: 9,
        text: A_RUN,
      },
    ],
  },
  {
    type: 'CLAS/OC',
    compact: 'CLASS',
    name: 'ZCL_FIX_B',
    include: '/sap/bc/adt/oo/classes/zcl_fix_b/source/main',
    declarations: ['CLASS-METHODS run.'],
    units: [
      {
        type: 'CLAS/OM',
        name: 'RUN',
        scope: ['ZCL_FIX_B'],
        side: 'implementation',
        ref: 'ref-b-run',
        firstLine: 9,
        text: B_RUN,
      },
    ],
  },
  {
    type: 'PROG/P',
    compact: 'PROGRAM',
    name: 'ZFIX_P',
    include: '/sap/bc/adt/programs/programs/zfix_p/source/main',
    declarations: ['FORM f1.'],
    units: [
      {
        type: 'PROG/PE',
        name: 'START-OF-SELECTION',
        scope: [],
        occurrence: 1,
        ref: 'ref-p-start',
        firstLine: 3,
        text: P_START,
      },
      {
        type: 'PROG/PU',
        name: 'F1',
        scope: [],
        ref: 'ref-p-f1',
        firstLine: 10,
        text: P_F1,
      },
    ],
  },
];

const Q_INCLUDE = '/sap/bc/adt/programs/programs/zfix_q/source/main';
const Q_START = [
  'START-OF-SELECTION.',
  '  PERFORM f1 IN PROGRAM (lv_program) IF FOUND.',
  '  CALL METHOD zcl_target=>(lv_method) EXPORTING iv_input = zcl_helper=>value( ).',
  '  CALL FUNCTION:',
  '    lv_func,',
  "    'Z_STATIC'.",
  '  lv_text = |{ zcl_hidden=>run( ) }|.',
  '  SUBMIT zdest AND RETURN.',
  '  CALL FUNCTION lv_fm EXPORTING iv = |{ zcl_template=>value( ) }|.',
].join('\n');

/** The line of `'Z_STATIC'` in ZFIX_Q's START-OF-SELECTION: a chain member on its own line. */
export const Q_STATIC_LINE = 6;

const R_MAIN = '/sap/bc/adt/programs/programs/zfix_r/source/main';
const R_TOP = '/sap/bc/adt/programs/includes/zfix_r_top/source/main';
const R_SUB = '/sap/bc/adt/programs/includes/zfix_r_sub/source/main';
const R_START: readonly FixtureSegment[] = [
  {
    kind: 'source',
    include: R_MAIN,
    firstLine: 4,
    text: 'START-OF-SELECTION.\n  INCLUDE zfix_r_top.',
  },
  {
    kind: 'source',
    include: R_TOP,
    firstLine: 1,
    text: "  WRITE 'top'.\n  SUBMIT (lv_report).",
  },
];
const R_END: readonly FixtureSegment[] = [
  {
    kind: 'source',
    include: R_MAIN,
    firstLine: 8,
    text: 'END-OF-SELECTION.\n  INCLUDE zfix_r_sub.',
  },
  { kind: 'gap', include: R_MAIN, line: 9, name: 'ZFIX_R_SUB' },
];
const joined = (segments: readonly FixtureSegment[]): string =>
  segments
    .flatMap((each) => (each.kind === 'source' ? [each.text] : []))
    .join('\n');

/** The objects read by an object list only: the dynamic calls, the type clash, the INCLUDEs. */
export const LISTED: readonly FixtureObject[] = [
  {
    type: 'PROG/P',
    compact: 'PROGRAM',
    name: 'ZFIX_Q',
    include: Q_INCLUDE,
    declarations: ['FORM f1.'],
    units: [
      {
        type: 'PROG/PE',
        name: 'START-OF-SELECTION',
        scope: [],
        occurrence: 1,
        ref: 'ref-q-start',
        firstLine: 3,
        text: Q_START,
      },
      {
        type: 'PROG/PU',
        name: 'F1',
        scope: [],
        ref: 'ref-q-f1',
        firstLine: 12,
        text: P_F1,
      },
    ],
  },
  {
    type: 'CLAS/OC',
    compact: 'CLASS',
    name: 'ZDEST',
    include: '/sap/bc/adt/oo/classes/zdest/source/main',
    declarations: ['METHODS run.'],
    units: [
      {
        type: 'CLAS/OM',
        name: 'RUN',
        scope: ['ZDEST'],
        side: 'implementation',
        ref: 'ref-dest-run',
        firstLine: 9,
        text: B_RUN,
      },
    ],
  },
  {
    type: 'PROG/P',
    compact: 'PROGRAM',
    name: 'ZFIX_R',
    include: R_MAIN,
    declarations: [],
    units: [
      {
        type: 'PROG/PE',
        name: 'START-OF-SELECTION',
        scope: [],
        occurrence: 1,
        ref: 'ref-r-start',
        firstLine: 4,
        text: joined(R_START),
        segments: R_START,
      },
      {
        type: 'PROG/PE',
        name: 'END-OF-SELECTION',
        scope: [],
        occurrence: 1,
        ref: 'ref-r-end',
        firstLine: 8,
        text: joined(R_END),
        segments: R_END,
      },
    ],
  },
];

export { R_MAIN, R_SUB, R_TOP };

/** One unit of code an object of the walk holds, at `firstLine` 3 of its include. */
function only(
  type: string,
  name: string,
  scope: readonly string[],
  text: string,
): FixtureUnit {
  return {
    type,
    name,
    scope,
    ...(type.endsWith('/OM') ? { side: 'implementation' as const } : {}),
    ...(type.endsWith('/PE') ? { occurrence: 1 } : {}),
    ref: `ref-${name.toLowerCase()}-${scope.join('-').toLowerCase()}`,
    firstLine: 3,
    text,
  };
}

/** `object` in `name`. */
function inPackage(name: string, object: FixtureObject): FixtureObject {
  return { ...object, package: name };
}

/** `object` with one more unit. */
function withUnit(object: FixtureObject, unit: FixtureUnit): FixtureObject {
  return { ...object, units: [...object.units, unit] };
}

/** An object of the walk: one unit. */
function walked(
  type: 'CLAS/OC' | 'PROG/P' | 'FUGR/F',
  name: string,
  unit: FixtureUnit,
  logicalDatabase?: string,
): FixtureObject {
  const compact =
    type === 'CLAS/OC'
      ? 'CLASS'
      : type === 'PROG/P'
        ? 'PROGRAM'
        : 'FUNCTION_GROUP';
  return {
    type,
    compact,
    name,
    include: `/sap/bc/adt/${type === 'FUGR/F' ? 'functions/groups/' : ''}${name.toLowerCase()}/source/main`,
    declarations: [],
    units: [unit],
    ...(logicalDatabase === undefined ? {} : { logicalDatabase }),
  };
}

/** The TOP include of `ZFG`: its types and constants. */
export const TOP_TEXT = [
  'FUNCTION-POOL zfg.',
  'TYPES ty_totals TYPE p LENGTH 15 DECIMALS 2.',
  "CONSTANTS con_leaf TYPE c VALUE 'L'.",
].join('\n');

/**
 * The walk from the report `ZROOT`: it calls the function module `Z_FM`
 * (group `ZFG`), `PERFORM f IN PROGRAM zother` and `SUBMIT zsub`, and two
 * dynamic calls; its logical database is `ZLDB` (program `SAPDBZLDB`).
 * `ZOTHER`'s FORM submits `ZSUB` again and the missing `ZMISSING`; `ZSUB`
 * calls `ZCL_X=>RUN` and performs back into `ZROOT`; `ZCL_X=>RUN` calls
 * `ZCL_DEEP=>GO`, three hops from the root.
 */
export const WALK: readonly FixtureObject[] = [
  withUnit(
    walked(
      'PROG/P',
      'ZROOT',
      only(
        'PROG/PE',
        'START-OF-SELECTION',
        [],
        [
          'START-OF-SELECTION.',
          "  CALL FUNCTION 'Z_FM'.",
          '  zcl_nowhere=>run( ).',
          '  PERFORM f IN PROGRAM zother.',
          '  SUBMIT zsub AND RETURN.',
          '  CALL FUNCTION lv_dynamic.',
          '  SUBMIT (lv_report).',
        ].join('\n'),
      ),
      'ZLDB',
    ),
    only(
      'PROG/PE',
      'GET PERNR',
      [],
      ['GET pernr.', "  WRITE 'node'."].join('\n'),
    ),
  ),
  {
    ...walked(
      'FUGR/F',
      'ZFG',
      only(
        'FUGR/FF',
        'Z_FM',
        [],
        ['FUNCTION z_fm.', "  WRITE 'fm'.", 'ENDFUNCTION.'].join('\n'),
      ),
    ),
    package: 'ZFIX_SUB',
    includes: [
      {
        name: 'LZFGTOP',
        include:
          '/sap/bc/adt/functions/groups/zfg/includes/lzfgtop/source/main',
        text: TOP_TEXT,
      },
    ],
  },
  inPackage(
    'ZOTHER_PKG',
    walked(
      'PROG/P',
      'ZOTHER',
      only(
        'PROG/PU',
        'F',
        [],
        ['FORM f.', '  SUBMIT zsub AND RETURN.', 'ENDFORM.'].join('\n'),
      ),
    ),
  ),
  walked(
    'PROG/P',
    'ZSUB',
    only(
      'PROG/PE',
      'START-OF-SELECTION',
      [],
      [
        'START-OF-SELECTION.',
        '  zcl_x=>run( ).',
        '  PERFORM back IN PROGRAM zroot.',
        '  SUBMIT zmissing AND RETURN.',
      ].join('\n'),
    ),
  ),
  inPackage(
    'SAP_LDB',
    withUnit(
      walked(
        'PROG/P',
        'SAPDBZLDB',
        only(
          'PROG/PE',
          'START-OF-SELECTION',
          [],
          ['START-OF-SELECTION.', "  WRITE 'ldb'."].join('\n'),
        ),
      ),
      only(
        'PROG/PU',
        'PUT_PERNR',
        [],
        ['FORM put_pernr.', '  PUT pernr.', 'ENDFORM.'].join('\n'),
      ),
    ),
  ),
  walked(
    'CLAS/OC',
    'ZCL_X',
    only(
      'CLAS/OM',
      'RUN',
      ['ZCL_X'],
      [
        '  METHOD run.',
        '    zcl_deep=>go( ).',
        '    cl_std_x=>go( ).',
        '  ENDMETHOD.',
      ].join('\n'),
    ),
  ),
  inPackage(
    'ZOTHER_PKG',
    walked(
      'CLAS/OC',
      'ZCL_DEEP',
      only(
        'CLAS/OM',
        'GO',
        ['ZCL_DEEP'],
        ['  METHOD go.', '    zcl_deeper=>go( ).', '  ENDMETHOD.'].join('\n'),
      ),
    ),
  ),
  inPackage(
    'ZOTHER_PKG',
    walked(
      'CLAS/OC',
      'ZCL_DEEPER',
      only(
        'CLAS/OM',
        'GO',
        ['ZCL_DEEPER'],
        ['  METHOD go.', "    WRITE 'deeper'.", '  ENDMETHOD.'].join('\n'),
      ),
    ),
  ),
  inPackage(
    'SAP_STD',
    walked(
      'CLAS/OC',
      'CL_STD_X',
      only(
        'CLAS/OM',
        'GO',
        ['CL_STD_X'],
        ['  METHOD go.', '    cl_std_y=>go( ).', '  ENDMETHOD.'].join('\n'),
      ),
    ),
  ),
  // A report that performs into SAPLSTD, the main program of the standard
  // function group STD.
  walked(
    'PROG/P',
    'ZROOT_GRP',
    only(
      'PROG/PE',
      'START-OF-SELECTION',
      [],
      ['START-OF-SELECTION.', '  PERFORM f IN PROGRAM saplstd.'].join('\n'),
    ),
  ),
  inPackage(
    'SAP_STD',
    walked(
      'FUGR/F',
      'STD',
      only(
        'FUGR/FF',
        'STD_FM',
        [],
        ['FUNCTION std_fm.', "  WRITE 'std'.", 'ENDFUNCTION.'].join('\n'),
      ),
    ),
  ),
  // A standard report: its logical database is ZLDB; it calls Z_FM and
  // performs into RSTDSIB, a report of its own package, which submits ZSUB.
  inPackage(
    'SAP_STD',
    walked(
      'PROG/P',
      'RSTDROOT',
      only(
        'PROG/PE',
        'START-OF-SELECTION',
        [],
        [
          'START-OF-SELECTION.',
          "  CALL FUNCTION 'Z_FM'.",
          '  PERFORM f IN PROGRAM rstdsib.',
        ].join('\n'),
      ),
      'ZLDB',
    ),
  ),
  inPackage(
    'SAP_STD',
    walked(
      'PROG/P',
      'RSTDSIB',
      only(
        'PROG/PU',
        'F',
        [],
        ['FORM f.', '  SUBMIT zsub AND RETURN.', 'ENDFORM.'].join('\n'),
      ),
    ),
  ),
];

/** The units the corpus reads: every one but a method's definition. */
export const CODE_UNITS: readonly {
  readonly object: FixtureObject;
  readonly unit: FixtureUnit;
}[] = OBJECTS.flatMap((object) =>
  object.units
    .filter((unit) => unit.side !== 'definition')
    .map((unit) => ({ object, unit })),
);

export const PACKAGE = 'ZFIX_PKG';

/** The line of the dynamic call, in the program's include. */
export const DYNAMIC_LINE = 7;

/** One call the fake answered: when its turn began and ended, on the fake's clock. */
export interface RecordedCall {
  readonly name: string;
  readonly args: JsonValue;
  readonly session: number;
  readonly start: number;
  end: number;
}

/** A read recorded to be sent later. */
interface Recorded {
  readonly name: string;
  readonly args: JsonValue;
}

/** A resource the fake's store holds. */
export interface StoredResource {
  readonly uri: string;
  readonly text: string;
  readonly description: string | undefined;
  readonly mimeType: string | undefined;
}

/** A JSON object's member, or `undefined` for anything else. */
function member(value: JsonValue, key: string): JsonValue | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value[key];
}

function text(value: JsonValue, key: string): string | undefined {
  const found = member(value, key);
  return typeof found === 'string' ? found : undefined;
}

function answered(data: { [key: string]: JsonValue }): McpResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: { answer: { kind: 'answer', data } },
  };
}

function plain(data: { [key: string]: JsonValue }): McpResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

/**
 * HandlerSearch where_used's arguments in GetWhereUsed's form: a holder in
 * `parent_name` joined to the name as `PARENT|NAME`, on the call and on
 * each `objects` item.
 */
function fullNames(args: JsonValue): JsonValue {
  const joined = (value: JsonValue): JsonValue => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return value;
    }
    const { parent_name, parent_type: _type, ...rest } = value;
    if (typeof parent_name !== 'string') return rest;
    return {
      ...rest,
      object_name: `${parent_name}|${text(value, 'object_name') ?? ''}`,
    };
  };
  const given = joined(args);
  const objects = member(args, 'objects');
  if (
    !Array.isArray(objects) ||
    given === null ||
    typeof given !== 'object' ||
    Array.isArray(given)
  ) {
    return given;
  }
  return { ...given, objects: objects.map(joined) };
}

function refused(words: string): McpResult {
  return { content: [{ type: 'text', text: words }], isError: true };
}

function packageContents(): McpResult {
  const items: JsonValue[] = [
    ...OBJECTS.map((object) => ({
      object_type: object.type,
      object_name: object.name,
      package: PACKAGE,
      parent: null,
      role: 'result',
      is_package: false,
    })),
    {
      object_type: 'TABL/DT',
      object_name: 'ZFIX_T',
      package: PACKAGE,
      parent: null,
      role: 'result',
      is_package: false,
    },
  ];
  return answered({
    packages: [
      {
        package_name: PACKAGE,
        items,
        totals: { objects: items.length },
        errors: [],
      },
    ],
    errors: [],
  });
}

function objectNamed(name: string | undefined): FixtureObject | undefined {
  return [...OBJECTS, ...LISTED, ...WALK].find(
    (object) => object.name === name,
  );
}

/** An expanded part as `handleGetSourcePart` shapes it: a gap SAP refused carries its error. */
function expanded(
  object: FixtureObject,
  unit: FixtureUnit,
  segments: readonly FixtureSegment[],
  index: number,
): JsonValue {
  return {
    kind: 'expanded',
    target_index: index,
    address: {
      type: unit.type,
      name: unit.name,
      include: object.include,
      scope: [...unit.scope],
      side: 'implementation',
    },
    header: unit.name,
    complete: segments.every((each) => each.kind === 'source'),
    segments: segments.map((each) =>
      each.kind === 'source'
        ? {
            kind: 'source',
            include: each.include,
            first_line: each.firstLine,
            last_line: each.firstLine + each.text.split('\n').length - 1,
            text: each.text,
          }
        : {
            kind: 'gap',
            include: each.include,
            line: each.line,
            name: each.name,
            reason: 'sap',
            error: {
              object_type: 'PROG/I',
              object_name: each.name,
              code: 'ExceptionResourceNotFound',
              message: 'the include does not exist',
              target_index: index,
            },
          },
    ),
  };
}

/**
 * The parts view; with `sourceOf`, the sources of the readable elements of
 * those types beside it, as `GetObjectOutline` answers `source_of`.
 */
function outline(
  object: FixtureObject,
  sourceOf: JsonValue | undefined,
  refusedWhole: boolean,
): McpResult {
  const includes: JsonValue[] = (object.includes ?? []).map((include) => ({
    type: `${object.type.slice(0, 4)}/I`,
    name: include.name,
    scope: [],
    include: include.include,
    readable: false,
  }));
  const units: JsonValue[] = object.units.map((unit) => ({
    type: unit.type,
    name: unit.name,
    scope: [...unit.scope],
    include: object.include,
    readable: true,
    first_line: unit.firstLine,
    last_line: unit.firstLine + unit.text.split('\n').length - 1,
    address: {
      type: unit.type,
      name: unit.name,
      include: object.include,
      scope: [...unit.scope],
      side: unit.side ?? 'implementation',
      ...(unit.occurrence === undefined ? {} : { occurrence: unit.occurrence }),
    },
    ref: unit.ref,
  }));
  const elements = [...includes, ...units];
  const wanted = Array.isArray(sourceOf) ? sourceOf : [];
  const sources = object.units.flatMap((unit, index) =>
    wanted.includes(unit.type) && unit.side !== 'definition'
      ? [sourceOfUnit(object, unit, includes.length + index)]
      : [],
  );
  return answered({
    object: { object_type: object.type, object_name: object.name },
    version: 'active',
    view: 'parts',
    elements,
    interfaces: object.declarations.map((declaration, id) => ({
      id,
      kind: 'statement',
      include: object.include,
      first_line: 1,
      last_line: 1,
      source_hash: null,
      text: declaration,
    })),
    errors: [],
    ...(sourceOf === undefined
      ? {}
      : refusedWhole
        ? {
            source_refused: {
              object_type: object.type,
              object_name: object.name,
              message: 'no body',
            },
          }
        : { parts: sources, part_errors: [] }),
  });
}

/** The source of a unit, whole, as `handleGetSourcePart` records it. */
function sourceOfUnit(
  object: FixtureObject,
  unit: FixtureUnit,
  index: number,
): JsonValue {
  if (unit.segments !== undefined)
    return expanded(object, unit, unit.segments, index);
  return {
    kind: 'part',
    target_index: index,
    include: object.include,
    first_line: unit.firstLine,
    last_line: unit.firstLine + unit.text.split('\n').length - 1,
    line_count: unit.text.split('\n').length,
    source_hash: null,
    shares: 'none',
    text: unit.text,
    address: {
      type: unit.type,
      name: unit.name,
      include: object.include,
      scope: [...unit.scope],
      side: unit.side ?? 'implementation',
    },
  };
}

function sourceParts(object: FixtureObject, targets: JsonValue): McpResult {
  if (!Array.isArray(targets)) return refused('targets: an array');
  const parts: JsonValue[] = [];
  targets.forEach((target, index) => {
    // A target by ref, or by the address the parts view gave (the corpus
    // reads by address: a short ref costs an outline read).
    const address = member(target, 'address');
    const unit = object.units.find((each) =>
      address === undefined
        ? each.ref === text(target, 'ref')
        : text(address, 'type') === each.type &&
          text(address, 'name') === each.name &&
          (text(address, 'side') ?? 'implementation') ===
            (each.side ?? 'implementation') &&
          member(address, 'occurrence') === each.occurrence,
    );
    if (unit === undefined) return;
    parts.push(sourceOfUnit(object, unit, index));
  });
  return answered({
    object: { object_type: object.type, object_name: object.name },
    version: 'active',
    parts,
    errors: [],
  });
}

/**
 * The fake server: answers each tool the analysis scripts call, keeps the
 * resources written, and refuses any other tool or object.
 */
/** Whether the tool's structured answer follows `detail` (terse: the text only). */
function followsDetail(name: string, args: JsonValue): boolean {
  switch (name) {
    case 'GetWhereUsed':
    case 'GetPackageContents':
    case 'SearchObject':
    case 'GetNodeStructureLow':
      return true;
    case 'HandlerSearch':
      return (
        text(args, 'action') === 'where_used' ||
        text(args, 'action') === 'search_object' ||
        (text(args, 'action') === 'package_tree' &&
          member(args, 'flat') === true)
      );
    case 'HandlerGet':
      return (
        text(args, 'object_type') === 'PACKAGE' &&
        text(args, 'part') === 'contents'
      );
    default:
      return false;
  }
}

/** Whether the server records this call into an envelope (core) or a batch (compact): by its own table, over HTTP. */
function recordable(set: BatchSet, name: string, args: JsonValue): boolean {
  const given =
    args !== null && typeof args === 'object' && !Array.isArray(args);
  return eligible(name, given ? args : {}, 'http', set).ok;
}

export class FixtureServer {
  readonly calls: RecordedCall[] = [];
  readonly resources = new Map<string, StoredResource>();
  private next = 1;

  /** With `connection`, the outline and parts reads are the served entries' over it. */
  constructor(private readonly connection?: IAbapConnection) {}

  /** Why each read sent together is refused: its request was refused whole. */
  together_refused: string | undefined;
  /** The object whose units' sources are refused as a whole beside its outline. */
  sources_refused: string | undefined;

  /** The reads recorded into each open envelope (core), and in each key's open batch (compact). */
  private readonly envelopes = new Map<string, Recorded[]>();
  private readonly batches = new Map<number, Recorded[]>();
  private readonly ended = new Map<number, Recorded[]>();

  /**
   * One call of the script on session key `session`: a read recorded into an
   * envelope or a batch, the envelope's and the batch's own calls, else the
   * answer itself. What is recorded is answered by `answer`, as the call is.
   */
  async served(
    name: string,
    args: JsonValue,
    session: number,
  ): Promise<McpResult> {
    const handle = text(args, 'envelope_handle');
    if (name === 'CreateReadEnvelope') {
      const envelope_handle = `ENVELOPE${this.next}`;
      this.next += 1;
      this.envelopes.set(envelope_handle, []);
      return plain({ envelope_handle });
    }
    if (handle !== undefined) {
      const open = this.envelopes.get(handle);
      if (open === undefined) return refused('envelope is not available');
      if (name === 'ExecuteReadEnvelope') {
        this.envelopes.delete(handle);
        return this.numbered(open);
      }
      if (!recordable('core', name, args)) {
        return refused(
          `envelope_not_recordable: ${envelopeNotRecordableWords(name)}`,
        );
      }
      open.push({ name, args });
      return plain({ envelope_handle: handle, number: open.length });
    }
    if (name === 'HandlerBatch') {
      const action = text(args, 'action');
      if (action === 'answers') {
        return this.numbered(this.ended.get(session) ?? []);
      }
      if (action === 'begin') this.batches.set(session, []);
      else {
        this.ended.set(session, this.batches.get(session) ?? []);
        this.batches.delete(session);
      }
      return plain({ batch: action === 'begin' ? 'on' : 'off' });
    }
    const batch = this.batches.get(session);
    if (batch !== undefined) {
      if (!recordable('compact', name, args)) {
        return refused(
          `batch_not_recordable: ${batchNotRecordableWords(name)}`,
        );
      }
      batch.push({ name, args });
      return { content: [] };
    }
    return this.answer(name, args);
  }

  /** The answers of `recorded` by their numbers, as an executed envelope gives them: the structured parts beside the texts. */
  private async numbered(recorded: readonly Recorded[]): Promise<McpResult> {
    const whole = this.together_refused;
    const answers = await Promise.all(
      recorded.map(async ({ name, args }, at) => ({
        number: at + 1,
        ...(whole === undefined
          ? await this.answer(name, args)
          : { ...refused(whole), envelope_refused: true }),
      })),
    );
    // A tool's text beside its structured part is a rendering, not its JSON.
    const texts = answers.map(({ structuredContent, ...rest }) =>
      structuredContent === undefined
        ? rest
        : { ...rest, content: [{ type: 'text', text: 'a rendering' }] },
    );
    const structured = answers.flatMap(({ number, structuredContent }) =>
      structuredContent === undefined ? [] : [{ number, structuredContent }],
    );
    const [only] = structured;
    return {
      content: [{ type: 'text', text: JSON.stringify(texts) }],
      ...(only === undefined
        ? {}
        : {
            structuredContent:
              answers.length === 1
                ? only.structuredContent
                : { answers: structured },
          }),
    };
  }

  /**
   * The answer as the server gives it: a structured tool that takes `detail`
   * answers its text's answer in the structured channel at `terse` (the
   * default) — `{ text }` — and at `medium` — the medium text's JSON, here a
   * stand-in no script reads —, and the typed reading only at `full`, its
   * text rendered from it.
   */
  async answer(name: string, args: JsonValue): Promise<McpResult> {
    // A compact HandlerRead call is answered as the read it replaced; over a
    // connection, the served HandlerRead answers what the served entries do.
    const legacy = legacyRead(name, args);
    if (legacy.name !== name) {
      if (
        this.connection !== undefined &&
        (HANDLED.has(legacy.name) || readsSource(legacy.name, legacy.args))
      ) {
        return handled(name, args, this.connection);
      }
      return this.answer(legacy.name, legacy.args);
    }
    const result = await this.typed(name, args);
    if (result.isError === true || !followsDetail(name, args)) return result;
    const detail = text(args, 'detail');
    if (detail === 'full' || detail === 'raw') return result;
    if (detail === 'medium') {
      const medium = { medium: true };
      return {
        content: [{ type: 'text', text: JSON.stringify(medium) }],
        structuredContent: {
          answer: { kind: 'answer', detail: 'medium', data: medium },
        },
      };
    }
    const terse = 'object_type\tobject_name\tpackage\n';
    return {
      content: [{ type: 'text', text: terse }],
      structuredContent: {
        answer: { kind: 'answer', detail: 'terse', data: { text: terse } },
      },
    };
  }

  private async typed(name: string, args: JsonValue): Promise<McpResult> {
    const opening = classOpening(name, args);
    if (opening !== undefined) return opening;
    const used = usedSourceOf(name, args);
    if (used !== undefined) return used;
    const own = ownSourceRead(name, args);
    if (own !== undefined && this.connection === undefined) {
      return ownSource(name, own);
    }
    if (
      this.connection !== undefined &&
      (HANDLED.has(name) || readsSource(name, args))
    ) {
      return handled(name, args, this.connection);
    }
    switch (name) {
      // Compact's resource tool: its write and read are the core tools'.
      case 'HandlerResource': {
        const action = text(args, 'action');
        if (action === 'write') return this.typed('WriteResource', args);
        if (action === 'read') return this.typed('ReadResource', args);
        return refused(
          'HandlerResource: the fixture serves write and read only',
        );
      }
      case 'GetPackageContents':
        if (member(args, 'package_names') !== undefined) {
          return hierarchyContents(member(args, 'package_names'));
        }
        if (text(args, 'package_name') === 'ZFIX_SUB') {
          return hierarchyContents(['ZFIX_SUB']);
        }
        return text(args, 'package_name') === PACKAGE
          ? packageContents()
          : refused('no such package');
      case 'HandlerGet':
        if (
          text(args, 'object_type') === 'PROGRAM' &&
          text(args, 'part') === 'metadata'
        ) {
          return metadataOf(
            text(args, 'program_name'),
            this.connection !== undefined,
          );
        }
        if (
          text(args, 'object_type') === 'PACKAGE' &&
          text(args, 'part') === 'metadata'
        ) {
          return packageOf(text(args, 'package_name'));
        }
        if (text(args, 'part') === 'enhancements') {
          return enhancementsOfEach(args, COMPACT_HOSTS);
        }
        if (text(args, 'object_type') === 'ENHANCEMENT_IMPLEMENTATION') {
          return text(args, 'part') === 'metadata'
            ? enhancementMetadataOf(text(args, 'enhancement_name'))
            : enhancementImplOf(text(args, 'enhancement_name'), 'enhoxhh');
        }
        if (text(args, 'object_type') === 'INCLUDE') {
          return includeOf(text(args, 'include_name'), true);
        }
        if (text(args, 'object_type') === 'TRANSPORT') {
          return text(args, 'part') === 'metadata'
            ? requestOf(text(args, 'transport_number'))
            : transportOf(text(args, 'transport_number'));
        }
        if (
          text(args, 'object_type') === 'PACKAGE' &&
          text(args, 'part') === 'contents' &&
          member(args, 'package_names') !== undefined
        ) {
          return hierarchyContents(member(args, 'package_names'));
        }
        if (
          text(args, 'object_type') === 'PACKAGE' &&
          text(args, 'part') === 'contents' &&
          text(args, 'package_name') === 'ZFIX_SUB'
        ) {
          return hierarchyContents(['ZFIX_SUB']);
        }
        return text(args, 'object_type') === 'PACKAGE' &&
          text(args, 'part') === 'contents' &&
          text(args, 'package_name') === PACKAGE
          ? packageContents()
          : refused('HandlerGet: not served by the fixture');
      case 'GetProgram':
        return text(args, 'part') === 'metadata'
          ? metadataOf(
              text(args, 'program_name'),
              this.connection !== undefined,
            )
          : refused('GetProgram: no such part');
      case 'GetEnhancements':
        return enhancementsOfEach(args, CORE_HOSTS);
      case 'GetPackage':
        return packageOf(text(args, 'package_name'));
      case 'HandlerVersionHistory':
        if (text(args, 'action') !== 'list') {
          return refused('HandlerVersionHistory: the fixture serves list only');
        }
        return versionsOf(text(args, 'object_name'));
      case 'GetObjectVersions':
        return versionsOf(text(args, 'object_name'));
      case 'GetInclude':
        return includeOf(text(args, 'include_name'), false);
      case 'ReadTransportObjects':
        return transportOf(text(args, 'transport_number'));
      case 'GetTransport':
        return requestOf(text(args, 'transport_number'));
      case 'SearchObject':
        return searched(args);
      case 'GetWhereUsed':
        return whereUsed(args);
      case 'DescribeByList':
        return described(args);
      case 'HandlerSearch': {
        const action = text(args, 'action');
        if (action === 'where_used') return whereUsed(fullNames(args));
        if (action === 'search_object') {
          return searched({ object_name: text(args, 'query') ?? '' });
        }
        if (action === 'package_tree' && member(args, 'flat') === true) {
          if (member(args, 'package_names') !== undefined) {
            return hierarchyContents(member(args, 'package_names'));
          }
          if (text(args, 'package_name') === 'ZFIX_SUB') {
            return hierarchyContents(['ZFIX_SUB']);
          }
          return text(args, 'package_name') === PACKAGE
            ? packageContents()
            : refused('no such package');
        }
        return refused(
          'HandlerSearch: the fixture serves search_object, where_used and the flat package_tree only',
        );
      }
      case 'GetObjectOutline':
      case 'HandlerGetPartial':
      case 'GetSourcePart': {
        const object = objectNamed(text(args, 'object_name'));
        const type = text(args, 'object_type');
        const wanted =
          name === 'HandlerGetPartial' ? object?.compact : object?.type;
        if (object === undefined || type !== wanted) {
          return refused(`${name}: no such object`);
        }
        const targets = member(args, 'targets');
        if (targets !== undefined) {
          return name === 'GetObjectOutline'
            ? refused('GetObjectOutline: no targets')
            : sourceParts(object, targets);
        }
        if (name === 'GetSourcePart') return refused('targets required');
        return text(args, 'view') === 'parts'
          ? outline(
              object,
              member(args, 'source_of'),
              this.sources_refused === object.name,
            )
          : refused('the fixture serves the parts view only');
      }
      case 'WriteResource': {
        const body = text(args, 'text');
        if (body === undefined) return refused('text required');
        const uri = `mcp-abap://resource/fixture-${this.next}`;
        this.next += 1;
        this.resources.set(uri, {
          uri,
          text: body,
          description: text(args, 'description'),
          mimeType: text(args, 'mime_type'),
        });
        return plain({
          uri,
          kind: text(args, 'kind') ?? 'transfer',
          scope: 'session',
          bytes: Buffer.byteLength(body, 'utf8'),
        });
      }
      case 'GetEnhancementImpl':
        if (text(args, 'part') === 'metadata') {
          return enhancementMetadataOf(text(args, 'enhancement_name'));
        }
        return enhancementImplOf(
          text(args, 'enhancement_name'),
          text(args, 'enhancement_spot'),
        );
      case 'ReadResource': {
        const stored = this.resources.get(text(args, 'uri') ?? '');
        if (stored === undefined) return refused('resource_not_available');
        return plain({
          uri: stored.uri,
          ...(stored.description === undefined
            ? {}
            : { description: stored.description }),
          kind: 'transfer',
          scope: 'session',
          mime_type: stored.mimeType ?? 'text/plain',
          bytes: Buffer.byteLength(stored.text, 'utf8'),
          text: stored.text,
        });
      }
      default:
        return refused(`${name}: not a tool of the fixture`);
    }
  }

  /** The code alone of the resource described `description`, without the numbers and the includes before its lines. */
  code(description: string): string | undefined {
    const stored = this.described(description);
    return stored === undefined ? undefined : bareText(stored.text);
  }

  /** The resource whose description is `description`; it must be one. */
  described(description: string): StoredResource | undefined {
    return [...this.resources.values()].find(
      (resource) => resource.description === description,
    );
  }
}

/** The reads the served entries answer when the fake is given a connection. */
const HANDLED: ReadonlySet<string> = new Set([
  'GetObjectOutline',
  'GetSourcePart',
  'HandlerGetPartial',
]);

/** Whether a call reads the source of a program or an include. */
const readsSource = (name: string, args: JsonValue): boolean =>
  ownSourceRead(name, args) !== undefined ||
  name === 'GetInclude' ||
  (name === 'HandlerGet' && text(args, 'object_type') === 'INCLUDE');

/** The served entry `name`'s answer to `args` over `connection`, as a script receives it. */
export async function handled(
  name: string,
  args: JsonValue,
  connection: IAbapConnection,
): Promise<McpResult> {
  const entry = servedEntries('onprem').get(name);
  if (
    entry === undefined ||
    args === null ||
    typeof args !== 'object' ||
    Array.isArray(args)
  ) {
    return refused(`${name}: not served`);
  }
  const result = await entry.call({ connection }, args);
  const plain: unknown = JSON.parse(JSON.stringify(result));
  const message = readParentMessage({ type: 'answer', id: 1, result: plain });
  if (message?.type !== 'answer') {
    throw new Error(
      `${name} answered no MCP result: ${JSON.stringify(result)}`,
    );
  }
  return message.result;
}

/** A program's metadata document, its logical database named where it has one. */
function metadataOf(name: string | undefined, anyProgram = false): McpResult {
  const found = objectNamed(name);
  const object: FixtureObject | undefined =
    found ??
    (anyProgram && name !== undefined
      ? walked('PROG/P', name.toUpperCase(), only('PROG/PE', 'X', [], ''))
      : undefined);
  if (object === undefined || object.type !== 'PROG/P') {
    return refused('no such program');
  }
  const database =
    object.logicalDatabase === undefined
      ? ''
      : `<program:logicalDatabase program:selectionScreen="903"><program:ref adtcore:name="${object.logicalDatabase}"/></program:logicalDatabase>`;
  const metadata = `<?xml version="1.0" encoding="utf-8"?><program:abapProgram xmlns:program="http://www.sap.com/adt/programs/programs" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="${object.name}" adtcore:type="PROG/P">${database}</program:abapProgram>`;
  const body = JSON.stringify({
    success: true,
    program_name: object.name,
    part: 'metadata',
    metadata,
  });
  return { content: [{ type: 'text', text: body }] };
}

/** The short text of an object, as its search answers it. */
const textOfObject = (name: string): string => `The text of ${name}`;

/** A search by exact name: the function module of a group, or an object of the walk. */
function searched(args: JsonValue): McpResult {
  const name = (text(args, 'object_name') ?? '').toUpperCase();
  const items: JsonValue[] = [];
  for (const hit of hitsOf(name)) {
    if (hit.type === 'PROG/I' || hit.type.startsWith('ENHO')) {
      items.push({
        object_type: hit.type,
        object_name: hit.name,
        package: hit.package,
        parent: null,
        role: 'result',
        description: textOfObject(hit.name),
      });
    }
  }
  for (const object of [...OBJECTS, ...LISTED, ...WALK]) {
    if (object.name === name) {
      items.push({
        object_type: object.type,
        object_name: object.name,
        package: object.package ?? PACKAGE,
        parent: null,
        role: 'result',
        description: textOfObject(object.name),
      });
    }
    for (const unit of object.units) {
      if (unit.type === 'FUGR/FF' && unit.name === name) {
        items.push({
          object_type: 'FUGR/FF',
          object_name: unit.name,
          package: object.package ?? PACKAGE,
          parent: null,
          uri: `/sap/bc/adt/functions/groups/${object.name.toLowerCase()}/fmodules/${unit.name.toLowerCase()}`,
          role: 'result',
          description: textOfObject(unit.name),
        });
      }
    }
  }
  return answered({
    query: { object_name: name },
    items,
    totals: { objects: items.length },
    errors: [],
  });
}

/** The hits of `name`, as the search finds them: objects of that name, and function modules. */
function hitsOf(
  name: string,
): { type: string; name: string; uri: string; package: string }[] {
  const hits: { type: string; name: string; uri: string; package: string }[] =
    [];
  if (name === 'RSTD_INC') {
    hits.push({
      type: 'PROG/I',
      name,
      uri: '/sap/bc/adt/programs/includes/rstd_inc',
      package: 'SAP_STD',
    });
  }
  for (const [type, enhancement] of SUB_ENHANCEMENTS) {
    if (enhancement !== name) continue;
    hits.push({
      type,
      name,
      uri: `/sap/bc/adt/enhancements/${type.slice('ENHO/'.length).toLowerCase()}/${name.toLowerCase()}`,
      package: 'ZFIX_SUB',
    });
  }
  for (const enhancement of ENHANCEMENTS) {
    if (enhancement.name === name) {
      hits.push({
        type: 'ENHO/XHH',
        name,
        uri: `/sap/bc/adt/enhancements/enhoxhh/${name.toLowerCase()}`,
        package: enhancement.package,
      });
    }
  }
  for (const object of [...OBJECTS, ...LISTED, ...WALK]) {
    if (object.name === name) {
      hits.push({
        type: object.type,
        name: object.name,
        uri: object.include,
        package: object.package ?? PACKAGE,
      });
    }
    for (const unit of object.units) {
      if (unit.type === 'FUGR/FF' && unit.name === name) {
        hits.push({
          type: 'FUGR/FF',
          name: unit.name,
          package: object.package ?? PACKAGE,
          uri: `/sap/bc/adt/functions/groups/${object.name.toLowerCase()}/fmodules/${unit.name.toLowerCase()}`,
        });
      }
    }
  }
  return hits;
}

/**
 * DescribeByList at detail medium, as the live system answers it: one text
 * entry per object asked, `{ name, results: [ the parsed search document ] }`,
 * the hits under `adtcore:objectReferences` / `adtcore:objectReference`.
 */
function described(args: JsonValue): McpResult {
  const objects = member(args, 'objects');
  if (!Array.isArray(objects)) return refused('objects required');
  return {
    content: objects.map((each) => {
      const name = (text(each, 'name') ?? '').toUpperCase();
      const references = hitsOf(name).map((hit) => ({
        '@': {
          'adtcore:uri': hit.uri,
          'adtcore:type': hit.type,
          'adtcore:name': hit.name,
          'adtcore:packageName': hit.package,
          'adtcore:description': textOfObject(hit.name),
        },
      }));
      const document =
        references.length === 0
          ? { '@': { 'xmlns:adtcore': 'http://www.sap.com/adt/core' } }
          : {
              'adtcore:objectReference': references,
              '@': { 'xmlns:adtcore': 'http://www.sap.com/adt/core' },
            };
      return {
        type: 'text',
        text: JSON.stringify({
          name,
          results: [
            {
              '?xml': { '@': { version: '1.0', encoding: 'utf-8' } },
              'adtcore:objectReferences': document,
            },
          ],
        }),
      };
    }),
  };
}

/** A JSON text answer: its text alone, as a route with no structured form answers. */
function textAnswer(body: { [key: string]: JsonValue }): McpResult {
  return { content: [{ type: 'text', text: JSON.stringify(body) }] };
}

/**
 * A standard include the development modified: the Modification Assistant's
 * marked blocks — an INSERT, a REPLACE (the old line kept as a comment) and
 * a DELETE of the development's request; an INSERT of a request not in the
 * system (a trace of a patch), one of another development's request, and
 * one of a task of the development's request.
 */
export const MODIFIED_TEXT = [
  '* standard include',
  '*{   INSERT         ZFXK900003         1',
  '  zcl_fix_b=>run( ).',
  '*}   INSERT',
  "  WRITE 'standard'.",
  '*{   REPLACE        ZFXK900003         2',
  "*\\  WRITE 'old'.",
  "  WRITE 'new'.",
  '*}   REPLACE',
  '*{   DELETE         ZFXK900003         3',
  "*  WRITE 'gone'.",
  '*}   DELETE',
  '*{   INSERT         ZFXK999999         1',
  "  WRITE 'a patch'.",
  '*}   INSERT',
  '*{   INSERT         ZFXK999998         1',
  "  WRITE 'another development'.",
  '*}   INSERT',
  '*{   INSERT         ZFXK900004         1',
  "  WRITE 'a task of the development'.",
  '*}   INSERT',
].join('\n');

/** A request of a note's corrections: standard objects only, none marked. */
export const NOTE_TRANSPORT = 'ZFXK900005';

/** What a request or a task is, as GetTransport answers it at terse (compact: part metadata); SAP's 404 for one the system does not hold. */
function requestOf(number: string | undefined): McpResult {
  const parent = REQUESTS[number ?? ''];
  if (number === undefined || parent === undefined) {
    return refused(JSON.stringify({ error: 'no such transport', status: 404 }));
  }
  return textAnswer(
    parent === ''
      ? {
          success: true,
          transport_number: number,
          kind: 'request',
          transport: { number },
          task_count: 1,
        }
      : {
          success: true,
          transport_number: number,
          kind: 'task',
          task: { number, parent },
          parent_request: { number: parent },
          object_count: 0,
        },
  );
}

/** The requests the system holds, each with its parent request ('' for a request). */
const REQUESTS: Readonly<Record<string, string>> = {
  ZFXK900005: '',
  ZFXK900001: '',
  ZFXK900002: 'ZFXK900001',
  ZFXK900003: '',
  ZFXK900004: 'ZFXK900003',
  ZFXK999998: '',
};

/** What each enhancement implementation names, with its usage, and its BAdIs, each with its class. */
const ENHANCEMENT_FACTS: Readonly<
  Record<
    string,
    {
      readonly objects: readonly JsonValue[];
      readonly badis?: readonly [string, string][];
    }
  >
> = {
  ZENH_LDB: {
    objects: [{ name: 'SAPDBZLDB', type: 'PROG/P', usage: 'REDO' }],
  },
  ZENH_HOOK: {
    objects: [
      // The include first: what it changes is the group the include is of.
      {
        name: 'LZFGU01',
        type: 'FUGR/I',
        usage: 'REDO',
        main_object: { name: 'ZFG', type: 'FUGR/F' },
      },
      { name: 'LZFGU01', type: 'PROG/I', usage: 'REDI' },
    ],
  },
  ZENH_BADI: {
    objects: [
      { name: 'ZCL_FIX_B', type: 'CLAS/OC', usage: 'USEO' },
      { name: 'ZES_FIX', type: 'ENHS/XSB', usage: 'EXTO' },
    ],
    badis: [['ZBADI_FIX', 'ZCL_FIX_B']],
  },
};

/** An enhancement implementation's metadata, as both sets answer part metadata; a type ADT has no read for has none. */
function enhancementMetadataOf(name: string | undefined): McpResult {
  const found = ENHANCEMENT_FACTS[name ?? ''];
  if (name === undefined || found === undefined) {
    return refused(`${name ?? ''}: no metadata to read`);
  }
  const { objects, badis } = found;
  return textAnswer({
    enhancement_name: name,
    part: 'metadata',
    metadata: {
      name,
      tool_type: badis === undefined ? 'HOOK_IMPL' : 'BADI_IMPL',
      objects: [...objects],
      ...(badis === undefined
        ? {}
        : {
            badi_implementations: badis.map(([badi, owner], at) => ({
              name: `${name}_${at + 1}`,
              badi_definition: badi,
              implementing_class: owner,
            })),
          }),
    },
  });
}

/**
 * An include's source, found among the objects' includes: on core the code
 * alone, as GetInclude answers at its default detail (measured live); on
 * compact a JSON text.
 */
function includeOf(name: string | undefined, compact: boolean): McpResult {
  const plain = includeText(name);
  if (!compact && plain !== undefined) {
    return { content: [{ type: 'text', text: plain }] };
  }
  return includeJson(name);
}

/** A note's correction of a standard include: no Modification Assistant marks. */
export const NOTE_TEXT = ['* corrected by a note', "  WRITE 'corrected'."].join(
  '\n',
);

/** The standard includes the requests carry, by name: their sources. */
const STANDARD_SOURCES: Readonly<Record<string, string>> = {
  RSTD_INC: MODIFIED_TEXT,
  RSTD_NOTE: NOTE_TEXT,
};

/** The lines the units of `object` hold of `include`, at their places, the lines between them empty; undefined for none. */
function linesIn(object: FixtureObject, include: string): string | undefined {
  const lines: string[] = [];
  for (const unit of object.units) {
    const pieces = unit.segments ?? [
      {
        kind: 'source' as const,
        include: object.include,
        firstLine: unit.firstLine,
        text: unit.text,
      },
    ];
    for (const piece of pieces) {
      if (piece.kind !== 'source' || piece.include !== include) continue;
      piece.text.split('\n').forEach((line, at) => {
        lines[piece.firstLine - 1 + at] = line;
      });
    }
  }
  return lines.length === 0
    ? undefined
    : Array.from(lines, (line) => line ?? '').join('\n');
}

/**
 * The tools that read an object's own source or a class's local include, by
 * the core tool's name and the compact object_type: the argument that names
 * the object, and the local include.
 */
const OWN_SOURCES: {
  readonly [tool: string]: { readonly named: string; readonly local?: string };
} = {
  GetProgram: { named: 'program_name' },
  PROGRAM: { named: 'program_name' },
  GetFunctionGroup: { named: 'function_group_name' },
  FUNCTION_GROUP: { named: 'function_group_name' },
  GetClass: { named: 'class_name' },
  CLASS: { named: 'class_name' },
  GetInterface: { named: 'interface_name' },
  INTERFACE: { named: 'interface_name' },
  GetLocalDefinitions: { named: 'class_name', local: 'definitions' },
  LOCAL_DEFINITIONS: { named: 'class_name', local: 'definitions' },
  GetLocalTypes: { named: 'class_name', local: 'implementations' },
  LOCAL_TYPES: { named: 'class_name', local: 'implementations' },
  GetLocalMacros: { named: 'class_name', local: 'macros' },
  LOCAL_MACROS: { named: 'class_name', local: 'macros' },
  GetLocalTestClass: { named: 'class_name', local: 'testclasses' },
  LOCAL_TEST_CLASS: { named: 'class_name', local: 'testclasses' },
};

/** Which own source a call reads: the object's name, the local include; undefined for another call. */
/**
 * Whether a call of `name` with `args` is the store's `action`: core's tool
 * of it (WriteResource, ReadResource), or compact's HandlerResource with
 * that action.
 */
export function isStoreCall(
  name: string,
  args: JsonValue,
  action: 'write' | 'read',
): boolean {
  return name === 'HandlerResource'
    ? text(args, 'action') === action
    : name === (action === 'write' ? 'WriteResource' : 'ReadResource');
}

export function ownSourceRead(
  name: string,
  args: JsonValue,
): { readonly object: string; readonly local?: string } | undefined {
  const read =
    OWN_SOURCES[
      name === 'HandlerGet' ? (text(args, 'object_type') ?? '') : name
    ];
  const object = read === undefined ? undefined : text(args, read.named);
  if (read === undefined || object === undefined) return undefined;
  if (member(args, 'part') !== undefined) return undefined;
  return {
    object,
    ...(read.local === undefined ? {} : { local: read.local }),
  };
}

/** A source as the set's tool answers it: the text (core) or a JSON text (compact). */
export const sourceAnswer = (name: string, source: string): McpResult =>
  name === 'HandlerGet'
    ? textAnswer({ success: true, part: 'source', source })
    : { content: [{ type: 'text', text: source }] };

/** SAP's refusal of a read, as a tool tells it. */
export const sapRefusal = (status: number, message: string): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify({ status, message }) }],
  isError: true,
});

/** The own source, or the local include, a call reads of a fixture object. */
function ownSource(
  name: string,
  read: { readonly object: string; readonly local?: string },
): McpResult {
  const object = objectNamed(read.object);
  if (object === undefined) return refused('no such object');
  const source =
    read.local === undefined
      ? (object.main ?? linesIn(object, object.include) ?? '')
      : linesIn(
          object,
          object.include.replace('/source/main', `/includes/${read.local}`),
        );
  return source === undefined
    ? sapRefusal(404, 'Resource does not exist.')
    : sourceAnswer(name, source);
}

/** An include's code, or undefined for none: a listed one's, else the lines a unit holds of it. */
function includeText(name: string | undefined): string | undefined {
  const standard = STANDARD_SOURCES[name?.toUpperCase() ?? ''];
  if (standard !== undefined) return standard;
  for (const object of [...OBJECTS, ...LISTED, ...WALK]) {
    for (const include of object.includes ?? []) {
      if (include.name === name?.toUpperCase()) return include.text;
    }
    const held = linesIn(
      object,
      `/sap/bc/adt/programs/includes/${name?.toLowerCase()}/source/main`,
    );
    if (held !== undefined) return held;
  }
  return undefined;
}

/** An include's source as a JSON text. */
function includeJson(name: string | undefined): McpResult {
  const source = includeText(name);
  return source === undefined
    ? refused('no such include')
    : textAnswer({
        success: true,
        include_name: name?.toUpperCase() ?? '',
        version: 'active',
        part: 'source',
        source,
      });
}

/** The transport request of the fixture: a development across the corpus. */
export const TRANSPORT = 'ZFXK900001';

/** A transport of one program, which enhancements of other developments hook into. */
export const HOOKED_TRANSPORT = 'ZFXK900007';

/** Its entries, as ReadTransportObjects answers them at detail medium. */
function transportOf(number: string | undefined): McpResult {
  if (number === DEVELOPMENT_TRANSPORT) {
    return textAnswer({
      success: true,
      transport_number: number,
      count: 4,
      objects: [
        { pgmid: 'R3TR', type: 'CLAS', name: 'ZCL_DEEP', position: null },
        { pgmid: 'R3TR', type: 'CLAS', name: 'CL_STD_X', position: null },
        { pgmid: 'LIMU', type: 'REPS', name: 'RSTD_INC', position: null },
        { pgmid: 'R3TR', type: 'ENHO', name: 'ZENH_LDB', position: null },
      ],
    });
  }
  if (number === NOTE_TRANSPORT) {
    return textAnswer({
      success: true,
      transport_number: number,
      count: 3,
      objects: [
        { pgmid: 'LIMU', type: 'REPS', name: 'RSTD_NOTE', position: null },
        {
          pgmid: 'LIMU',
          type: 'METH',
          name: `${'CL_STD_X'.padEnd(30, ' ')}RUN`,
          position: null,
        },
        { pgmid: 'LIMU', type: 'FUNC', name: 'STD_FM', position: null },
      ],
    });
  }
  if (number === HOOKED_TRANSPORT) {
    return textAnswer({
      success: true,
      transport_number: number,
      count: 1,
      objects: [
        { pgmid: 'R3TR', type: 'PROG', name: 'SAPDBZLDB', position: null },
      ],
    });
  }
  if (number === 'ZFXK999998' || number === 'ZFXK900004') {
    return textAnswer({
      success: true,
      transport_number: number,
      count: 0,
      objects: [],
    });
  }
  // A request the system does not hold: SAP's 404 in the error's JSON (measured live).
  if (number !== TRANSPORT) {
    return refused(JSON.stringify({ error: 'no such transport', status: 404 }));
  }
  const entry = (pgmid: string, type: string, name: string): JsonValue => ({
    pgmid,
    type,
    name,
    position: null,
    task: 'ZFXK900002',
  });
  const objects: JsonValue[] = [
    entry('R3TR', 'PROG', 'ZFIX_P'),
    entry('LIMU', 'METH', `${'ZCL_FIX_A'.padEnd(30, ' ')}RUN`),
    entry('LIMU', 'FUNC', 'Z_FM'),
    entry('R3TR', 'TABL', 'ZFIX_T'),
    entry('LIMU', 'REPS', 'ZFIX_P_TOP'),
  ];
  return textAnswer({
    success: true,
    transport_number: TRANSPORT,
    count: objects.length,
    objects,
  });
}

/** One use of a target, as where-used answers it: the using object and the lines it is on. */
interface FixtureUse {
  readonly user: {
    readonly object_type: string;
    readonly object_name: string;
    readonly parent_name?: string;
  };
  /** The user's package; absent, the fixture package. */
  readonly package?: string;
  readonly sites: readonly {
    readonly include: string;
    readonly line: number;
    readonly code: string;
  }[];
}

const A_INCLUDE = '/sap/bc/adt/oo/classes/zcl_fix_a/source/main';
const USE_A = '/sap/bc/adt/programs/programs/zuse_a/source/main';
const USE_TOP = '/sap/bc/adt/programs/programs/zuse_top/source/main';

/**
 * Who uses what, by `TYPE NAME` of the target (a function module as
 * GROUP|FM): `ZCL_FIX_A` uses `ZCL_FIX_B`; the program `ZUSE_A` uses
 * `ZCL_FIX_A`; `ZUSE_TOP` submits `ZUSE_A`; `ZROOT` calls `Z_FM`.
 */
export const USES: Readonly<Record<string, readonly FixtureUse[]>> = {
  'CLAS/OC ZCL_FIX_B': [
    {
      user: { object_type: 'CLAS/OC', object_name: 'ZCL_FIX_A' },
      sites: [{ include: A_INCLUDE, line: 10, code: 'zcl_fix_b=>run( ).' }],
    },
  ],
  'CLAS/OC ZCL_FIX_A': [
    {
      user: { object_type: 'PROG/P', object_name: 'ZUSE_A' },
      package: 'ZEXT_PKG',
      sites: [{ include: USE_A, line: 4, code: 'zcl_fix_a=>run( ).' }],
    },
  ],
  'PROG/P ZUSE_A': [
    {
      user: { object_type: 'PROG/P', object_name: 'ZUSE_TOP' },
      sites: [{ include: USE_TOP, line: 7, code: 'SUBMIT zuse_a AND RETURN.' }],
    },
  ],
  'FUGR/FF ZFG|Z_FM': [
    {
      user: { object_type: 'PROG/P', object_name: 'ZROOT' },
      sites: [
        {
          include: '/sap/bc/adt/programs/programs/zroot/source/main',
          line: 4,
          code: "CALL FUNCTION 'Z_FM'.",
        },
      ],
    },
  ],
};

/** The identifier SAP would give the `at`-th usage of `target` in `use`. */
const usageId = (target: string, use: FixtureUse, at: number): string =>
  `ABAPFullName;${use.user.object_name};${at};\\${target}`;

/** A usage's record, as where-used answers it at full: named by its identifier, with no line. */
function usageRecord(
  target: string,
  use: FixtureUse,
  site: FixtureUse['sites'][number],
  at: number,
): JsonValue {
  return {
    object_type: use.user.object_type,
    object_name: use.user.object_name,
    package: use.package ?? PACKAGE,
    parent: null,
    role: 'result',
    reference_uri: site.include,
    usage_information: 'gradeDirect,includeProductive',
    object_identifier: usageId(target, use, at),
  };
}

/** The source of a class or a program a use is in, where `name` reads it; undefined for any other call. */
function usedSourceOf(name: string, args: JsonValue): McpResult | undefined {
  const part = text(args, 'part') ?? 'source';
  if (part !== 'source') return undefined;
  const kind = name === 'HandlerGet' ? text(args, 'object_type') : name;
  const named = (key: string) => (text(args, key) ?? '').toLowerCase();
  if (kind === 'GetClass' || kind === 'CLASS') {
    return sourceWithUses(
      `/sap/bc/adt/oo/classes/${named('class_name')}/source/main`,
    );
  }
  if (kind === 'GetProgram' || kind === 'PROGRAM') {
    return sourceWithUses(
      `/sap/bc/adt/programs/programs/${named('program_name')}/source/main`,
    );
  }
  return undefined;
}

/** A source that holds a use, as its own read answers it: the sites' lines, the others empty; undefined for another object. */
function sourceWithUses(address: string): McpResult | undefined {
  const sites = Object.values(USES)
    .flat()
    .flatMap((use) => use.sites)
    .filter((site) => site.include === address);
  if (sites.length === 0) return undefined;
  const lines = Array.from(
    { length: Math.max(...sites.map((site) => site.line)) },
    (_, at) => {
      const site = sites.find((each) => each.line === at + 1);
      return site === undefined ? '' : `  ${site.code}`;
    },
  );
  return plain({ success: true, source: lines.join('\n') });
}

/** The lines of the usages `identifiers` name, as `object_identifiers` answers them at full. */
function usageLines(identifiers: readonly JsonValue[]): McpResult {
  const snippets = new Map<string, JsonValue>();
  for (const [target, uses] of Object.entries(USES)) {
    for (const use of uses) {
      use.sites.forEach((site, at) => {
        snippets.set(usageId(target, use, at), {
          uri: `${site.include}#start=${site.line},5;end=${site.line},20`,
          content: `  ${site.code}`,
          matches: '5-20,gradeDirect',
        });
      });
    }
  }
  const items = identifiers.map((identifier): JsonValue => {
    const snippet = snippets.get(String(identifier));
    return {
      object_type: null,
      object_name: null,
      package: null,
      parent: null,
      role: 'result',
      object_identifier: identifier,
      ...(snippet === undefined
        ? { snippets_absent: true }
        : { snippets: [snippet] }),
    };
  });
  const query = {
    target: { object_type: null, object_name: null, package: null },
    items,
    totals: { items: items.length, containers: 0 },
    errors: [],
  };
  return answered({ queries: [query], errors: [] });
}

/**
 * Where-used, as GetWhereUsed (and compact HandlerSearch where_used)
 * answers it: `objects` read together, each a query of its usages; with
 * `object_identifiers`, the lines of those usages. The handler's own answers
 * are in `impactWhereUsed.test.ts`. A function module is named GROUP|FM; its
 * plain name is refused.
 */
function whereUsed(args: JsonValue): McpResult {
  const identifiers = member(args, 'object_identifiers');
  if (Array.isArray(identifiers)) return usageLines(identifiers);
  const objects = member(args, 'objects');
  const targets: { type: string; name: string }[] = Array.isArray(objects)
    ? objects.map((each) => ({
        type: text(each, 'object_type') ?? '',
        name: text(each, 'object_name') ?? '',
      }))
    : [
        {
          type: text(args, 'object_type') ?? '',
          name: text(args, 'object_name') ?? '',
        },
      ];
  for (const target of targets) {
    // The kinds of enhancement where-used is served for; another refuses the whole call.
    if (
      target.type.startsWith('ENHO') &&
      target.type !== 'ENHO/XHH' &&
      target.type !== 'ENHO/XHB'
    ) {
      return refused(`object_type "${target.type}" is not one of`);
    }
    if (target.type === 'FUGR/FF' && !target.name.includes('|')) {
      return refused(
        'For function modules the name MUST be in the form GROUP|FM_NAME',
      );
    }
  }
  const queries: JsonValue[] = targets.map((target) => {
    const key = `${target.type} ${target.name}`;
    const items = (USES[key] ?? []).flatMap((use) =>
      use.sites.map((site, at) => usageRecord(key, use, site, at)),
    );
    return {
      target: {
        object_type: target.type,
        object_name: target.name,
        package: null,
      },
      items,
      totals: {
        items: items.length,
        containers: 0,
        references_sap: items.length,
        references_returned: items.length,
      },
      errors: [],
    };
  });
  return answered({ queries, errors: [] });
}

/**
 * The packages: the structure package ZFIX_STRUCT above the main package
 * ZFIX_MAIN, which holds ZFIX_PKG and ZFIX_SUB — the development's
 * hierarchy. ZOTHER_PKG, ZEXT_PKG and the standard SAP_* packages are
 * outside it.
 */
const PACKAGES: Readonly<
  Record<string, { type: string; super?: string; subs: readonly string[] }>
> = {
  ZFIX_STRUCT: { type: 'structure', subs: ['ZFIX_MAIN'] },
  ZFIX_MAIN: {
    type: 'main',
    super: 'ZFIX_STRUCT',
    subs: ['ZFIX_PKG', 'ZFIX_SUB'],
  },
  ZFIX_PKG: { type: 'development', super: 'ZFIX_MAIN', subs: [] },
  ZFIX_SUB: { type: 'development', super: 'ZFIX_MAIN', subs: [] },
  ZOTHER_PKG: { type: 'development', subs: [] },
  ZEXT_PKG: { type: 'development', subs: [] },
  SAP_LDB: { type: 'development', subs: [] },
  SAP_STD: { type: 'development', subs: [] },
};

/** A package's metadata, as GetPackage answers it at detail medium. */
function packageOf(name: string | undefined): McpResult {
  const facts = PACKAGES[name ?? ''];
  if (facts === undefined) return refused('no such package');
  return textAnswer({
    success: true,
    metadata: {
      name: name ?? '',
      description: `The text of ${name ?? ''}`,
      package_type: facts.type,
      ...(facts.super === undefined ? {} : { super_package: facts.super }),
      sub_packages: facts.subs.map((sub) => ({
        name: sub,
        description: sub,
      })),
    },
  });
}

/** The request the development's root was changed in: it also holds ZCL_DEEP and, locked with it, the standard CL_STD_X. */
export const DEVELOPMENT_TRANSPORT = 'ZFXK900003';

/** The root's version history (GetObjectVersions, HandlerVersionHistory list, detail medium): its request. */
function versionsOf(name: string | undefined): McpResult {
  if (name !== 'ZROOT') {
    return textAnswer({
      object_type: 'program',
      object_name: name ?? '',
      versions: [],
    });
  }
  return textAnswer({
    object_type: 'program',
    object_name: 'ZROOT',
    versions: [
      {
        versionId: '00001',
        author: 'DEVELOPER',
        transportRequest: DEVELOPMENT_TRANSPORT,
      },
    ],
  });
}

/** The object type a host's `object_type` names, per set. */
const CORE_HOSTS: Readonly<Record<string, string>> = {
  program: 'PROG/P',
  class: 'CLAS/OC',
  function_group: 'FUGR/F',
  include: 'PROG/I',
};
const COMPACT_HOSTS: Readonly<Record<string, string>> = {
  PROGRAM: 'PROG/P',
  CLASS: 'CLAS/OC',
  FUNCTION_GROUP: 'FUGR/F',
  INCLUDE: 'PROG/I',
};

/**
 * The enhancement implementations hooking the standard program SAPDBZLDB:
 * ZENH_LDB, in the development's request; ZENH_FOREIGN, in a package
 * outside the development and in none of its requests. The standard function
 * group STD carries two of the development's packages whose sources its
 * bindings leave out: ZENH_BARE, read by its name, and ZENH_LOST, which no
 * read answers.
 */
const ENHANCEMENTS: readonly {
  readonly name: string;
  readonly host: string;
  readonly package: string;
  readonly source?: string;
}[] = [
  { name: 'ZENH_BARE', host: 'STD', package: 'ZFIX_SUB' },
  { name: 'ZENH_LOST', host: 'STD', package: 'ZFIX_SUB' },
  {
    name: 'ZENH_LDB',
    host: 'SAPDBZLDB',
    package: 'ZOTHER_PKG',
    source: "  CALL FUNCTION 'Z_FM'.",
  },
  {
    name: 'ZENH_FOREIGN',
    host: 'SAPDBZLDB',
    package: 'ZOTHER_PKG',
    source: "  WRITE 'foreign'.",
  },
];

/**
 * GetEnhancements at detail medium: an object's enhancement implementations,
 * each with its source where the document carries one. The object must be of
 * the type asked: a function group asked as a program is none.
 */
function enhancementsOf(
  type: string | undefined,
  name: string | undefined,
): McpResult {
  // One the fixture has no object for, an include above all, has nothing in its list.
  const known = objectNamed(name)?.type;
  if (type === undefined || (known !== undefined && known !== type)) {
    return refused(`${name ?? ''}: no such object of that type`);
  }
  const enhancements = ENHANCEMENTS.filter((each) => each.host === name).map(
    (each) => ({
      name: each.name,
      type: 'ENHO',
      ...(each.source === undefined ? {} : { sourceCode: each.source }),
      anchors: [anchorOf(each.host)],
    }),
  );
  return textAnswer({
    object_name: name ?? '',
    object_type: 'program',
    detailed: false,
    total_enhancements: enhancements.length,
    enhancements,
  });
}

/** The place a played plug-in hooks `host` at. */
const anchorOf = (host: string): JsonValue => ({
  full_name: 'PR:PLAYED:EI',
  mode: 'static',
  replacing: false,
  position_uri: `/sap/bc/adt/programs/programs/${host.toLowerCase()}/source/main#start=1,0`,
});

/**
 * GetEnhancements with a list, at detail medium: one entry per object, in
 * the order asked — its answer, or its name and type with the error.
 */
function enhancementsOfEach(
  args: JsonValue,
  hosts: Readonly<Record<string, string>>,
): McpResult {
  const objects = member(args, 'objects');
  if (!Array.isArray(objects)) return refused('give objects');
  const entries = objects.map((each): JsonValue => {
    const object_type = text(each, 'object_type') ?? '';
    const object_name = text(each, 'object_name') ?? '';
    const answer = enhancementsOf(hosts[object_type], object_name);
    const words = text(answer.content[0] ?? null, 'text') ?? '';
    return answer.isError === true
      ? { object_name, object_type, error: words }
      : JSON.parse(words);
  });
  return { content: [{ type: 'text', text: JSON.stringify(entries) }] };
}

/**
 * Several packages' contents read together (`package_names`): what the
 * development's hierarchy holds besides its code — ZFIX_SUB holds the
 * enhancement implementation ZENH_PKG.
 */
const SUB_ENHANCEMENTS: readonly [string, string][] = [
  ['ENHO/XH', 'ZENH_PKG'],
  ['ENHO/XHH', 'ZENH_HOOK'],
  ['ENHO/XHB', 'ZENH_BADI'],
];

/**
 * GetEnhancementImpl under `enhoxhh`: a source code plugin's code by its
 * name; a class enhancement and a BAdI implementation have none to read
 * (measured live).
 */
function enhancementImplOf(
  name: string | undefined,
  spot: string | undefined,
): McpResult {
  if (spot !== 'enhoxhh')
    return refused(`${name ?? ''}: read it with enhancement_spot "enhoxhh"`);
  const source = HOOK_SOURCES[name ?? ''];
  if (source === undefined) return refused(`${name ?? ''}: no source to read`);
  return plain({
    enhancement_spot: 'enhoxhh',
    enhancement_name: name ?? '',
    source_code: source,
  });
}

/** The source code plugins GetEnhancementImpl reads, by name. */
const HOOK_SOURCES: Readonly<Record<string, string>> = {
  ZENH_BARE: "  WRITE 'bare'.",
  ZENH_HOOK: '  zcl_fix_a=>run( ).',
  ZENH_LDB: "  CALL FUNCTION 'Z_FM'.",
};

function hierarchyContents(names: JsonValue | undefined): McpResult {
  if (!Array.isArray(names)) return refused('package_names: a list');
  return answered({
    packages: names.map((name) => ({
      package_name: String(name),
      items:
        name === 'ZFIX_SUB'
          ? // SAP's package list files every kind of them under ENHO/XH.
            SUB_ENHANCEMENTS.map(([, enhancement]) => ({
              object_type: 'ENHO/XH',
              object_name: enhancement,
              package: 'ZFIX_SUB',
              parent: null,
              role: 'result',
              is_package: false,
            }))
          : [],
      totals: { objects: name === 'ZFIX_SUB' ? SUB_ENHANCEMENTS.length : 0 },
      errors: [],
    })),
    errors: [],
  });
}
