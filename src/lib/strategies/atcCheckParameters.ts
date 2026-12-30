/**
 * A check's parameter values as ADT writes them: a JSON document
 * (`checkName`, `parameters[]`), the same in a check variant
 * (`chkvcheck:parameterValueXml`) and as a check's defaults
 * (`formtemplate?test=<check>`). A parameter holds one `value`, several in
 * `valueList`, or the ranges of a selection in `valueRangeList` (measured on
 * premise, 2026-12-30: the ranges only ever empty, so they are answered as
 * sent).
 */
import { isJsonObject, type JsonValue, jsonAt, parseJson } from '../json';

/** A parameter and its value: SAP's text, or its list of values or ranges as sent. */
export interface CheckParameter {
  readonly name: string;
  readonly value: JsonValue;
}

/** The parameters of the JSON `document`; `undefined` when it is not one. None when it is empty or names none. */
export function checkParametersOf(
  document: string,
): readonly CheckParameter[] | undefined {
  if (document.trim() === '') return [];
  const parsed = parseJson(document);
  if (parsed === undefined || !isJsonObject(parsed)) return undefined;
  const listed = jsonAt(parsed, 'parameters');
  if (listed === undefined) return [];
  if (!Array.isArray(listed)) return undefined;
  const parameters: CheckParameter[] = [];
  for (const each of listed) {
    const name = jsonAt(each, 'name');
    const value =
      jsonAt(each, 'value') ??
      jsonAt(each, 'valueList') ??
      jsonAt(each, 'valueRangeList');
    if (typeof name !== 'string' || value === undefined) return undefined;
    parameters.push({ name, value });
  }
  return parameters;
}
