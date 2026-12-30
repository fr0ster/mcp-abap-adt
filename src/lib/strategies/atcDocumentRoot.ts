import type { XmlElement } from '../xml/node';
import { child, isElement } from '../xml/tree';
import { atcElements, parseAtcDocument } from './atcFindings';

/** The root element `name` (without its prefix) of an ATC `document`; throws when the document has another, so an answer that is not read is never an empty one. */
export function atcRoot(document: string, name: string): XmlElement {
  const [top] = atcElements(parseAtcDocument(document));
  const root = child(top, name);
  // An element with nothing in it parses to an empty text.
  if (root === '') return {};
  if (!isElement(root)) {
    throw new Error(`The answer is not the document expected: no ${name}.`);
  }
  return root;
}
