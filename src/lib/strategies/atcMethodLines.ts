/**
 * The class source line of an ATC finding SAP placed in a class method
 * (fr0ster/mcp-abap-adt#496).
 *
 * SAP_BASIS 758 writes such a finding's location
 * `…/source/main#type=CLAS%2FOM;name=METHOD;start=5`: line 5 of the method,
 * line 1 its `METHOD` statement. SAP_BASIS 816 writes `#start=138,0`, the
 * line of the class source. The fragment's shape decides (`atcFindings.ts`,
 * `position`), never the release; this places the first shape.
 *
 * The method's `METHOD` line is the start of its `implementationBlock` in
 * the class's object structure (`GET /sap/bc/adt/oo/classes/{name}/
 * objectstructure`, read by `readObjectOutline`, the reader GetObjectOutline
 * uses): measured on premise, `CL_ABAP_TYPEDESCR` `DESCRIBE_BY_NAME` has
 * `#start=341,0;end=363,9`, and `METHOD describe_by_name` is line 341 of the
 * class source. So `line` = that start + the line within the method - 1.
 *
 * One read per class per call. A line that cannot be established leaves
 * `line` absent and says why in `line_note`; the call goes on. A `401`, a
 * credential failure and a read SAP did not answer end the call, as the
 * other assembling reads do (GetObjectsList's metadata reads).
 */

import type {
  IAdtError,
  IAdtFailure,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import { failureEntry, isCredentialPayload } from '../answer';
import { createAdtClient } from '../clients';
import type { HandlerContext } from '../handlers/interfaces';
import { sapAnswerOf } from '../leftoverSessions/port';
import {
  analyseException,
  type IObjectOutline,
  readObjectOutline,
} from '../readings';
import { type AtcFindingFull, METHOD_TYPE } from './atcFindings';
import { endsTheCall } from './packageWalk';
import { ourUtils } from './resultSets';
import { succeeded } from './stepResponse';

/** The step a refused object structure read is named by. */
export const CLASS_STRUCTURE_STEP = 'read class object structure';

/** A class's object structure read, by the class's name: SAP's document. */
export type ClassStructureRead = (
  className: string,
) => Promise<IAdtResponse<string, IAdtError>>;

/** The read on the call's connection: the active class's object structure. */
export function classStructureRead(
  context: HandlerContext,
): ClassStructureRead {
  return (className) =>
    createAdtClient(context.connection, context.logger)
      .getUtils(ourUtils)
      .getObjectOutline('CLAS/OC', className, {
        version: 'active',
        analyse: analyseException,
      });
}

/** What a class's read gave: its outline, or SAP's refusal status. */
type ClassStructure =
  | { readonly outline: IObjectOutline }
  | { readonly refused: number };

/** A status SAP answered that is the class's own refusal: not `2xx`, not `401`. */
function ownRefusal(status: number | undefined): status is number {
  return (
    status !== undefined && (status < 200 || status > 299) && status !== 401
  );
}

/**
 * The class a location names: `/sap/bc/adt/oo/classes/{name}/source/main`,
 * the name decoded and upper-cased; none for any other source.
 */
function classOf(location: string | undefined): string | undefined {
  if (location === undefined) return undefined;
  const marker = '/oo/classes/';
  const at = location.indexOf(marker);
  if (at < 0) return undefined;
  const [name, source, main, ...rest] = location
    .slice(at + marker.length)
    .split('/');
  if (
    name === undefined ||
    name === '' ||
    source !== 'source' ||
    main !== 'main' ||
    rest.length > 0
  ) {
    return undefined;
  }
  try {
    return decodeURIComponent(name).toUpperCase();
  } catch {
    return undefined;
  }
}

/** One class's read: its structure, or the failure that ends the call. */
async function structureOf(
  read: ClassStructureRead,
  className: string,
): Promise<ClassStructure | { readonly ended: IAdtFailure }> {
  let response: IAdtResponse<string, IAdtError>;
  try {
    response = await read(className);
  } catch (thrown) {
    // A refusal the connection threw: the class's, unless it ends the call.
    const status = endsTheCall(thrown)
      ? undefined
      : sapAnswerOf(thrown)?.status;
    if (ownRefusal(status)) return { refused: status };
    throw thrown;
  }
  if (response.ok) {
    return { outline: readObjectOutline(response.getResult().value) };
  }
  const error = response.getError();
  const status = error.response?.status;
  if (
    !ownRefusal(status) ||
    isCredentialPayload(failureEntry(error, CLASS_STRUCTURE_STEP))
  ) {
    return { ended: response };
  }
  return { refused: status };
}

/** The finding with `line` placed, or with `line_note` saying why not. */
function placed(
  finding: AtcFindingFull,
  method: string,
  methodLine: number,
  structure: ClassStructure,
): AtcFindingFull {
  const note = (why: string): AtcFindingFull => ({
    ...finding,
    line_note: `Line ${methodLine} of method ${method}: ${why}`,
  });
  if ('refused' in structure) {
    return note(
      `SAP refused the class's object structure (${structure.refused}).`,
    );
  }
  const root = structure.outline.root;
  if (root === undefined) {
    return note('SAP answered no object structure for the class.');
  }
  const wanted = method.toUpperCase();
  const matches = root.children.filter(
    (element) =>
      (element.type ?? element.unknownType) === METHOD_TYPE &&
      element.name.toUpperCase() === wanted,
  );
  const [only, other] = matches;
  if (only === undefined) {
    return note("the method is not in the class's object structure.");
  }
  if (other !== undefined) {
    return note(
      `the method is in the class's object structure ${matches.length} times.`,
    );
  }
  const block = only.links.find((link) => link.rel === 'implementationBlock');
  if (block?.start === undefined) {
    return note(
      "the method has no implementation block in the class's object structure.",
    );
  }
  const line = block.start.line + methodLine - 1;
  if (block.end !== undefined && line > block.end.line) {
    return note(
      `the method ends at line ${block.end.line} of the class source, before this line.`,
    );
  }
  return { ...finding, line };
}

/**
 * `findings` with each class method finding's `line` placed in the class
 * source; every other finding as it is. Each class's object structure is
 * read once (`read`); a read that ends the call is answered as it came.
 * In batch mode the reads go in a later envelope of the batch end, so a
 * finding gets its `line` as in a direct call. Without `read` — a call
 * recorded in a read envelope, where no request built from an answer is
 * sent — a class method finding keeps `method` and `method_line`, and
 * `line_note` says where its line comes from.
 */
export async function placeMethodLines(
  findings: readonly AtcFindingFull[],
  read: ClassStructureRead | undefined,
): Promise<IAdtResponse<AtcFindingFull[], IAdtError>> {
  const structures = new Map<string, ClassStructure>();
  const out: AtcFindingFull[] = [];
  for (const finding of findings) {
    const { method, method_line } = finding;
    if (
      method === undefined ||
      method_line === undefined ||
      finding.line !== undefined ||
      finding.line_note !== undefined
    ) {
      out.push(finding);
      continue;
    }
    if (read === undefined) {
      out.push({
        ...finding,
        line_note: `Line ${method_line} of method ${method}: the class source line is not read in a read envelope (it sends no request built from an earlier answer); read the findings outside the envelope, directly or in batch mode.`,
      });
      continue;
    }
    const className = classOf(finding.location);
    if (className === undefined) {
      out.push({
        ...finding,
        line_note: `Line ${method_line} of method ${method}: the location names no class source.`,
      });
      continue;
    }
    let structure = structures.get(className);
    if (structure === undefined) {
      const answered = await structureOf(read, className);
      if ('ended' in answered) return answered.ended;
      structure = answered;
      structures.set(className, structure);
    }
    out.push(placed(finding, method, method_line, structure));
  }
  return succeeded(out);
}
