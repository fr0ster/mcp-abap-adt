/**
 * The fixture corpus of the analytics suites: a package `ZFIX_PKG` holding
 * two classes, a program and a table, served by a fake of the tools the
 * analytics scripts call — core (`GetPackageContents`, `GetObjectOutline`,
 * `GetSourcePart`) and compact (`HandlerGet` `contents`,
 * `HandlerGetPartial`), and the resource tools over a store in memory.
 *
 * - `ZCL_FIX_A=>RUN` calls `ZCL_FIX_B=>RUN`;
 * - `ZFIX_P`'s `START-OF-SELECTION` calls its FORM `F1` by `PERFORM f1`
 *   and a function module by a name in a variable (`CALL FUNCTION lv_name`).
 *
 * The answers carry what the scripts read of the real tools' structured
 * answers (`structuredContent.answer`, `kind: 'answer'`, its `data`).
 * Made-up names only.
 */
import type {
  JsonValue,
  McpResult,
} from '../../../../script-runs/src/runner/wire';

/** One unit of code: what its outline element and its part answer. */
export interface FixtureUnit {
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
  readonly type: 'CLAS/OC' | 'PROG/P';
  readonly compact: 'CLASS' | 'PROGRAM';
  readonly name: string;
  readonly include: string;
  readonly units: readonly FixtureUnit[];
  readonly declarations: readonly string[];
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
  return OBJECTS.find((object) => object.name === name);
}

function outline(object: FixtureObject): McpResult {
  const elements: JsonValue[] = object.units.map((unit) => ({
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
  });
}

function sourceParts(object: FixtureObject, targets: JsonValue): McpResult {
  if (!Array.isArray(targets)) return refused('targets: an array');
  const parts: JsonValue[] = [];
  targets.forEach((target, index) => {
    const unit = object.units.find((each) => each.ref === text(target, 'ref'));
    if (unit === undefined) return;
    parts.push({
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
    });
  });
  return answered({
    object: { object_type: object.type, object_name: object.name },
    version: 'active',
    parts,
    errors: [],
  });
}

/**
 * The fake server: answers each tool the analytics scripts call, keeps the
 * resources written, and refuses any other tool or object.
 */
export class FixtureServer {
  readonly calls: RecordedCall[] = [];
  readonly resources = new Map<string, StoredResource>();
  private next = 1;

  answer(name: string, args: JsonValue): McpResult {
    switch (name) {
      case 'GetPackageContents':
        return text(args, 'package_name') === PACKAGE
          ? packageContents()
          : refused('no such package');
      case 'HandlerGet':
        return text(args, 'object_type') === 'PACKAGE' &&
          text(args, 'part') === 'contents' &&
          text(args, 'package_name') === PACKAGE
          ? packageContents()
          : refused('HandlerGet: not served by the fixture');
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
          ? outline(object)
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

  /** The resource whose description is `description`; it must be one. */
  described(description: string): StoredResource | undefined {
    return [...this.resources.values()].find(
      (resource) => resource.description === description,
    );
  }
}
