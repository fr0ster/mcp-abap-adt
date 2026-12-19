/**
 * A YAML document a caller wrote (an own profile, the frontmatter of a guide
 * or a prompt), read once into JSON values. It comes from outside: an alias
 * is not taken, since a few lines of them stand for a document of any size,
 * and a fault names a position, never the parser's text.
 */
import { loadAll } from 'js-yaml';
import { isJsonObject, type JsonObject, jsonOf } from './json.js';
import { childAt } from './thrownValue.js';

/** Where a parse failed, as a refusal names it: ` (line 2, column 5)`; empty where the parser gives no position. */
export function yamlPosition(error: unknown): string {
  const line = childAt(error, 'mark', 'line');
  const column = childAt(error, 'mark', 'column');
  return typeof line === 'number' && typeof column === 'number'
    ? ` (line ${line + 1}, column ${column + 1})`
    : '';
}

/** The mapping `text` holds — an empty one for no document —, or its fault, a clause whose subject is the text. */
export function readYamlMapping(
  text: string,
): { readonly mapping: JsonObject } | { readonly fault: string } {
  let documents: readonly unknown[];
  try {
    documents = loadAll(text, { maxAliases: 0 });
  } catch (error) {
    return {
      fault: `is not valid YAML, repeats a key or uses an alias${yamlPosition(error)}`,
    };
  }
  if (documents.length > 1) return { fault: 'holds more than one document' };
  if (documents.length === 0) return { mapping: {} };
  // As the parser gives it, never through JSON text, which would write
  // `null` for an infinity and so a key stated for one not given.
  const value = jsonOf(documents[0]);
  return value === undefined || !isJsonObject(value)
    ? { fault: 'is not a mapping of keys' }
    : { mapping: value };
}
