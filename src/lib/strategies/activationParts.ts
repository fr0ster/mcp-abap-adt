/**
 * The parts of an activation (fr0ster/mcp-abap-adt#500): a class's include,
 * section or method, which no name addresses. The caller names it by type,
 * name and parent; SAP's list of inactive objects, read once before the
 * activation, gives the reference that is sent.
 */

import type {
  AdtTypeCode,
  IAdtListedReference,
} from '@mcp-abap-adt/interfaces-adt';
import {
  type AnswerContext,
  answerFailure,
  answerThrown,
  type McpResult,
} from '../answer';
import { failureAnswerFromPayload } from '../auth/answerFailure';
import type { HandlerContext } from '../handlers/interfaces';
import { asciiUpper } from '../plainText';
import { CLASS_PART_TYPES, ELEMENT_TYPES } from '../sourceParts/elementTypes';
import { inactiveListOn } from './activationJudged';
import {
  type ActivationPart,
  NO_INACTIVE_LIST,
  noteClasses,
  partsListed,
  partTypeOf,
} from './activationWorklist';
import { withStep } from './step';

/** An object as the caller names it. */
interface Named {
  readonly name: string;
  readonly type: string;
  readonly parentName?: string;
}

/**
 * What the types of a class's parts are, for `objects[].type`, and what SAP
 * does beyond the named: with nothing but methods left inactive in the class
 * it activates the class (measured on premise, 2026-12-30).
 */
export const PARTS_SENTENCE = `A part of a class, with parentName the class: ${CLASS_PART_TYPES.join(', ')}; name is the class, or for ${ELEMENT_TYPES.classMethod} the method. SAP must list the part as inactive; if only methods would stay inactive, SAP activates the whole class.`;

/** The refusal of an object whose type needs its parent named. */
export function parentRequired(name: string, type: string): string {
  return `objects[].parentName is required for ${name} (${type}): the name of the object it belongs to; nothing was sent`;
}

/** The code SAP lists a class's text elements under. */
const LISTED_TEXTS = 'PROG/PX' satisfies AdtTypeCode;

/** The code a class's text elements are activated by. */
const CLASS_TEXTS = 'CLAS/OCX' satisfies AdtTypeCode;

/**
 * A class's text elements as SAP's list of inactive objects names them —
 * `PROG/PX` by the class pool's program, the class filled with `=` to 30
 * characters and `CP`, and the class as parent — as the object their own
 * code names; `undefined` for anything else.
 */
function classTexts(obj: Named): Named | undefined {
  const { type, name, parentName } = obj;
  return parentName !== undefined &&
    type.toUpperCase() === LISTED_TEXTS &&
    name === `${parentName.toUpperCase().padEnd(30, '=')}CP`
    ? { type: CLASS_TEXTS, name: parentName.toUpperCase() }
    : undefined;
}

/**
 * The parts among `sent`, and the objects a name addresses: a class's text
 * elements as SAP lists them under their own code. A part whose parent is
 * not named is refused in words, and nothing is sent.
 */
export function separateParts(sent: readonly Named[]):
  | string
  | {
      readonly objects: readonly Named[];
      readonly parts: readonly ActivationPart[];
    } {
  const objects: Named[] = [];
  const parts: ActivationPart[] = [];
  for (const obj of sent) {
    const type = partTypeOf(obj.type);
    if (type === undefined) {
      objects.push(classTexts(obj) ?? obj);
    } else if (obj.parentName === undefined) {
      return parentRequired(obj.name, type);
    } else {
      parts.push({ type, name: obj.name, parentName: obj.parentName });
    }
  }
  return { objects, parts };
}

/**
 * Whether all an activation names are parts of one class (its includes,
 * sections and methods, its text elements): such an activation is the one
 * synchronous `POST /sap/bc/adt/activation`, whose answer is the verdict
 * (owner, 2026-12-30). Everything else goes where the system's capability
 * map sends a group (`activationRouteOf`).
 */
export function partsOfOneClass(group: NamedGroup): boolean {
  return (
    group.references.every(({ type }) => type === CLASS_TEXTS) &&
    classesOfParts(group).size === 1
  );
}

/** What a group activation names: objects, and parts no name addresses. */
interface NamedGroup {
  readonly references: readonly Named[];
  readonly parts?: readonly ActivationPart[];
}

/** The classes whose parts, text elements included, `group` names. */
function classesOfParts(group: NamedGroup): Set<string> {
  return new Set([
    ...(group.parts ?? []).map((part) => asciiUpper(part.parentName)),
    ...group.references
      .filter(({ type }) => type === CLASS_TEXTS)
      .map(({ name }) => asciiUpper(name)),
  ]);
}

/**
 * Notes the classes whose parts `group` names, so the call's answer says all
 * SAP's list still holds for them (owner, 2026-12-30). The activation's own
 * verdict is judged by what the request names, as before.
 */
export function noteClassesOfParts(group: NamedGroup): void {
  noteClasses([...classesOfParts(group)]);
}

/** The code of the refusal: SAP's list of inactive objects holds no such part. */
export const NOT_IN_WORKLIST = 'not_in_worklist';

/** The step of the list's read before an activation of parts. */
const FIND_PARTS = 'find inactive parts';

/** A part's references as SAP lists them; none for a group naming no part. */
type ListedParts =
  | { readonly listed: IAdtListedReference[] }
  | { readonly answered: McpResult };

/**
 * The references of the activation's parts, from one read of SAP's list of
 * inactive objects. A part the list does not hold ends the call: nothing is
 * activated, and the answer shows what the list holds for its object. So
 * does a list that was not read.
 */
export async function listedParts(
  context: HandlerContext,
  parts: readonly ActivationPart[] | undefined,
  ctx: AnswerContext,
): Promise<ListedParts> {
  if (parts === undefined || parts.length === 0) return { listed: [] };
  try {
    const read = await inactiveListOn(context.connection, context.logger)();
    if (!read.ok) {
      return {
        answered: answerFailure(withStep(read.getError(), FIND_PARTS), ctx),
      };
    }
    const wire = read.getResult().value;
    const found = partsListed(parts, wire);
    if (found === null) {
      return {
        answered: answerFailure(
          withStep(
            { origin: 'refusal', message: NO_INACTIVE_LIST, response: wire },
            FIND_PARTS,
          ),
          ctx,
        ),
      };
    }
    if ('references' in found) return { listed: found.references };
    const missing = found.missing
      .map((part) => `${part.type} ${part.name} of ${part.parentName}`)
      .join(', ');
    return {
      answered: failureAnswerFromPayload({
        error: NOT_IN_WORKLIST,
        tool: ctx.tool,
        message: `SAP's list of inactive objects does not hold ${missing}: nothing was activated. A part that is active is not in that list; listed is what it holds for the object.`,
        listed: found.listed,
      }),
    };
  } catch (thrown) {
    return { answered: answerThrown(thrown, ctx) };
  }
}

/** What a started run does not say yet, beside its id. */
export const RUN_NOT_ENDED_WORDS =
  'The run was started and its end not waited for: what is still inactive was not read.';

/** A started activation run's answer: the id its status and results are read by. */
export function startedActivationAnswer(runId: string) {
  return { run_id: runId, note: RUN_NOT_ENDED_WORDS };
}
