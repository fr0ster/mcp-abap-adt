/**
 * Element info documents as SAP answers them for a table (measured on
 * premise, 2026-12-14), sanitised to invented names: the object, its fields,
 * an include holding a nested include, an append, and its package last.
 */

export const ELEMENT_INFO = 'application/vnd.sap.adt.elementinfo+xml';

const NS =
  'xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:adtcore="http://www.sap.com/adt/core"';

/** One property entry. */
function entry(key: string, value: string): string {
  return `<abapsource:entry abapsource:key="${key}">${value}</abapsource:entry>`;
}

/** A short text. */
function text(words: string): string {
  return `<abapsource:documentation abapsource:rel="shorttext" abapsource:type="text/plain">${words}</abapsource:documentation>`;
}

/** A field component. */
function field(name: string, entries: string[], shortText?: string): string {
  return (
    `<abapsource:elementInfo adtcore:type="TABL/DTF" adtcore:name="${name}">` +
    `<abapsource:properties>${entries.join('')}</abapsource:properties>` +
    (shortText === undefined ? '' : text(shortText)) +
    '</abapsource:elementInfo>'
  );
}

/** An `.include` or `.append` component naming `structure`. */
function included(
  kind: '.include' | '.append',
  structure: string,
  entries: string[],
  shortText: string,
): string {
  return (
    `<abapsource:elementInfo adtcore:uri="/sap/bc/adt/ddic/structures/${structure}/source/main" adtcore:type="TABL/DS" adtcore:name="${kind}">` +
    `<abapsource:properties>${entry('ddicIncludeName', structure)}${entries.join('')}</abapsource:properties>` +
    text(shortText) +
    '</abapsource:elementInfo>'
  );
}

/** A table with a key, an include holding a nested include, and an append. */
export const TABLE_DOCUMENT =
  '<?xml version="1.0" encoding="utf-8"?>' +
  `<abapsource:elementInfo adtcore:uri="/sap/bc/adt/ddic/tables/zfx_tab" adtcore:type="TABL/DT" adtcore:name="zfx_tab" ${NS}>` +
  '<abapsource:properties/>' +
  text('Fixture table') +
  field(
    'client',
    [
      entry('ddicIsKey', 'true'),
      entry('ddicDataElement', 'mandt'),
      entry('ddicDataType', 'clnt'),
      entry('ddicLength', '000003'),
    ],
    'Client',
  ) +
  field('amount', [
    entry('ddicIsKey', 'false'),
    entry('ddicDataType', 'dec'),
    entry('ddicLength', '000015'),
    entry('ddicDecimals', '000002'),
  ]) +
  included('.include', 'zfx_inc', [], 'Fixture include') +
  field(
    'inc_a',
    [
      entry('ddicIsKey', 'false'),
      entry('ddicDataElement', 'zfx_de'),
      entry('ddicDataType', 'char'),
      entry('ddicLength', '000010'),
      entry('ddicIsPartOfInclude', 'zfx_inc'),
      entry('ddicIncludeHierarchyLevel', '1'),
    ],
    'Fixture element',
  ) +
  included(
    '.include',
    'zfx_inner',
    [
      entry('ddicIsPartOfInclude', 'zfx_inc'),
      entry('ddicIncludeHierarchyLevel', '1'),
    ],
    'Nested include',
  ) +
  field('inner_a', [
    entry('ddicIsKey', 'false'),
    entry('ddicDataType', 'int4'),
    entry('ddicLength', '000010'),
    entry('ddicIsPartOfInclude', 'zfx_inner'),
    entry('ddicIncludeHierarchyLevel', '2'),
  ]) +
  included('.append', 'zzfx_app', [], 'Fixture append') +
  field('zzapp_a', [
    entry('ddicIsKey', 'false'),
    entry('ddicDataType', 'char'),
    entry('ddicLength', '000005'),
    entry('ddicIsPartOfInclude', 'zzfx_app'),
    entry('ddicIncludeHierarchyLevel', '1'),
  ]) +
  '<abapsource:elementInfo adtcore:uri="/sap/bc/adt/packages/zfx_pkg" adtcore:type="DEVC/K" adtcore:name="ZFX_PKG">' +
  `<abapsource:properties>${entry('parentName', 'ZFX_PKG')}</abapsource:properties>` +
  '</abapsource:elementInfo>' +
  '</abapsource:elementInfo>';

/** What SAP answers for a name that is no object (measured). */
export const NOTHING_DOCUMENT = `<?xml version="1.0" encoding="utf-8"?><abapsource:elementInfo ${NS}><abapsource:properties/></abapsource:elementInfo>`;

/** A data element's element info: an object, but no field list. */
export const DATA_ELEMENT_DOCUMENT =
  '<?xml version="1.0" encoding="utf-8"?>' +
  `<abapsource:elementInfo adtcore:uri="/sap/bc/adt/ddic/dataelements/zfx_de" adtcore:type="DTEL/DE" adtcore:name="zfx_de" ${NS}>` +
  `<abapsource:properties>${entry('ddicDataType', 'char')}</abapsource:properties>` +
  text('Fixture element') +
  '</abapsource:elementInfo>';

/** A structure named `name` whose one field `inner` is typed by `structure`, or is a CHAR 18. */
export function structureDocument(name: string, structure?: string): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    `<abapsource:elementInfo adtcore:uri="/sap/bc/adt/ddic/structures/${name}" adtcore:type="TABL/DS" adtcore:name="${name}" ${NS}>` +
    '<abapsource:properties/>' +
    (structure === undefined
      ? field('inner', [
          entry('ddicDataType', 'char'),
          entry('ddicLength', '000018'),
        ])
      : field('inner', [
          entry('ddicDataElement', structure),
          entry('ddicDataType', 'stru'),
        ])) +
    '</abapsource:elementInfo>'
  );
}
