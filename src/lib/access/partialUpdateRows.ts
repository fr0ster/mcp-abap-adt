/**
 * The full set's `Update<Type>` denials carried onto `UpdateSourcePart`,
 * row by row (spec §3): a denied tool closes exactly the includes it writes
 * — `UpdateClass` the class's main source, `UpdateLocalTypes` its
 * implementations include, … — and nothing else. Where the link cannot tell
 * the object's kind, the close is coarse: `UpdateBehaviorImplementation`
 * closes the implementations include of any class, `UpdateUnitTest` and
 * `UpdateCdsUnitTest` the test classes include of any class,
 * `UpdateProgramUnitTest` any program include, `UpdateFunctionGroupUnitTest`
 * any function include. A row is named by the
 * include link, which no schema can express, so the narrowed tool refuses a
 * closed row per call, before any request (`include_denied`); a variant on
 * which every row is closed is no longer offered, and the tool is left out
 * when that holds on both.
 */
import {
  sourceObjectOf,
  UPDATE_PART_TYPES,
  TOOL_DEFINITION as UPDATE_SOURCE_PART,
} from '../../handlers/source/high/handleUpdateSourcePart.js';
import type { ProjectionVariant } from '../adtProjections.js';
import type { HandlerEntry, SapEnvironment } from '../handlers/interfaces.js';
import { refusalAnswer } from '../sourceParts/answers.js';
import {
  type WritableRow,
  writableIncludeOf,
} from '../sourceParts/writableIncludes.js';
import { type DeniedActions, namesText } from './deniedActions.js';

/** The full-set tools that write each row of `UpdateSourcePart`. */
export const ROW_WRITERS: { readonly [R in WritableRow]: readonly string[] } = {
  class_main: ['UpdateClass'],
  class_implementations: ['UpdateLocalTypes', 'UpdateBehaviorImplementation'],
  class_definitions: ['UpdateLocalDefinitions'],
  class_macros: ['UpdateLocalMacros'],
  class_testclasses: [
    'UpdateLocalTestClass',
    'UpdateUnitTest',
    'UpdateCdsUnitTest',
  ],
  interface: ['UpdateInterface'],
  program: ['UpdateProgram'],
  program_include: ['UpdateInclude', 'UpdateProgramUnitTest'],
  function_include: ['UpdateFunctionInclude', 'UpdateFunctionGroupUnitTest'],
  function_module: ['UpdateFunctionModule'],
};

type PartType = (typeof UPDATE_PART_TYPES)[ProjectionVariant][number];

/** The rows each object type of `UpdateSourcePart` writes. */
const TYPE_ROWS: { readonly [T in PartType]: readonly WritableRow[] } = {
  'CLAS/OC': [
    'class_main',
    'class_implementations',
    'class_definitions',
    'class_macros',
    'class_testclasses',
  ],
  'INTF/OI': ['interface'],
  'PROG/P': ['program', 'program_include'],
  'PROG/I': ['program_include'],
  'FUGR/F': ['function_include', 'function_module'],
  'FUGR/FF': ['function_module'],
};

/**
 * The rows whose writer a `Tool` / `Prefix*` entry of `denied` names, each
 * with the first such writer.
 */
export function closedRows(
  denied: DeniedActions,
): ReadonlyMap<WritableRow, string> {
  const closed = new Map<WritableRow, string>();
  for (const row of Object.values(TYPE_ROWS).flat()) {
    const tool = ROW_WRITERS[row].find((writer) =>
      denied.some(
        (entry) =>
          entry.value === undefined &&
          namesText(entry.tool, entry.toolIsPrefix, writer),
      ),
    );
    if (tool !== undefined) closed.set(row, tool);
  }
  return closed;
}

/** Whether a row is left on `variant`. */
function openOn(
  variant: ProjectionVariant,
  closed: ReadonlyMap<WritableRow, string>,
): boolean {
  return UPDATE_PART_TYPES[variant].some((type) =>
    TYPE_ROWS[type].some((row) => !closed.has(row)),
  );
}

/** Whether a row is left on either variant: `withClosedRows` keeps the tool. */
export function anyRowOpen(closed: ReadonlyMap<WritableRow, string>): boolean {
  return openOn('onprem', closed) || openOn('cloud', closed);
}

/**
 * Whether `UpdateSourcePart` with the `closed` rows offers `value`: a row
 * (`class_main`) that is not closed, or an object type (`CLAS/OC`) with a
 * row left, on a variant that lists it.
 */
export function offersRow(
  closed: ReadonlyMap<WritableRow, string>,
  value: string,
): boolean {
  const variants: readonly ProjectionVariant[] = ['onprem', 'cloud'];
  return variants.some((variant) =>
    UPDATE_PART_TYPES[variant].some((type) =>
      TYPE_ROWS[type].some(
        (row) => (type === value || row === value) && !closed.has(row),
      ),
    ),
  );
}

/**
 * `entry` (UpdateSourcePart) with the `closed` rows refused, or left out
 * (`undefined`) when no row is left on either variant.
 */
export function withClosedRows(
  entry: HandlerEntry,
  closed: ReadonlyMap<WritableRow, string>,
): HandlerEntry | undefined {
  if (closed.size === 0) return entry;
  if (!anyRowOpen(closed)) return undefined;
  const onprem = openOn('onprem', closed);
  const cloud = openOn('cloud', closed);
  const stated: readonly SapEnvironment[] = entry.toolDefinition
    .available_in ?? ['onprem', 'cloud', 'legacy'];
  const available = stated.filter((environment) =>
    environment === 'cloud' ? cloud : onprem,
  );
  const original = entry.call;
  return {
    ...entry,
    toolDefinition: { ...entry.toolDefinition, available_in: available },
    call: async (context, args) => {
      // Arguments that do not parse, or name no row, are the tool's own to
      // refuse, in its words.
      const parsed = UPDATE_SOURCE_PART.inputSchema.safeParse(args);
      if (!parsed.success) return original(context, args);
      const object = sourceObjectOf(parsed.data);
      if (object instanceof Error) return original(context, args);
      const writable = writableIncludeOf(object, parsed.data.include);
      const tool = 'row' in writable ? closed.get(writable.row) : undefined;
      if (tool !== undefined) {
        return refusalAnswer({
          code: 'include_denied',
          include: parsed.data.include,
          tool,
        });
      }
      return original(context, args);
    },
  };
}
