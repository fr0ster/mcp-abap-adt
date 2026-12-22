import {
  child,
  type Element,
  entries,
  isElement,
  isList,
  type XmlList,
  type XmlNode,
  type XmlRead,
} from '../xml/tree';
import { parseStructure } from './reading';

/**
 * One message of a message class, read out of the class document ADT answers
 * a message read with.
 *
 * ADT has no resource for a single message: a read answers the whole class,
 * every message in it (measured on premise, BASIS 816, 2026-10-21: a class of
 * 900 messages answered 613,165 bytes for one of them). Each message is an
 * `mc:messages` element under `mc:messageClass`, its fields as attributes —
 * `mc:msgno`, `mc:msgtext`, `mc:selfexplainatory`, `mc:documented`,
 * `mc:lastchangedby`, `mc:lastmodified`, `adtcore:name` — and its links as
 * `atom:link` children.
 */
export interface ClassMessage {
  /** The element's attributes, each under its name without the prefix. */
  readonly fields: Record<string, string>;
  /** The element as parsed, attributes verbatim, children included. */
  readonly element: XmlRead;
}

const asArray = (value: XmlNode | undefined): XmlList =>
  isList(value) ? value : value === undefined ? [] : [value];

const attributesOf = (element: XmlRead): Element => {
  const group = child(element, '@');
  return isElement(group) ? group : {};
};

/**
 * The attributes under their local names. A local name two prefixes share
 * keeps both, each under its full name, so neither hides the other.
 */
function localFields(attributes: Element): Record<string, string> {
  const local = (name: string) => name.slice(name.indexOf(':') + 1);
  const counts = new Map<string, number>();
  for (const name of Object.keys(attributes)) {
    counts.set(local(name), (counts.get(local(name)) ?? 0) + 1);
  }
  const fields: Record<string, string> = {};
  for (const [name, value] of entries(attributes)) {
    const key = counts.get(local(name)) === 1 ? local(name) : name;
    fields[key] = String(value);
  }
  return fields;
}

/** The value under the key whose local name (the part after any prefix) is `name`. */
const byLocalName = (node: XmlRead, name: string): XmlNode | undefined =>
  entries(node).find(([k]) => k.slice(k.indexOf(':') + 1) === name)?.[1];

/**
 * The message numbered `msgno` in `document`, compared as the string SAP
 * wrote (`001`, never `1`) — the same comparison, on the same local names
 * whatever the prefix, as the refusal of a missing number makes
 * (`analyseMessageClassMessage`). `undefined` when the document holds no such
 * message.
 */
export function classMessageOf(
  document: string,
  msgno: string,
): ClassMessage | undefined {
  const root = byLocalName(parseStructure(document), 'messageClass');
  const element = asArray(byLocalName(root, 'messages')).find(
    (m) => String(byLocalName(attributesOf(m), 'msgno') ?? '') === msgno,
  );
  if (element === undefined) return undefined;
  return { fields: localFields(attributesOf(element)), element };
}

/**
 * A message class as its document holds it: the class's own attributes
 * (its description, master language …, each under its local name, the
 * namespace declarations left out) and every message, in the document's
 * order. The parse decodes the attribute values, so a text reads `&1`, never
 * `&amp;1`. `undefined` when the document holds no message class.
 */
export interface ClassMessages {
  readonly fields: Record<string, string>;
  readonly messages: readonly ClassMessage[];
}

/** The message class of `document` with all its messages ({@link ClassMessages}). */
export function classMessagesOf(document: string): ClassMessages | undefined {
  const root = byLocalName(parseStructure(document), 'messageClass');
  if (root === undefined || !isElement(root)) return undefined;
  const declared: Element = Object.fromEntries(
    entries(attributesOf(root)).filter(
      ([name]) => name !== 'xmlns' && !name.startsWith('xmlns:'),
    ),
  );
  const fields = localFields(declared);
  const messages = asArray(byLocalName(root, 'messages')).map((element) => ({
    fields: localFields(attributesOf(element)),
    element,
  }));
  return { fields, messages };
}
