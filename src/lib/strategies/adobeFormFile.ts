/**
 * The file an Adobe form's action answered (`SFPF/5F`): the layout (the XDP)
 * of `download`, the data schema (the XSD) of `downloadxsd`.
 *
 * The action answers an `actions:actionResult` whose `genericui:uiInfo`
 * holds a `genericui:content` whose `adtcore:content` is the base64 of a
 * JSON object, `{ "file": <base64 of the file> }` — `{}` when the form has
 * none (adt-clients' README, "Adobe forms"; the shape measured on premise,
 * 2026-12-25). The `adtcore:content` of `genericui:schema` and
 * `genericui:configuration` beside it are the action's UI description, not
 * the file. The answer comes from outside the type system, so each layer
 * is read and checked here: plain code, no pattern over the text.
 *
 * SAP refuses an action in the same document with a `200`: `status="ERROR"`
 * on the `actionResult` and its words in `actions:message/actions:shortText`
 * (measured on premise, 2026-12-29: `downloadxsd` of a form built on an
 * interface, which has no data provider). That is SAP's refusal, read from
 * the status attribute, and its words are passed on as SAP gave them.
 */
import { parseJson } from '../json';
import { child, localName, text, walk } from '../xml/tree';
import { attributeOf, parseStructure, walkStructure } from './reading';

/** What an action's answer carries: its file, none, or nothing this reads. */
export type AdobeFormFile =
  | { readonly kind: 'file'; readonly file: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'refused'; readonly words: readonly string[] }
  | { readonly kind: 'unreadable' };

const UNREADABLE: AdobeFormFile = { kind: 'unreadable' };

/** The UTF-8 text of a base64 value. */
function fromBase64(value: string): string {
  return Buffer.from(value.trim(), 'base64').toString('utf8');
}

/** The file `actionResult` (an `actions:actionResult` document) carries. */
export function adobeFormFileOf(actionResult: string): AdobeFormFile {
  const document = parseStructure(actionResult);
  const root = walkStructure(document).find(
    (visit) =>
      visit.path.length === 0 && localName(visit.name) === 'actionResult',
  );
  if (root !== undefined && attributeOf(root.node, 'status') === 'ERROR') {
    // SAP's words, each message's short text, as they came.
    const words = walkStructure(root.node).flatMap((visit) => {
      const said =
        localName(visit.name) === 'shortText' ? text(visit.node) : undefined;
      return said === undefined || said.trim() === '' ? [] : [said];
    });
    return { kind: 'refused', words };
  }
  const content = walk(document).find(
    (visit) =>
      visit.name === 'genericui:content' &&
      visit.path.some((outer) => localName(outer.name) === 'actionResult'),
  );
  const encoded =
    content === undefined
      ? undefined
      : text(child(content.node, 'adtcore:content'));
  if (encoded === undefined || encoded.trim() === '') return UNREADABLE;
  const json = parseJson(fromBase64(encoded));
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    return UNREADABLE;
  }
  const file = json.file;
  if (file === undefined) return { kind: 'none' };
  if (typeof file !== 'string') return UNREADABLE;
  return { kind: 'file', file: fromBase64(file) };
}

/**
 * An action's answer that carries no file this tool can read (its content
 * not base64 JSON, or `file` no string): not SAP's refusal, and not a form
 * without the part — the read stops and says so, rather than answering a
 * guess. The action is named (`download`, `downloadxsd`), nothing of the
 * answer's text.
 */
export class UnreadableAdobeFormFile extends Error {
  readonly action: 'download' | 'downloadxsd';
  constructor(action: 'download' | 'downloadxsd') {
    super(
      `The ${action} action answered no file this tool can read: its content is not a JSON document naming the file in base64.`,
    );
    this.name = 'UnreadableAdobeFormFile';
    this.action = action;
  }
}
