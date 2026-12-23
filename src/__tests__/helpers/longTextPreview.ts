/**
 * Test support for the long-text read (`GetLongText`): the committed
 * fixtures of real `STXL` rows (`tests/fixtures/long-texts`), and data
 * preview documents built from rows, as ADT writes one — a column each, its
 * cells in row order, a blank cell self-closing.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { repositoryRoot } from './repoRoot';

/** Where the long-text fixtures live. */
export const LONG_TEXT_FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'long-texts',
);

/** A fixture: one text's key, its `STXL` rows as the preview answered them, the lines `RFC_READ_TEXT` gave. */
export interface LongTextFixture {
  readonly key: {
    readonly TDOBJECT: string;
    readonly TDNAME: string;
    readonly TDID: string;
    readonly TDSPRAS: string;
  };
  readonly stxl: readonly {
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
  readonly expected: readonly {
    readonly TDFORMAT: string;
    readonly TDLINE: string;
  }[];
}

/** The fixture file `name`, parsed: data from outside the type system, its shape checked by the tests that read it. */
export function longTextFixture(name: string): LongTextFixture {
  return JSON.parse(
    fs.readFileSync(path.join(LONG_TEXT_FIXTURES, name), 'utf8'),
  );
}

/** The names of every committed fixture, sorted. */
export function longTextFixtureNames(): string[] {
  return fs
    .readdirSync(LONG_TEXT_FIXTURES)
    .filter((name) => name.endsWith('.json'))
    .sort();
}

/** One row of a preview: its value per column. */
export type PreviewRow = Readonly<Record<string, string>>;

/** A data preview document of `rows` under `columns`. */
export function previewXml(
  columns: readonly string[],
  rows: readonly PreviewRow[],
): string {
  const escaped = (text: string) =>
    text.split('&').join('&amp;').split('<').join('&lt;');
  return (
    '<?xml version="1.0" encoding="utf-8"?><dataPreview:tableData xmlns:dataPreview="http://www.sap.com/adt/dataPreview">' +
    `<dataPreview:totalRows>${rows.length}</dataPreview:totalRows>` +
    columns
      .map(
        (name) =>
          `<dataPreview:columns><dataPreview:metadata dataPreview:name="${name}" dataPreview:type="C" dataPreview:description="${name}"/><dataPreview:dataSet>` +
          rows
            .map((row) => {
              const value = row[name] ?? '';
              return value === ''
                ? '<dataPreview:data/>'
                : `<dataPreview:data>${escaped(value)}</dataPreview:data>`;
            })
            .join('') +
          '</dataPreview:dataSet></dataPreview:columns>',
      )
      .join('') +
    '</dataPreview:tableData>'
  );
}

/** The `STXH` columns `GetLongText` reads. */
export const HEADER_COLUMNS = [
  'TDOBJECT',
  'TDNAME',
  'TDID',
  'TDSPRAS',
  'TDTITLE',
  'TDSTYLE',
  'TDFORM',
  'TDFUSER',
  'TDFDATE',
  'TDLUSER',
  'TDLDATE',
] as const;

/** The `STXL` columns `GetLongText` reads. */
export const LINE_COLUMNS = [
  'TDOBJECT',
  'TDNAME',
  'TDID',
  'TDSPRAS',
  'SRTF2',
  'CLUSTR',
  'CLUSTD',
] as const;

/** A header row of a standard text named `name`, its users the placeholder. */
export function headerRow(name: string): PreviewRow {
  return {
    TDOBJECT: 'TEXT',
    TDNAME: name,
    TDID: 'ST',
    TDSPRAS: 'E',
    TDTITLE: 'A title',
    TDSTYLE: 'SYSTEM',
    TDFORM: '',
    TDFUSER: 'SAPUSER01',
    TDFDATE: '19920922',
    TDLUSER: 'SAPUSER01',
    TDLDATE: '20200101',
  };
}

/** The `STXL` rows of fixture `f` under `name`, `SRTF2` with the preview's trailing blank. */
export function lineRows(f: LongTextFixture, name: string): PreviewRow[] {
  return f.stxl.map((row) => ({
    TDOBJECT: 'TEXT',
    TDNAME: name,
    TDID: 'ST',
    TDSPRAS: 'E',
    SRTF2: `${row.SRTF2} `,
    CLUSTR: row.CLUSTR,
    CLUSTD: row.CLUSTD,
  }));
}
