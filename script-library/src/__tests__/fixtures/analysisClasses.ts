/**
 * The fixture of `analysis/<set>/classes.js`: two made-up classes and the
 * interfaces they implement, served by a fake of the reads the script makes —
 * core (`GetClass`, `GetLocalDefinitions`, `GetLocalTypes`, `GetLocalMacros`,
 * `GetLocalTestClass`, `GetInterface`, `GetObjectOutline` at `detail:
 * medium`) and compact (`HandlerGet`, `HandlerGetPartial`'s index view) — over the same
 * texts, and the resource tools of `FixtureServer`.
 *
 * - `ZCL_FIX_ORDER` inherits from `ZCL_FIX_BASE` (not given), implements
 *   `ZIF_FIX_ORDER` (its method `PLACE` through an alias), uses
 *   `ZCL_FIX_STORE` through `ZIF_FIX_STORE` and names it as its friend; a
 *   local class `LCL_COUNTER` (defined in the local definitions, implemented
 *   in the local implementations), a test double and a test class, and a
 *   comment that names `ZCL_FIX_STORE` in `PLACE`.
 * - `ZCL_FIX_STORE` implements `ZIF_FIX_STORE`; SAP answers 404 for its test
 *   classes include (it has none) and 500 for its local definitions.
 * - `ZCL_FIX_MISSING` does not exist: SAP answers 404 for it.
 *
 * The outline's elements are kept as a flat list, from which each tool's
 * answer is made: each element's lines are its definition or implementation block, a
 * chained declaration's from the chain's first line; SAP lists a nested
 * structure's component and the `END` of an `END OF` as attributes too.
 * Made-up names only.
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type {
  JsonValue,
  McpResult,
} from '../../../../script-runs/src/runner/wire';
import { FixtureServer } from './analysisCorpus';
import { legacyRead } from './legacyRead';

/** The texts of each class's includes, line by line. */
export const ORDER_MAIN = [
  'CLASS zcl_fix_order DEFINITION',
  '  PUBLIC',
  '  INHERITING FROM zcl_fix_base',
  '  FINAL',
  '  CREATE PUBLIC',
  '  GLOBAL FRIENDS zcl_fix_store.',
  '',
  '  PUBLIC SECTION.',
  '    INTERFACES zif_fix_order.',
  '',
  '    ALIASES place FOR zif_fix_order~place.',
  '',
  '    CONSTANTS: BEGIN OF gc_state,',
  "                 open   TYPE c LENGTH 1 VALUE 'O',",
  "                 closed TYPE c LENGTH 1 VALUE 'C',",
  '               END OF gc_state.',
  '',
  '    EVENTS placed EXPORTING VALUE(ev_id) TYPE i.',
  '',
  '    METHODS constructor',
  '      IMPORTING',
  '        io_store TYPE REF TO zif_fix_store. " the store, never a copy, or a list',
  '',
  '  PROTECTED SECTION.',
  '    TYPES ty_ids TYPE STANDARD TABLE OF i WITH EMPTY KEY.',
  '',
  '  PRIVATE SECTION.',
  '    DATA: mo_store TYPE REF TO zif_fix_store,',
  "          mv_note  TYPE string VALUE 'a, b'.",
  '    CLASS-METHODS next_id RETURNING VALUE(rv_id) TYPE i.',
  'ENDCLASS.',
  '',
  '',
  '',
  'CLASS zcl_fix_order IMPLEMENTATION.',
  '  METHOD constructor.',
  '    super->constructor( ).',
  '    mo_store = io_store.',
  '  ENDMETHOD.',
  '',
  '  METHOD place.',
  '    DATA(lv_id) = next_id( ).',
  '    mo_store->save( lv_id ). " not zcl_fix_store=>gv_count',
  '    RAISE EVENT placed EXPORTING ev_id = lv_id.',
  '  ENDMETHOD.',
  '',
  '  METHOD next_id.',
  '    rv_id = lcl_counter=>next( ).',
  '  ENDMETHOD.',
  'ENDCLASS.',
];

export const ORDER_DEFINITIONS = [
  '*"* use this source file for any type of declarations',
  'CLASS lcl_counter DEFINITION.',
  '  PUBLIC SECTION.',
  '    CLASS-METHODS next RETURNING VALUE(rv_next) TYPE i.',
  'ENDCLASS.',
];

export const ORDER_IMPLEMENTATIONS = [
  'CLASS lcl_counter IMPLEMENTATION.',
  '  METHOD next.',
  '    rv_next = 1.',
  '  ENDMETHOD.',
  'ENDCLASS.',
];

export const ORDER_TESTCLASSES = [
  'CLASS ltcl_order DEFINITION DEFERRED.',
  'CLASS zcl_fix_order DEFINITION LOCAL FRIENDS ltcl_order.',
  '',
  'CLASS ltd_store DEFINITION FOR TESTING.',
  '  PUBLIC SECTION.',
  '    INTERFACES zif_fix_store PARTIALLY IMPLEMENTED.',
  'ENDCLASS.',
  '',
  'CLASS ltd_store IMPLEMENTATION.',
  '  METHOD zif_fix_store~save.',
  '  ENDMETHOD.',
  'ENDCLASS.',
  '',
  'CLASS ltcl_order DEFINITION FINAL FOR TESTING',
  '  DURATION SHORT RISK LEVEL HARMLESS.',
  '  PRIVATE SECTION.',
  '    DATA cut TYPE REF TO zcl_fix_order.',
  '    METHODS place_saves FOR TESTING.',
  'ENDCLASS.',
  '',
  'CLASS ltcl_order IMPLEMENTATION.',
  '  METHOD place_saves.',
  '    cut = NEW #( NEW ltd_store( ) ).',
  '    cut->place( ).',
  '  ENDMETHOD.',
  'ENDCLASS.',
];

export const STORE_MAIN = [
  'CLASS zcl_fix_store DEFINITION',
  '  PUBLIC',
  '  CREATE PUBLIC.',
  '',
  '  PUBLIC SECTION.',
  '    INTERFACES zif_fix_store.',
  '    CLASS-DATA gv_count TYPE i READ-ONLY.',
  'ENDCLASS.',
  '',
  '',
  '',
  'CLASS zcl_fix_store IMPLEMENTATION.',
  '  METHOD zif_fix_store~save.',
  '    gv_count = gv_count + 1.',
  '  ENDMETHOD.',
  'ENDCLASS.',
];

export const ORDER_INTERFACE = [
  'INTERFACE zif_fix_order',
  '  PUBLIC.',
  '  METHODS place',
  '    RAISING cx_static_check.',
  'ENDINTERFACE.',
];

export const STORE_INTERFACE = [
  'INTERFACE zif_fix_store',
  '  PUBLIC.',
  '  METHODS save IMPORTING iv_id TYPE i.',
  'ENDINTERFACE.',
];

/** The local includes' template comment, as SAP creates them. */
const TEMPLATE = [
  '*"* use this source file for any macro definitions you need',
];

const classAddress = (name: string, include: string): string =>
  include === 'main'
    ? `/sap/bc/adt/oo/classes/${name.toLowerCase()}/source/main`
    : `/sap/bc/adt/oo/classes/${name.toLowerCase()}/includes/${include}`;

/** An element of the parts view. */
function element(
  owner: string,
  type: string,
  name: string,
  scope: readonly string[],
  include: string,
  lines: readonly [number, number] | undefined,
  side: 'definition' | 'implementation' = 'definition',
): JsonValue {
  const address = owner.startsWith('ZIF')
    ? `/sap/bc/adt/oo/interfaces/${owner.toLowerCase()}/source/main`
    : classAddress(owner, include);
  if (lines === undefined) {
    return {
      type,
      name,
      scope: [...scope],
      include: address,
      readable: false,
      informational: 'informational',
    };
  }
  return {
    type,
    name,
    scope: [...scope],
    include: address,
    readable: true,
    first_line: lines[0],
    last_line: lines[1],
    address: { include: address, type, name, scope: [...scope], side },
    ref: `ref-${owner}-${type}-${name}-${side}`,
  };
}

const O = 'ZCL_FIX_ORDER';
const S = 'ZCL_FIX_STORE';

/** The parts view of each class and interface. */
export const PARTS: Readonly<Record<string, readonly JsonValue[]>> = {
  [O]: [
    element(O, 'CLAS/OC', O, [], 'main', [1, 31]),
    element(O, 'CLAS/OC', O, [], 'main', [35, 50], 'implementation'),
    element(O, 'CLAS/OF', S, [O], 'main', undefined),
    element(O, 'CLAS/OR', 'ZIF_FIX_ORDER', [O], 'main', [9, 9]),
    element(O, 'CLAS/OB', 'PLACE', [O], 'main', [11, 11]),
    element(O, 'CLAS/OA', 'GC_STATE', [O], 'main', [13, 13]),
    // SAP's outline lists a component of the structure, and the END of its END OF.
    element(O, 'CLAS/OA', 'OPEN', [O], 'main', [13, 14]),
    element(O, 'CLAS/OA', 'END', [O], 'main', [13, 16]),
    element(O, 'CLAS/OE', 'PLACED', [O], 'main', [18, 18]),
    element(O, 'CLAS/OM', 'CONSTRUCTOR', [O], 'main', [20, 22]),
    element(
      O,
      'CLAS/OM',
      'CONSTRUCTOR',
      [O],
      'main',
      [36, 39],
      'implementation',
    ),
    element(O, 'CLAS/OT', 'TY_IDS', [O], 'main', [25, 25]),
    element(O, 'CLAS/OA', 'MO_STORE', [O], 'main', [28, 28]),
    element(O, 'CLAS/OA', 'MV_NOTE', [O], 'main', [28, 29]),
    element(O, 'CLAS/OM', 'NEXT_ID', [O], 'main', [30, 30]),
    element(O, 'CLAS/OM', 'NEXT_ID', [O], 'main', [47, 49], 'implementation'),
    element(O, 'CLAS/OM', 'PLACE', [O], 'main', [41, 45], 'implementation'),
    element(O, 'CLAS/OCL', 'LCL_COUNTER', [], 'definitions', [2, 5]),
    element(
      O,
      'CLAS/OCL',
      'LCL_COUNTER',
      [],
      'implementations',
      [1, 5],
      'implementation',
    ),
    element(O, 'CLAS/OLD', 'NEXT', ['LCL_COUNTER'], 'definitions', [4, 4]),
    element(
      O,
      'CLAS/OLD',
      'NEXT',
      ['LCL_COUNTER'],
      'implementations',
      [2, 4],
      'implementation',
    ),
    element(O, 'CLAS/OCL', 'LTD_STORE', [], 'testclasses', [4, 7]),
    element(
      O,
      'CLAS/OCL',
      'LTD_STORE',
      [],
      'testclasses',
      [9, 12],
      'implementation',
    ),
    element(
      O,
      'CLAS/OLN',
      'ZIF_FIX_STORE',
      ['LTD_STORE'],
      'testclasses',
      [6, 6],
    ),
    element(
      O,
      'CLAS/OLD',
      'ZIF_FIX_STORE~SAVE',
      ['LTD_STORE'],
      'testclasses',
      [10, 11],
      'implementation',
    ),
    element(O, 'CLAS/OCL', 'LTCL_ORDER', [], 'testclasses', [14, 19]),
    element(
      O,
      'CLAS/OCL',
      'LTCL_ORDER',
      [],
      'testclasses',
      [21, 26],
      'implementation',
    ),
    element(O, 'CLAS/OLA', 'CUT', ['LTCL_ORDER'], 'testclasses', [17, 17]),
    element(
      O,
      'CLAS/OLD',
      'PLACE_SAVES',
      ['LTCL_ORDER'],
      'testclasses',
      [18, 18],
    ),
    element(
      O,
      'CLAS/OLD',
      'PLACE_SAVES',
      ['LTCL_ORDER'],
      'testclasses',
      [22, 25],
      'implementation',
    ),
    element(O, 'CLAS/OLF', 'LTCL_ORDER', [], 'testclasses', undefined),
  ],
  [S]: [
    element(S, 'CLAS/OC', S, [], 'main', [1, 8]),
    element(S, 'CLAS/OC', S, [], 'main', [12, 16], 'implementation'),
    element(S, 'CLAS/OR', 'ZIF_FIX_STORE', [S], 'main', [6, 6]),
    element(S, 'CLAS/OA', 'GV_COUNT', [S], 'main', [7, 7]),
    element(
      S,
      'CLAS/OM',
      'ZIF_FIX_STORE~SAVE',
      [S],
      'main',
      [13, 15],
      'implementation',
    ),
  ],
  ZIF_FIX_ORDER: [
    element('ZIF_FIX_ORDER', 'INTF/OI', 'ZIF_FIX_ORDER', [], 'main', [1, 5]),
    element(
      'ZIF_FIX_ORDER',
      'INTF/IO',
      'PLACE',
      ['ZIF_FIX_ORDER'],
      'main',
      [3, 4],
    ),
  ],
  ZIF_FIX_STORE: [
    element('ZIF_FIX_STORE', 'INTF/OI', 'ZIF_FIX_STORE', [], 'main', [1, 4]),
    element(
      'ZIF_FIX_STORE',
      'INTF/IO',
      'SAVE',
      ['ZIF_FIX_STORE'],
      'main',
      [3, 3],
    ),
  ],
};

/** The class metadata document, as SAP answers it (shortened). */
function metadataOf(name: string): string {
  const description = name === O ? 'Orders &amp; their places' : 'The store';
  const tests = name === O ? 'true' : 'false';
  return `<?xml version="1.0" encoding="utf-8"?><class:abapClass class:final="true" class:category="generalObjectType" class:hasTests="${tests}" adtcore:responsible="FIXDEV" adtcore:name="${name}" adtcore:type="CLAS/OC" adtcore:changedAt="2026-01-02T10:00:00Z" adtcore:createdAt="2025-12-01T00:00:00Z" adtcore:changedBy="FIXDEV" adtcore:createdBy="FIXDEV" adtcore:description="${description}" xmlns:class="http://www.sap.com/adt/oo/classes"><adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/zfix_pkg" adtcore:type="DEVC/K" adtcore:name="ZFIX_PKG"/><class:include class:includeType="definitions" adtcore:name="" adtcore:description="not the class's"/></class:abapClass>`;
}

/** What each class's includes answer: their lines, or SAP's status. */
export type IncludeAnswers = Readonly<
  Record<string, Readonly<Record<string, readonly string[] | number>>>
>;

/** Each class's include texts by the script's include kind; absent: SAP answers 404, a number: that status. */
const INCLUDES: IncludeAnswers = {
  [O]: {
    main: ORDER_MAIN,
    definitions: ORDER_DEFINITIONS,
    implementations: ORDER_IMPLEMENTATIONS,
    macros: TEMPLATE,
    testclasses: ORDER_TESTCLASSES,
  },
  [S]: {
    main: STORE_MAIN,
    definitions: 500,
    implementations: TEMPLATE,
    macros: TEMPLATE,
    testclasses: 404,
  },
};

const INTERFACES: Readonly<Record<string, readonly string[]>> = {
  ZIF_FIX_ORDER: ORDER_INTERFACE,
  ZIF_FIX_STORE: STORE_INTERFACE,
};

/** The include kind each core tool and compact object type reads. */
const CORE_INCLUDES: Readonly<Record<string, string>> = {
  GetClass: 'main',
  GetLocalDefinitions: 'definitions',
  GetLocalTypes: 'implementations',
  GetLocalMacros: 'macros',
  GetLocalTestClass: 'testclasses',
};
const COMPACT_INCLUDES: Readonly<Record<string, string>> = {
  CLASS: 'main',
  LOCAL_DEFINITIONS: 'definitions',
  LOCAL_TYPES: 'implementations',
  LOCAL_MACROS: 'macros',
  LOCAL_TEST_CLASS: 'testclasses',
};

function member(value: JsonValue, key: string): string | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const found = value[key];
  return typeof found === 'string' ? found : undefined;
}

/** A list a JSON object holds under `key`; none: empty. */
function list(value: JsonValue, key: string): readonly JsonValue[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  const found = value[key];
  return Array.isArray(found) ? found : [];
}

/** A number a JSON object holds under `key`, or `undefined`. */
function count(value: JsonValue, key: string): number | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const found = value[key];
  return typeof found === 'number' ? found : undefined;
}

/** The side an element's address states. */
function sideOf(part: JsonValue): string | undefined {
  if (part === null || typeof part !== 'object' || Array.isArray(part)) {
    return undefined;
  }
  const address = part.address;
  return address === undefined ? undefined : member(address, 'side');
}

function plain(data: { [key: string]: JsonValue }): McpResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

/** A refusal as a read tool answers SAP's status: its JSON error with `status` and SAP's text. */
function sapRefused(status: number, words: string): McpResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          message: `Request failed with status code ${status}`,
          origin: 'connection',
          status,
          messages: [{ type: 'E', text: words }],
        }),
      },
    ],
    isError: true,
  };
}

/** A component of the outline with its links, as `GetObjectOutline` answers it at `detail: medium`. */
interface Component {
  readonly type: string;
  readonly name: string;
  readonly links: JsonValue[];
  readonly children: Component[];
}

/** The outline of `PARTS[name]` as core answers it without a view: its tree, each block of an element a link. */
function treeOf(name: string): JsonValue {
  const root: Component = {
    type: name.startsWith('ZIF') ? 'INTF/OI' : 'CLAS/OC',
    name,
    links: [],
    children: [],
  };
  for (const part of PARTS[name] ?? []) {
    const type = member(part, 'type') ?? '';
    const own = member(part, 'name') ?? '';
    const outer = list(part, 'scope').at(-1);
    const parent =
      root.children.find(
        (each) => each.name === outer && each.type === 'CLAS/OCL',
      ) ?? root;
    let made =
      type === root.type
        ? root
        : parent.children.find(
            (each) => each.type === type && each.name === own,
          );
    if (made === undefined) {
      made = { type, name: own, links: [], children: [] };
      parent.children.push(made);
    }
    const source = member(part, 'include') ?? '';
    const first = count(part, 'first_line');
    const last = count(part, 'last_line');
    const side = sideOf(part);
    made.links.push(
      first === undefined || last === undefined || side === undefined
        ? { rel: 'definitionIdentifier', source }
        : {
            rel: `${side}Block`,
            source,
            start: { line: first, column: 0 },
            end: { line: last, column: 8 },
          },
    );
  }
  const json = (each: Component): JsonValue => ({
    name: each.name,
    type: each.type,
    links: each.links,
    children: each.children.map(json),
  });
  return json(root);
}

/** The index view of `PARTS[name]`, as compact answers it: each include once, no side stated. */
function indexOf(name: string): { [key: string]: JsonValue } {
  const includes: string[] = [];
  const elements = (PARTS[name] ?? []).map((part): JsonValue => {
    const include = member(part, 'include') ?? '';
    if (!includes.includes(include)) includes.push(include);
    const scope = list(part, 'scope');
    const first = count(part, 'first_line');
    const last = count(part, 'last_line');
    return {
      type: member(part, 'type') ?? '',
      name: member(part, 'name') ?? '',
      ...(scope.length === 0 ? {} : { scope: [...scope] }),
      include: includes.indexOf(include),
      ...(first === undefined || last === undefined
        ? { readable: false, informational: 'informational' }
        : { first_line: first, last_line: last }),
    };
  });
  return { view: 'index', includes, elements };
}

/** The fake: the class reads of both sets over the texts above, the rest `FixtureServer`'s. */
export class ClassesServer extends FixtureServer {
  /** With `includes`, those includes answer what it says. */
  constructor(private readonly includes: IncludeAnswers = {}) {
    super();
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    // A compact HandlerRead call is answered as the read it replaced.
    const legacy = legacyRead(name, args);
    if (legacy.name !== name) return this.answer(legacy.name, legacy.args);
    const objectType = member(args, 'object_type');
    if (name === 'GetObjectOutline' || name === 'HandlerGetPartial') {
      const objectName = member(args, 'object_name') ?? '';
      if (PARTS[objectName] === undefined) {
        return sapRefused(404, `no outline of ${objectName}`);
      }
      const view = member(args, 'view');
      if (name === 'HandlerGetPartial' && view === 'index') {
        return plain(indexOf(objectName));
      }
      if (
        name === 'GetObjectOutline' &&
        view === undefined &&
        member(args, 'detail') === 'medium'
      ) {
        return plain({ success: true, outline: treeOf(objectName) });
      }
      // The parts view reads the sources once more for its declaration texts.
      return sapRefused(400, 'the fixture serves no view that reads sources');
    }
    if (
      name === 'GetInterface' ||
      (name === 'HandlerGet' && objectType === 'INTERFACE')
    ) {
      const intf = INTERFACES[member(args, 'interface_name') ?? ''];
      if (intf === undefined) return sapRefused(404, 'no interface');
      return plain({ source: intf.join('\n') });
    }
    const kind =
      name === 'HandlerGet'
        ? COMPACT_INCLUDES[objectType ?? '']
        : CORE_INCLUDES[name];
    if (kind !== undefined) {
      const className = member(args, 'class_name') ?? '';
      const includes = INCLUDES[className];
      if (includes === undefined) {
        return sapRefused(
          404,
          `Resource CLASS ${className.toLowerCase()} does not exist.`,
        );
      }
      if (member(args, 'part') === 'metadata') {
        return plain({ metadata: metadataOf(className) });
      }
      const text = this.includes[className]?.[kind] ?? includes[kind];
      if (text === undefined || text === 404) {
        return sapRefused(404, 'Resource does not exist.');
      }
      if (typeof text === 'number') {
        return sapRefused(text, 'The include could not be read.');
      }
      return plain({ source: text.join('\r\n') });
    }
    return super.answer(name, args);
  }
}

/** The fake over a served class: its outline from the handlers, each source a read of the connection. */
export class ServedClass extends FixtureServer {
  constructor(private readonly servedClass: IAbapConnection) {
    super(servedClass);
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    // A compact HandlerRead call is answered as the read it replaced; its
    // outline by the served HandlerRead itself.
    const legacy = legacyRead(name, args);
    if (legacy.name === 'HandlerGetPartial') return super.answer(name, args);
    if (legacy.name !== name) return this.answer(legacy.name, legacy.args);
    const kind =
      name === 'HandlerGet'
        ? COMPACT_INCLUDES[member(args, 'object_type') ?? '']
        : CORE_INCLUDES[name];
    if (kind === undefined) return super.answer(name, args);
    const className = member(args, 'class_name') ?? '';
    if (member(args, 'part') === 'metadata') {
      return plain({ metadata: metadataOf(className) });
    }
    if (kind === 'macros' || kind === 'testclasses') {
      return sapRefused(404, 'Resource does not exist.');
    }
    const read = await this.servedClass.makeAdtRequest({
      method: 'GET',
      url: classAddress(className, kind),
      timeout: 0,
    });
    return plain({ source: String(read.data) });
  }
}
