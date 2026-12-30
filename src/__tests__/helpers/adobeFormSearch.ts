/**
 * The repository search an Adobe form's write asks for the form's kind, as
 * the on-premise system answered it (2026-12-30): a new form with its ADT
 * address, a classic one with its SAP GUI address.
 */

const SEARCH = '/sap/bc/adt/repository/informationsystem/search';

/** The request as the form tests list it: method and address, no query. */
export const KIND_SEARCH = `GET ${SEARCH}`;

/** Whether `url` is the search. */
export const isKindSearch = (url: string): boolean => url.startsWith(SEARCH);

/** The search's document: one hit of `name` at `uri`, or none. */
export function formHit(name: string, uri: string | undefined): string {
  return `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference${uri === undefined ? '' : ` adtcore:uri="${uri}"`} adtcore:type="SFPF/5F" adtcore:name="${name}" adtcore:packageName="$TMP" adtcore:description="A form"/></adtcore:objectReferences>`;
}

/**
 * The search's document for the search `url` asks of an Adobe form: a new
 * form of the name asked; `undefined` for any other request.
 */
export function newFormFound(url: string): string | undefined {
  if (!isKindSearch(url)) return undefined;
  const asked = new URL(url, 'https://example.com').searchParams;
  return asked.get('objectType') === 'SFPF'
    ? newFormHit(asked.get('query') ?? '')
    : undefined;
}

/** No object of that name. */
export const NO_FORM_HIT =
  '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"/>';

/** A new form's hit (made through ADT). */
export const newFormHit = (name: string): string =>
  formHit(name, `/sap/bc/adt/formobjects/sfpf5f/${name.toLowerCase()}`);

/** A classic form's hit (transaction SFP). */
export const classicFormHit = (name: string): string =>
  formHit(name, `/sap/bc/adt/vit/wb/object_type/sfpf5f/object_name/${name}`);
