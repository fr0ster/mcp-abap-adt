/**
 * The granular reads (spec 2026-12-17, decision 1): a model reads a large
 * object by its units — a list of the units' names first, then one unit by
 * name — instead of the outline's parts view and whole reads. Thin wrappers
 * over the source-parts reads: a unit is `GetSourcePart`'s part at an
 * address the tool builds (a method on a fixed side, an event, a form, the
 * function module, the class itself on its definition side), answered as
 * `GetSourcePart` answers one part, a refusal of it (`not_found` above all)
 * the call's error answer. A unit's range is given in its include's
 * numbering, as a list gives a unit's first and last line.
 *
 * A list answers the units' names grouped by include, each with its first
 * and last line where located — nothing else: no ref, no address, no
 * interface text. A method's lines come from the class's outline (SAP
 * positions it); an event's or a form's from locating every one of them in
 * one `part` call over the outline already read (the read buffer keeps the
 * includes for the unit reads that follow).
 */

import type { AdtReadVersion, AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { AdtCodes } from '../../../lib/adtProjections';
import { answerThrown, type McpResult } from '../../../lib/answer';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  cutSource,
  numberedLines,
  withLfLineEnds,
} from '../../../lib/handlers/sourceRange';
import type { AnswerObject } from '../../../lib/json';
import { refusalAnswer } from '../../../lib/sourceParts/answers';
import {
  callMembersOf,
  codeAnalyzerOf,
} from '../../../lib/sourceParts/codeAnalyzer';
import {
  ELEMENT_TYPES,
  type ElementType,
} from '../../../lib/sourceParts/elementTypes';
import { unitsOf } from '../../../lib/sourceParts/includeUnits';
import { legacyRefusal } from '../../../lib/sourceParts/legacy';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type {
  OutlineElement,
  Side,
  SourceObject,
  SourceOutline,
  Target,
} from '../../../lib/sourceParts/types';
import type { AnswerDetail } from '../../../lib/strategies/detail';
import {
  identity,
  listingStructure,
  structuredLocatedFailure,
  withStructuredFailure,
} from '../../../lib/structuredAnswers';
import { return_error } from '../../../lib/utils';
import {
  type PartRange,
  type PartsReadOptions,
  readSourceParts,
} from './handleGetSourcePart';

/** What a program is read as. */
const PROGRAM_TYPE = 'PROG/P' satisfies AdtTypeCode;

/** A unit read's line range, in its include's numbering. */
export const UNIT_RANGE_SHAPE = {
  start_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "First line to read, inside the unit, in the numbering of the answer's first_line and last_line (the include's).",
    ),
  end_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'Inclusive last line to read, inside the unit, in the same numbering.',
    ),
};

/**
 * A method read's line range, counted from its METHOD statement: a class is
 * one include to ADT and one per method to SAP's runtime, whose short dumps
 * and debugger count a method's lines so.
 */
export const METHOD_RANGE_SHAPE = {
  start_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "First line to read, counted from the METHOD statement as 1, as a short dump and the debugger count a method's lines.",
    ),
  end_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Inclusive last line to read, counted the same way.'),
};

/** The range a method read asks, or `undefined` for the whole method. */
export function methodRange(args: {
  start_line?: number | undefined;
  end_line?: number | undefined;
}): PartRange | undefined {
  return args.start_line === undefined && args.end_line === undefined
    ? undefined
    : { kind: 'element', start: args.start_line, end: args.end_line };
}

/** The range a unit read asks, or `undefined` for the whole unit. */
export function includeRange(args: {
  start_line?: number | undefined;
  end_line?: number | undefined;
}): PartRange | undefined {
  return args.start_line === undefined && args.end_line === undefined
    ? undefined
    : { kind: 'include', start: args.start_line, end: args.end_line };
}

/** One unit read by name. */
export interface UnitRead {
  readonly tool: string;
  readonly objectType: AdtCodes<'CLAS/OC' | 'INTF/OI' | 'PROG/P' | 'FUGR/FF'>;
  readonly objectName: string;
  readonly functionGroup?: string | undefined;
  readonly version: AdtReadVersion | undefined;
  readonly address: {
    /** The element's type; without it, the unit is the object itself. */
    readonly type?: ElementType | undefined;
    readonly name: string;
    readonly scope?: readonly string[] | undefined;
    readonly side?: Side | undefined;
    readonly occurrence?: number | undefined;
    readonly include?: string | undefined;
  };
  /** The unit's type where the outline tells it (`PartsReadOptions`). */
  readonly typedBy?: PartsReadOptions['typedBy'];
  readonly range: PartRange | undefined;
  /** `detail`: terse (default) the source under its head line (`PartsReadOptions`). */
  readonly detail?: AnswerDetail | undefined;
  /** The terse head names the object read (a redirected read). */
  readonly nameObject?: boolean | undefined;
}

/** One unit, as `GetSourcePart` answers one part; its refusal the call's error answer. */
export function readUnit(context: HandlerContext, read: UnitRead) {
  const { type, name, scope, side, occurrence, include } = read.address;
  return readSourceParts(
    context,
    {
      object_type: read.objectType,
      object_name: read.objectName,
      ...(read.functionGroup === undefined
        ? {}
        : { function_group: read.functionGroup }),
      version: read.version,
      targets: [
        {
          address: {
            type: type ?? read.objectType,
            name,
            ...(scope === undefined ? {} : { scope: [...scope] }),
            ...(side === undefined ? {} : { side }),
            ...(occurrence === undefined ? {} : { occurrence }),
            ...(include === undefined ? {} : { include }),
          },
        },
      ],
    },
    {
      tool: read.tool,
      range: read.range,
      single: true,
      detail: read.detail ?? 'terse',
      nameObject: read.nameObject,
      typedBy: read.typedBy,
    },
  );
}

/** What a list answers per unit, before grouping. */
type Listed = { include: string; unit: AnswerObject };

/** The units grouped by include, in the order first named. */
function grouped(key: string, listed: readonly Listed[]): AnswerObject[] {
  const includes: { include: string; units: AnswerObject[] }[] = [];
  for (const { include, unit } of listed) {
    const held = includes.find((each) => each.include === include);
    if (held === undefined) includes.push({ include, units: [unit] });
    else held.units.push(unit);
  }
  return includes.map(({ include, units }) => ({ include, [key]: units }));
}

/** The `local_class` argument of the method reads. */
export const LOCAL_CLASS_SHAPE = {
  local_class: z
    .string()
    .optional()
    .describe(
      "The local or test class the method belongs to, as the method list names it; omit for the class's own methods.",
    ),
};

/**
 * One method's read: of the class itself, or of a local or test class
 * (scoped by it). The declaration of an interface method
 * (`IF~M`) is the interface's, not the class's: it is read from the
 * interface (`INTF/OI`), whose part the answer is.
 */
export function readMethod(
  context: HandlerContext,
  args: {
    tool: 'GetMethodSignature' | 'GetMethodBody';
    class_name: string;
    method_name: string;
    local_class?: string | undefined;
    version: AdtReadVersion | undefined;
    detail: AnswerDetail | undefined;
    range: PartRange | undefined;
  },
) {
  const side =
    args.tool === 'GetMethodSignature' ? 'definition' : 'implementation';
  const owner = args.class_name.toUpperCase();
  const name = args.method_name.toUpperCase();
  const tilde = name.indexOf('~');
  if (side === 'definition' && tilde > 0)
    return readUnit(context, {
      tool: args.tool,
      objectType: 'INTF/OI',
      objectName: name.slice(0, tilde),
      version: args.version,
      detail: args.detail,
      nameObject: true,
      address: {
        type: ELEMENT_TYPES.interfaceMethod,
        name: name.slice(tilde + 1),
        side,
      },
      range: undefined,
    });
  const local = args.local_class?.trim().toUpperCase();
  return readUnit(context, {
    tool: args.tool,
    objectType: 'CLAS/OC',
    objectName: owner,
    version: args.version,
    detail: args.detail,
    address:
      local === undefined || local === '' || local === owner
        ? { type: ELEMENT_TYPES.classMethod, name, side }
        : { type: ELEMENT_TYPES.localClassMethod, name, scope: [local], side },
    range: args.range,
  });
}

/** What the list holds of one class's methods while it is built. */
interface MethodClass {
  definitionInclude?: string;
  implementationInclude?: string;
  methods: Map<string, Partial<Record<Side, [number, number]>>>;
}

/**
 * A class's methods, by the class that holds them — the class itself,
 * each local and test class (the innermost scope naming it) — from the
 * outline alone: each class's definition include, its implementation include
 * where that is another, and each method once with its definition's and
 * implementation's spans.
 */
function methodClassesOf(
  object: SourceObject,
  elements: readonly OutlineElement[],
): AnswerObject[] {
  const classes = new Map<string, MethodClass>();
  for (const element of elements) {
    const address = element.address;
    if (
      (element.type !== ELEMENT_TYPES.classMethod &&
        element.type !== ELEMENT_TYPES.localClassMethod) ||
      !element.readable ||
      address === undefined ||
      element.lines === undefined
    )
      continue;
    const owner = address.scope.at(-1) ?? object.name;
    const held: MethodClass = classes.get(owner) ?? { methods: new Map() };
    if (address.side === 'definition')
      held.definitionInclude ??= address.include;
    else held.implementationInclude ??= address.include;
    const spans = held.methods.get(element.name) ?? {};
    spans[address.side] = [element.lines.first, element.lines.last];
    held.methods.set(element.name, spans);
    classes.set(owner, held);
  }
  // The class's own methods first, then its local and test classes in the
  // outline's order.
  const ordered = [...classes].sort(
    ([a], [b]) => Number(b === object.name) - Number(a === object.name),
  );
  return ordered.map(([owner, held]) => {
    const include = held.definitionInclude ?? held.implementationInclude ?? '';
    return {
      class: owner,
      include,
      ...(held.implementationInclude === undefined ||
      held.implementationInclude === include
        ? {}
        : { implementation_include: held.implementationInclude }),
      methods: [...held.methods].map(([name, spans]) => ({
        name,
        ...(spans.definition === undefined
          ? {}
          : { definition: [...spans.definition] }),
        ...(spans.implementation === undefined
          ? {}
          : { implementation: [...spans.implementation] }),
      })),
    };
  });
}

/**
 * A program's or an include's events or forms (`unitsOf`): each located in
 * one `part` call over the outline already read; a unit the analyzer refuses
 * (an event across an `INCLUDE`, say) keeps its name without lines. An event's occurrence is
 * named when its name repeats in its include.
 */
async function programUnitsOf(
  context: HandlerContext,
  object: SourceObject,
  outline: SourceOutline,
  kind: 'events' | 'forms',
  version: AdtReadVersion,
): Promise<Listed[] | McpResult> {
  const elements = unitsOf(object.name, outline, kind);
  if ('code' in elements) return refusalAnswer(elements);
  if (elements.length === 0) return [];
  const targets: Target[] = elements.map((element) => ({
    address: element.address,
  }));
  const located = await codeAnalyzerOf(context).part(object, targets, {
    version,
    outline,
  });
  if (located.kind !== 'ok')
    return structuredLocatedFailure(
      located,
      identity(object.type, object.name),
    );
  const repeated = new Map<string, number>();
  for (const element of elements) {
    const key = JSON.stringify([element.include, element.name.toUpperCase()]);
    repeated.set(key, (repeated.get(key) ?? 0) + 1);
  }
  return elements.map((element, index) => {
    const part = located.value[index];
    const key = JSON.stringify([element.include, element.name.toUpperCase()]);
    const occurrence = element.address.occurrence;
    return {
      include: element.include,
      unit: {
        name: element.name,
        ...((repeated.get(key) ?? 0) > 1 && occurrence !== undefined
          ? { occurrence }
          : {}),
        ...(part?.kind === 'ok'
          ? { first_line: part.value.firstLine, last_line: part.value.lastLine }
          : {}),
        // An abbreviated outline name (`AT ... VALUE ... P_A`): the event
        // statement it stands for, as the scanner matched it.
        ...(part?.kind === 'ok' &&
        part.value.header !== undefined &&
        part.value.header !== element.name.toUpperCase()
          ? { header: part.value.header }
          : {}),
      },
    };
  });
}

/** One list read. */
export interface ListRead {
  readonly tool: string;
  readonly object: SourceObject;
  readonly version: AdtReadVersion | undefined;
  readonly kind: 'methods' | 'events' | 'forms';
}

async function listed(
  context: HandlerContext,
  read: ListRead,
): Promise<McpResult> {
  const legacy = legacyRefusal(context);
  if (legacy !== undefined) return legacy;
  const { object, kind } = read;
  const version = read.version ?? 'active';
  try {
    const outline = await codeAnalyzerOf(context).outline(object, { version });
    if (outline.kind !== 'ok')
      return structuredLocatedFailure(
        outline,
        identity(object.type, object.name),
      );
    const head = {
      object_type: object.type,
      object_name: object.name,
      version,
    };
    let data: AnswerObject;
    if (kind === 'methods')
      data = {
        ...head,
        classes: methodClassesOf(object, outline.value.elements),
      };
    else {
      const units = await programUnitsOf(
        context,
        object,
        outline.value,
        kind,
        version,
      );
      if (!Array.isArray(units)) return units;
      data = { ...head, includes: grouped(kind, units) };
    }
    return {
      structuredContent: listingStructure({ answer: { kind: 'answer', data } }),
      isError: false,
      content: [{ type: 'text', text: JSON.stringify(data) }],
    };
  } catch (thrown) {
    return answerThrown(thrown, { tool: read.tool, detail: 'terse' });
  }
}

/** A list of a class's methods, or of a program's events or forms. */
export async function listUnits(
  context: HandlerContext,
  read: ListRead,
): Promise<McpResult> {
  return withStructuredFailure(
    await listed(context, read),
    identity(read.object.type, read.object.name),
  );
}

/** A program's main source link, as SAP names it (the analyzer's segment). */
function programInclude(name: string): string {
  const segment = encodeURIComponent(name.toLowerCase())
    .split('%2F')
    .join('%2f');
  return `/sap/bc/adt/programs/programs/${segment}/source/main`;
}

/** The `etag` header of a wire answer, where SAP sent one. */
function etagOf(
  headers: Readonly<Record<string, unknown>>,
): string | undefined {
  for (const [key, value] of Object.entries(headers))
    if (key.toLowerCase() === 'etag' && typeof value === 'string') return value;
  return undefined;
}

async function programMain(
  context: HandlerContext,
  args: {
    program_name: string;
    version?: AdtReadVersion | undefined;
    start_line?: number | undefined;
    end_line?: number | undefined;
    detail?: AnswerDetail | undefined;
  },
): Promise<McpResult> {
  const legacy = legacyRefusal(context);
  if (legacy !== undefined) return legacy;
  if (
    args.start_line !== undefined &&
    args.end_line !== undefined &&
    args.end_line < args.start_line
  )
    return return_error(new Error('end_line must not be before start_line'));
  const name = args.program_name.toUpperCase();
  const version = args.version ?? 'active';
  try {
    const read = await callMembersOf(context).sources.program.read(
      { programName: name },
      version,
    );
    if (!read.ok)
      return structuredLocatedFailure(
        { kind: 'sap', error: read.getError() },
        identity(PROGRAM_TYPE, name),
      );
    const wire = read.getResult().value;
    if (typeof wire.data !== 'string')
      return return_error(
        new Error("SAP's answer to the program's source read holds no text"),
      );
    const text = wire.data;
    const cut = cutSource(text, {
      start: args.start_line,
      end: args.end_line,
    });
    if (cut instanceof Error) return return_error(cut);
    const etag = etagOf(wire.headers);
    const data: AnswerObject = {
      object_type: PROGRAM_TYPE,
      object_name: name,
      version,
      include: programInclude(name),
      // LF line ends answered; the hash is of the source as SAP holds it.
      text: withLfLineEnds(cut.text),
      first_line: cut.start_line,
      last_line: cut.end_line,
      line_count: cut.line_count,
      source_hash: sourceHash(text),
      ...(etag === undefined ? {} : { etag }),
    };
    const detail = args.detail ?? 'terse';
    if (detail === 'terse') {
      // The head line: the program, its include, the lines (of how many,
      // for a range) and the source_hash a partial update takes. A range's
      // lines carry their numbers; the whole source is bare.
      const lines = `${cut.start_line}-${cut.end_line}`;
      const whole = cut.start_line === 1 && cut.end_line === cut.line_count;
      const shown = withLfLineEnds(cut.text);
      const ranged =
        args.start_line !== undefined || args.end_line !== undefined;
      const terse = `# ${PROGRAM_TYPE} ${name} ${programInclude(name)} ${whole ? lines : `${lines} of ${cut.line_count}`} source_hash ${sourceHash(text)}\n${ranged ? numberedLines(shown, cut.start_line) : shown}`;
      return {
        structuredContent: listingStructure({
          answer: { kind: 'answer', detail: 'terse', data: { text: terse } },
        }),
        isError: false,
        content: [{ type: 'text', text: terse }],
      };
    }
    return {
      structuredContent: listingStructure({ answer: { kind: 'answer', data } }),
      isError: false,
      content: [{ type: 'text', text: JSON.stringify(data) }],
    };
  } catch (thrown) {
    return answerThrown(thrown, { tool: 'GetProgramMain', detail: 'terse' });
  }
}

/** A program's main source as SAP holds it, its includes not expanded, or a range of it. */
export async function readProgramMain(
  context: HandlerContext,
  args: Parameters<typeof programMain>[1],
): Promise<McpResult> {
  return withStructuredFailure(
    await programMain(context, args),
    identity(PROGRAM_TYPE, args.program_name.toUpperCase()),
  );
}
