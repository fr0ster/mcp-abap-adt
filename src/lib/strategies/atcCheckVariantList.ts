/**
 * The check variants of the system (`/atc/variants`, a
 * `nameditem:namedItemList`): repository and classic ones alike, by name and
 * description. The document's `totalItemCount` counts what came back, so it
 * never says the list was cut (measured on premise, 2026-12-29).
 */
import { child, text, type XmlRead } from '../xml/tree';
import { atcRoot } from './atcDocumentRoot';
import { atcElements } from './atcFindings';

/** A check variant as the list names it. */
export interface ListedCheckVariant {
  readonly name: string;
  readonly description: string;
}

/** The list as read. */
export interface CheckVariantList {
  readonly variants: readonly ListedCheckVariant[];
}

const childText = (element: XmlRead, name: string): string =>
  text(child(element, name)) ?? '';

export function parseCheckVariantList(document: string): CheckVariantList {
  const list = atcRoot(document, 'namedItemList');
  return {
    variants: atcElements(child(list, 'namedItem')).map((item) => ({
      name: childText(item, 'name'),
      description: childText(item, 'description'),
    })),
  };
}
