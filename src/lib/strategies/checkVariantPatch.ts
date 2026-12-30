/**
 * A check variant's document with its checks changed: the write of a variant
 * replaces the whole document, so the document read is patched and written
 * back, and every check the caller did not name stays as it was. A check's
 * parameters are a JSON document of all of them (`atcCheckParameters.ts`):
 * SAP keeps one that lacks some and refuses the variant's activation then
 * (measured on premise, 2026-12-30), so values are set in the whole document
 * — the variant's own, or the check's defaults for a check it does not hold.
 */
import { isJsonObject, type JsonValue, jsonAt, parseJson } from '../json';
import type { XmlList, XmlNode } from '../xml/node';
import {
  buildOrdered,
  escapeOrderedText,
  ORDERED_ATTRIBUTES,
  type OrderedElement,
  orderedElement,
  orderedElements,
  orderedText,
  orderedTextMember,
  parseOrdered,
  replaceOrderedMember,
} from '../xml/ordered';
import { attr, child, elements, listOf, localName } from '../xml/tree';
import { PATCH_STEP } from './documentPatch';
import { withStep } from './step';
import { failed, type StepResponse, succeeded } from './stepResponse';
import { decodeXmlReferences } from './usageSnippets';

/** The value a parameter is set to: one, or the whole list of a parameter that holds several. */
export interface ParameterChange {
  readonly name: string;
  readonly value: string | readonly string[];
}

/** A check to hold, with the values to set. */
export interface CheckChange {
  readonly check: string;
  readonly parameters: readonly ParameterChange[];
}

/** The changes of a variant's document. */
export interface CheckVariantChanges {
  readonly description?: string | undefined;
  readonly checks: readonly CheckChange[];
  readonly removeChecks: readonly string[];
}

/** The code of a change the variant's checks have no place for. */
export const CHECK_CHANGE_REFUSED = 'CHECK_CHANGE_REFUSED';

/** The refusal of a change, in `message`; nothing is written after it. */
export const changeRefused = (message: string) =>
  failed(
    withStep(
      {
        origin: 'refusal',
        code: CHECK_CHANGE_REFUSED,
        message: `${message}; nothing was changed`,
      },
      PATCH_STEP,
    ),
    PATCH_STEP,
  );

const CHECK_NAMESPACE = 'http://www.sap.com/wbobj/atc/chkvCheck';
const CHECK_OBJECT_NAMESPACE = 'http://www.sap.com/wbobj/atc/chko';

/** The elements of `members` named `name` without its prefix, at any depth. */
const named = (members: XmlList, name: string): OrderedElement[] =>
  orderedElements(members).filter((each) => localName(each.name) === name);

/** The attribute `name` of an ordered element. */
const attribute = (element: OrderedElement | undefined, name: string) =>
  attr(child(element?.member, ORDERED_ATTRIBUTES), name);

/** `value` of the parameter `sent` of `check` in SAP's own form of it. */
function withValue(
  check: string,
  sent: JsonValue,
  { name, value }: ParameterChange,
): StepResponse<JsonValue> {
  if (!isJsonObject(sent)) {
    return changeRefused(`The parameter ${name} of ${check} is not read`);
  }
  if (jsonAt(sent, 'valueRangeList') !== undefined) {
    return changeRefused(
      `The parameter ${name} of ${check} holds ranges, which are not set here`,
    );
  }
  const several = jsonAt(sent, 'valueList') !== undefined;
  if (several !== (typeof value !== 'string')) {
    return changeRefused(
      `The parameter ${name} of ${check} holds ${several ? 'a list of values' : 'one value'}`,
    );
  }
  return succeeded(
    typeof value === 'string'
      ? { ...sent, value }
      : { ...sent, valueList: [...value] },
  );
}

/** The parameters document `document` of `check` with `parameters` set in it. */
export function parametersWith(
  check: string,
  document: string,
  parameters: readonly ParameterChange[],
): StepResponse<string> {
  if (parameters.length === 0) return succeeded(document);
  const parsed = parseJson(document);
  if (parsed === undefined || !isJsonObject(parsed)) {
    return changeRefused(`The parameters of ${check} are not a JSON document`);
  }
  const held = jsonAt(parsed, 'parameters') ?? [];
  if (!Array.isArray(held)) {
    return changeRefused(`The parameters of ${check} are not a list`);
  }
  const names = held.map((each) => jsonAt(each, 'name'));
  const changed: JsonValue[] = [...held];
  for (const parameter of parameters) {
    const at = names.indexOf(parameter.name);
    const sent = changed[at];
    if (sent === undefined) {
      const known = names.filter((name) => typeof name === 'string');
      return changeRefused(
        `${check} has no parameter ${parameter.name}; it has ${known.length === 0 ? 'none' : known.join(', ')}`,
      );
    }
    const set = withValue(check, sent, parameter);
    if (!set.ok) return set;
    changed[at] = set.getResult().value;
  }
  return succeeded(JSON.stringify({ ...parsed, parameters: changed }));
}

/** A check as the variant's document holds it (measured write). */
const checkElement = (check: string, values: XmlList) =>
  orderedElement(
    'chkvcheck:check',
    [
      orderedElement('chko:checkObject', [orderedElement('chko:content', [])], {
        'adtcore:name': escapeOrderedText(check),
        'xmlns:chko': CHECK_OBJECT_NAMESPACE,
      }),
      orderedElement('chkvcheck:parameterValueXml', values),
    ],
    { 'xmlns:chkvcheck': CHECK_NAMESPACE },
  );

/** The ordered element `element` holding `content`, its name and attributes kept. */
const holding = (element: OrderedElement, content: XmlList) => {
  const [attributes] = elements(child(element.member, ORDERED_ATTRIBUTES));
  return orderedElement(element.name, content, attributes);
};

/**
 * `document` with `changes`; `defaults` is the parameters document of each
 * check it does not hold yet. Refused, with nothing to write, where a change
 * has no place.
 */
export function changedCheckVariant(
  document: string,
  changes: CheckVariantChanges,
  defaults: ReadonlyMap<string, string>,
): StepResponse<string> {
  const members = listOf(parseOrdered(document));
  const [content] = named(members, 'content');
  const [root] = named(members, 'checkvariant');
  if (content === undefined || root === undefined) {
    return changeRefused('The variant read holds no content to change');
  }
  const held = new Map(
    named(content.content, 'check').map((each) => {
      const [object] = named(each.content, 'checkObject');
      return [attribute(object, 'adtcore:name') ?? '', each] as const;
    }),
  );
  // The checks changed, by the member each is in the document: the one that
  // takes its place, or none.
  const changed = new Map<XmlNode, readonly XmlNode[]>();
  const added: XmlNode[] = [];
  for (const name of changes.removeChecks) {
    const removed = held.get(name);
    if (removed === undefined) {
      return changeRefused(
        `The variant holds no check ${name} to remove; it holds ${held.size === 0 ? 'none' : [...held.keys()].join(', ')}`,
      );
    }
    changed.set(removed.member, []);
  }
  for (const { check, parameters } of changes.checks) {
    const kept = held.get(check);
    const [value] =
      kept === undefined ? [] : named(kept.content, 'parameterValueXml');
    const own =
      value === undefined
        ? undefined
        : decodeXmlReferences(orderedText(value.content));
    const from = own?.trim() ? own : defaults.get(check);
    if (from === undefined) {
      // A check the variant holds without values, asked for none.
      if (kept !== undefined && parameters.length === 0) continue;
      return changeRefused(`The parameters of ${check} are not read`);
    }
    const written = parametersWith(check, from, parameters);
    if (!written.ok) return written;
    const values = [orderedTextMember(written.getResult().value)];
    if (kept === undefined) added.push(checkElement(check, values));
    else if (value !== undefined) {
      changed.set(kept.member, [
        holding(
          kept,
          replaceOrderedMember(kept.content, value.member, [
            holding(value, values),
          ]),
        ),
      ]);
    }
  }
  const inside = [
    ...content.content.flatMap((member) => changed.get(member) ?? [member]),
    ...added,
  ];
  const patched = replaceOrderedMember(members, content.member, [
    holding(content, inside),
  ]);
  return succeeded(
    buildOrdered(
      changes.description === undefined
        ? patched
        : described(patched, changes.description),
    ),
    PATCH_STEP,
  );
}

/** `members` with the variant's own description. */
function described(members: XmlList, description: string): XmlNode[] {
  const [root] = named(members, 'checkvariant');
  if (root === undefined) return [...members];
  const [attributes] = elements(child(root.member, ORDERED_ATTRIBUTES));
  return replaceOrderedMember(members, root.member, [
    orderedElement(root.name, root.content, {
      ...attributes,
      'adtcore:description': escapeOrderedText(description),
    }),
  ]);
}
