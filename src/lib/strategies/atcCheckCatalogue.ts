/**
 * The ATC check catalogue: every check a check variant can hold, by
 * category, with its class and its parameters' descriptions — the form
 * template (`/atc/checkvariants/formtemplate`; measured on premise,
 * 2026-12-29: 158 checks, 336 KB).
 */
import { attr, child, childAt, text, type XmlRead } from '../xml/tree';
import { atcRoot } from './atcDocumentRoot';
import { atcElements } from './atcFindings';

/** A parameter of a check: its name and what it is. */
export interface CatalogueParameter {
  readonly name: string;
  readonly description: string;
}

/** A check of the catalogue. */
export interface CatalogueCheck {
  readonly category: string;
  readonly check: string;
  readonly title: string;
  readonly class: string;
  readonly parameters: readonly CatalogueParameter[];
}

const nameOf = (element: XmlRead): string =>
  attr(child(element, '@'), 'name') ?? '';

export function parseCheckCatalogue(
  document: string,
): readonly CatalogueCheck[] {
  const categories = childAt(
    atcRoot(document, 'formTemplate'),
    'availableCheckCategories',
    'availableCheckCategory',
  );
  return atcElements(categories).flatMap((category) =>
    atcElements(child(category, 'check')).map((check) => {
      const object = child(check, 'checkObject');
      const content = child(object, 'content');
      return {
        category: nameOf(child(category, 'checkCategoryObject')),
        check: nameOf(object),
        title: attr(child(object, '@'), 'description') ?? '',
        class: nameOf(child(content, 'implementingClass')),
        parameters: atcElements(
          childAt(content, 'parameters', 'parameter'),
        ).map((parameter) => ({
          name: text(child(parameter, 'parameterName')) ?? '',
          description: text(child(parameter, 'parameterDescription')) ?? '',
        })),
      };
    }),
  );
}
