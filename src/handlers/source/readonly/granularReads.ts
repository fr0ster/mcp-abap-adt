/**
 * The granular reads (spec 2026-12-17, decision 1): a model reads a large
 * object by its units — a list of the units' names first, then one unit by
 * name — instead of the outline's parts view and whole reads. Thin wrappers
 * over the source-parts reads: a unit is `GetSourcePart`'s part at an
 * address the tool builds (`CLAS/OM` on a fixed side, `PROG/PE`, `PROG/PU`,
 * `FUGR/FF`, the class itself on its definition side), answered as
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

import type { AdtReadVersion } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { answerThrown, type McpResult } from '../../../lib/answer';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { cutSource, withLfLineEnds } from '../../../lib/handlers/sourceRange';
import type { AnswerObject } from '../../../lib/json';
import {
  callMembersOf,
  codeAnalyzerOf,
} from '../../../lib/sourceParts/codeAnalyzer';
import { legacyRefusal } from '../../../lib/sourceParts/legacy';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type {
  FullAddress,
  OutlineElement,
  Side,
  SourceObject,
  SourceOutline,
  Target,
} from '../../../lib/sourceParts/types';
import {
  identity,
  listingStructure,
  structuredLocatedFailure,
  withStructuredFailure,
} from '../../../lib/structuredAnswers';
import { return_error } from '../../../lib/utils';
import { type PartRange, readSourceParts } from './handleGetSourcePart';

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
  readonly objectType: 'CLAS/OC' | 'PROG/P' | 'FUGR/FF';
  readonly objectName: string;
  readonly functionGroup?: string | undefined;
  readonly version: AdtReadVersion | undefined;
  readonly address: {
    readonly type: string;
    readonly name: string;
    readonly side?: Side | undefined;
    readonly occurrence?: number | undefined;
    readonly include?: string | undefined;
  };
  readonly range: PartRange | undefined;
  /** `detail`: terse (default) the source under its head line (`PartsReadOptions`). */
  readonly detail?: 'terse' | 'medium' | 'full' | undefined;
}

/** One unit, as `GetSourcePart` answers one part; its refusal the call's error answer. */
export function readUnit(context: HandlerContext, read: UnitRead) {
  const { type, name, side, occurrence, include } = read.address;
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
            type,
            name,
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

/** A class's methods: each name once, its definition's and implementation's spans from the outline. */
function methodsOf(elements: readonly OutlineElement[]): Listed[] {
  const byName = new Map<
    string,
    { include: string; spans: Partial<Record<Side, [number, number]>> }
  >();
  for (const element of elements) {
    const address = element.address;
    if (
      element.type !== 'CLAS/OM' ||
      !element.readable ||
      address === undefined ||
      element.lines === undefined
    )
      continue;
    const held = byName.get(element.name) ?? {
      include: element.include,
      spans: {},
    };
    held.spans[address.side] = [element.lines.first, element.lines.last];
    byName.set(element.name, held);
  }
  return [...byName].map(([name, { include, spans }]) => ({
    include,
    unit: {
      name,
      ...(spans.definition === undefined
        ? {}
        : { definition: [...spans.definition] }),
      ...(spans.implementation === undefined
        ? {}
        : { implementation: [...spans.implementation] }),
    },
  }));
}

/**
 * A program's events or forms: each located in one `part` call over the
 * outline already read; a unit the analyzer refuses (an event across an
 * `INCLUDE`, say) keeps its name without lines. An event's occurrence is
 * named when its name repeats in its include.
 */
async function programUnitsOf(
  context: HandlerContext,
  object: SourceObject,
  outline: SourceOutline,
  type: 'PROG/PE' | 'PROG/PU',
  version: AdtReadVersion,
): Promise<Listed[] | McpResult> {
  const elements = outline.elements.filter(
    (element): element is OutlineElement & { address: FullAddress } =>
      element.type === type &&
      element.readable &&
      element.address !== undefined,
  );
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
    const units =
      kind === 'methods'
        ? methodsOf(outline.value.elements)
        : await programUnitsOf(
            context,
            object,
            outline.value,
            kind === 'events' ? 'PROG/PE' : 'PROG/PU',
            version,
          );
    if (!Array.isArray(units)) return units;
    const data: AnswerObject = {
      object_type: object.type,
      object_name: object.name,
      version,
      includes: grouped(kind, units),
    };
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
    detail?: 'terse' | 'medium' | 'full' | undefined;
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
        identity('PROG/P', name),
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
      object_type: 'PROG/P',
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
      // for a range) and the source_hash a partial update takes.
      const lines = `${cut.start_line}-${cut.end_line}`;
      const whole = cut.start_line === 1 && cut.end_line === cut.line_count;
      const terse = `# PROG/P ${name} ${programInclude(name)} ${whole ? lines : `${lines} of ${cut.line_count}`} source_hash ${sourceHash(text)}\n${withLfLineEnds(cut.text)}`;
      return {
        structuredContent: listingStructure({
          answer: { kind: 'answer', detail: 'terse', data: { text: terse } },
        }),
        isError: false,
        content: [{ type: 'text', text: terse }],
      };
    }
    return {
      structuredContent: listingStructure({
        answer:
          detail === 'medium'
            ? { kind: 'answer', detail: 'medium', data }
            : { kind: 'answer', data },
      }),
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
    identity('PROG/P', args.program_name.toUpperCase()),
  );
}
