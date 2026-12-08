/**
 * How a source-parts read answers a refusal (spec §1.5): every refusal is
 * `{ code, message, …payload }`, its words fixed plus the payload's values,
 * never SAP's text, answered as the tool's error answer with the payload as
 * fields. Inside an answer that holds several results (the parts of a
 * `GetSourcePart` call, the interfaces of the outline's `parts` view) one
 * result's refusal is `{ kind: "refusal", code, …payload }`, and SAP's
 * refusal of one request `{ kind: "sap", … }` as `answer()` gives a member's
 * failure (spec §5.3).
 */

import { answerFailure, type McpResult } from '../answer';
import {
  failureAnswerFromPayload,
  typedFailurePayload,
} from '../auth/answerFailure';
import {
  type AnswerObject,
  answerObjectOf,
  isJsonObject,
  parseJson,
} from '../json';
import type {
  AnalyzerRefusal,
  DroppedCandidate,
  FullAddress,
  SapAnswer,
  SourcePartsRefusal,
} from './types';

/** A refusal as the tool's error answer: its code, its words, its payload as fields. */
export function refusalAnswer(refusal: SourcePartsRefusal): McpResult {
  return failureAnswerFromPayload(refusalFields(refusal));
}

/** The analyzer's data as plain answer JSON: what serialising it writes. */
export function plainFields(value: object): AnswerObject {
  return answerObjectOf(value) ?? {};
}

/** An address as an answer carries it. */
export function addressFields(address: FullAddress): AnswerObject {
  return plainFields(address);
}

/** A dropped candidate as an answer carries it: its address and its answer flattened. */
function droppedFields(
  dropped: DroppedCandidate,
  fields: (failed: AnalyzerRefusal | SapAnswer) => AnswerObject,
): AnswerObject {
  return {
    address: addressFields(dropped.address),
    answer: fields(dropped.answer),
  };
}

/** The codes whose words `refusalFields` supplies. */
export type UpdateCode = Extract<
  SourcePartsRefusal,
  {
    code:
      | 'edits_empty'
      | 'include_not_member'
      | 'not_writable'
      | 'include_denied'
      | 'source_changed'
      | 'inactive_version'
      | 'diff_malformed'
      | 'hunks_order'
      | 'hunks_overlap'
      | 'part_outside'
      | 'hunk_outside'
      | 'hunk_mismatch'
      | 'edits_overlap';
  }
>['code'];

const HUNK_NUMBERING =
  'Hunk line 1 is first_line for relative_to "part", or the include\'s first line for relative_to "include".';

/** The fixed words of the partial update's refusals, by code (spec §6). */
export const UPDATE_WORDS: Record<UpdateCode, string> = {
  edits_empty: 'edits is empty: nothing to apply, nothing was sent.',
  include_not_member:
    "The include is not one of the object's include links, nothing was sent.",
  include_denied:
    'The include is written by a tool the deny list closes, so its partial update is closed too, nothing was sent.',
  not_writable:
    "The function group's main source is not written by a partial update, nothing was sent.",
  source_changed:
    'The source changed since it was read: its hash is not source_hash, nothing was written.',
  inactive_version:
    'An inactive version of the source exists, and the diff does not rest on it, nothing was written; change your own unactivated change with version "inactive".',
  diff_malformed: 'The diff is malformed, nothing was written.',
  hunks_order: 'The hunks of the diff are not in order, nothing was written.',
  hunks_overlap: 'Two hunks of the diff overlap, nothing was written.',
  part_outside: 'The part lies outside the include, nothing was written.',
  hunk_outside: `A hunk lies outside its range, nothing was written. ${HUNK_NUMBERING}`,
  hunk_mismatch: `A hunk does not match the source it is applied to, nothing was written. ${HUNK_NUMBERING}`,
  edits_overlap: 'Two edits overlap, nothing was written.',
};

function isUpdateCode(code: string): code is UpdateCode {
  return Object.hasOwn(UPDATE_WORDS, code);
}

/** A refusal's fields: `not_found`'s dropped candidates flattened too. */
export function refusalFields(
  refusal: SourcePartsRefusal,
  failureFields = failedEntry,
): AnswerObject {
  const words = isUpdateCode(refusal.code)
    ? UPDATE_WORDS[refusal.code]
    : undefined;
  if (words !== undefined && !('message' in refusal)) {
    return { ...plainFields(refusal), message: words };
  }
  if (refusal.code === 'not_found' && refusal.dropped !== undefined) {
    const { dropped, ...rest } = refusal;
    return {
      ...plainFields(rest),
      dropped: dropped.map((candidate) =>
        droppedFields(candidate, failureFields),
      ),
    };
  }
  return plainFields(refusal);
}

/** A SAP failure's original safe payload, before text projection. */
export function sapFailurePayload(answer: SapAnswer): AnswerObject | undefined {
  return typedFailurePayload(answerFailure(answer.error));
}

/** Original safe failure fields, including nested rejected candidates, without reading legacy text. */
export function typedLocatedFailurePayload(
  failed: AnalyzerRefusal | SapAnswer,
): AnswerObject {
  return failed.kind === 'refusal'
    ? refusalFields(failed.refusal, (nested) => ({
        kind: nested.kind,
        ...typedLocatedFailurePayload(nested),
      }))
    : (sapFailurePayload(failed) ?? {});
}

/** SAP's refusal of one request, as `answer()` gives a member's failure. */
export function sapFields(answer: SapAnswer): AnswerObject {
  const failure = answerFailure(answer.error);
  const parsed = parseJson(failure.content[0]?.text ?? '');
  return parsed !== undefined && isJsonObject(parsed) ? parsed : {};
}

/** One result's refusal inside an answer: `{ kind, …fields }`. */
export function failedEntry(failed: AnalyzerRefusal | SapAnswer): AnswerObject {
  return failed.kind === 'refusal'
    ? { kind: 'refusal', ...refusalFields(failed.refusal) }
    : { kind: 'sap', ...sapFields(failed) };
}

/** A call-level refusal of the analyzer as the tool's answer. */
export function failedAnswer(failed: AnalyzerRefusal | SapAnswer): McpResult {
  return failed.kind === 'refusal'
    ? refusalAnswer(failed.refusal)
    : answerFailure(failed.error);
}
