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
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(refusalFields(refusal)) }],
  };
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
function droppedFields(dropped: DroppedCandidate): AnswerObject {
  return {
    address: addressFields(dropped.address),
    answer: failedEntry(dropped.answer),
  };
}

/** A refusal's fields: `not_found`'s dropped candidates flattened too. */
export function refusalFields(refusal: SourcePartsRefusal): AnswerObject {
  if (refusal.code === 'not_found' && refusal.dropped !== undefined) {
    const { dropped, ...rest } = refusal;
    return { ...plainFields(rest), dropped: dropped.map(droppedFields) };
  }
  return plainFields(refusal);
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
