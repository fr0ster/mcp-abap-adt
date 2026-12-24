/**
 * The variant view of the cluster decoder (`lib/clusters/variantValues.ts`)
 * over real `VARI` `VA` rows (`tests/fixtures/clusters`): every element as
 * `RS_VARIANT_CONTENTS_RFC` gave it (parameters of type C, D, T, N and P;
 * select-options empty, of one range and of a BT range); version 05 refused,
 * named; and the shapes not measured — a deep table, a table of another
 * layout, a field of several values — refused with their reason.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import type {
  ClusterObject,
  ClusterRow,
} from '../../../lib/clusters/exportCluster';
import * as exportCluster from '../../../lib/clusters/exportCluster';
import {
  VARIANT_VALUE_REFUSAL_WORDS,
  type VariantValue,
  variantValues,
} from '../../../lib/clusters/variantValues';
import { repositoryRoot } from '../../helpers/repoRoot';

/** A committed `VARI` fixture: its rows and the elements the RFC gave. */
interface VariantFixture {
  readonly rows: readonly {
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
  readonly expected: readonly Readonly<Record<string, string>>[];
}

function fixture(name: string): VariantFixture {
  return JSON.parse(
    fs.readFileSync(
      path.join(
        repositoryRoot(__dirname),
        'tests',
        'fixtures',
        'clusters',
        name,
      ),
      'utf8',
    ),
  );
}

function rowsOf(f: VariantFixture): ClusterRow[] {
  return f.rows.map((row) => ({
    srtf2: row.SRTF2,
    clustr: row.CLUSTR,
    clustd: row.CLUSTD,
  }));
}

/** The values as the RFC's VALUTABL lists them: a parameter one P row, a select-option one S row per range, an empty one a row of blanks. */
function asValutab(values: readonly VariantValue[]) {
  return values.flatMap((value) =>
    value.kind === 'parameter'
      ? [
          {
            SELNAME: value.name,
            KIND: 'P',
            SIGN: '',
            OPTION: '',
            LOW: value.value,
            HIGH: '',
          },
        ]
      : value.ranges.length === 0
        ? [
            {
              SELNAME: value.name,
              KIND: 'S',
              SIGN: '',
              OPTION: '',
              LOW: '',
              HIGH: '',
            },
          ]
        : value.ranges.map((range) => ({
            SELNAME: value.name,
            KIND: 'S',
            SIGN: range.sign,
            OPTION: range.option,
            LOW: range.low,
            HIGH: range.high,
          })),
  );
}

const MEASURED = [
  'VARI_VA_RFKQSF10_1.json',
  'VARI_VA_RMVKON00_MBW_ABR.json',
  'VARI_VA_SCWM_SAPLUI_DLV_PRD_24111804453270.json',
] as const;

describe('variantValues over VARI fixtures', () => {
  for (const name of MEASURED) {
    it(`${name}: every element as RS_VARIANT_CONTENTS_RFC gave it`, () => {
      const f = fixture(name);
      const read = variantValues(rowsOf(f));
      assert.ok(read.ok, JSON.stringify(read));
      assert.deepEqual(asValutab(read.value.values), f.expected);
      assert.deepEqual(read.value.refused, []);
      assert.deepEqual(read.value.unmeasured, []);
    });
  }

  it('reads a BT range and a packed parameter as stored', () => {
    const read = variantValues(rowsOf(fixture('VARI_VA_RFKQSF10_1.json')));
    assert.ok(read.ok);
    const byName = new Map(
      read.value.values.map((value) => [value.name, value]),
    );
    assert.deepEqual(byName.get('S_AUGDT'), {
      kind: 'select-option',
      name: 'S_AUGDT',
      ranges: [{ sign: 'I', option: 'BT', low: '19970101', high: '19971231' }],
    });
    assert.deepEqual(byName.get('P_THRES'), {
      kind: 'parameter',
      name: 'P_THRES',
      value: '0.00',
    });
  });

  it('a blank time parameter reads as empty, as the RFC gives it', () => {
    const read = variantValues(
      rowsOf(fixture('VARI_VA_SCWM_SAPLUI_DLV_PRD_24111804453270.json')),
    );
    assert.ok(read.ok);
    const tutfr = read.value.values.find((value) => value.name === 'PI_TUTFR');
    assert.deepEqual(tutfr, { kind: 'parameter', name: 'PI_TUTFR', value: '' });
  });

  it('refuses version 05 (code page 1100), named, nothing guessed', () => {
    const read = variantValues(
      rowsOf(fixture('VARI_VA_RFTBDF07_SAP_ALL.json')),
    );
    assert.equal(read.ok, false);
    assert.ok(!read.ok);
    assert.equal(read.reason, 'version-not-measured');
    assert.match(VARIANT_VALUE_REFUSAL_WORDS[read.reason], /05/);
  });

  it('passes a cluster refusal on: no rows', () => {
    const read = variantValues([]);
    assert.ok(!read.ok);
    assert.equal(read.reason, 'no-rows');
  });
});

/** A cluster's objects with one changed, through the decoder's own reading of a measured variant. */
function withObject(
  change: (object: ClusterObject) => ClusterObject,
  at = 'SO_BUKRS',
) {
  const rows = rowsOf(fixture('VARI_VA_RMVKON00_MBW_ABR.json'));
  const real = exportCluster.decodedCluster(rows);
  assert.ok(real.ok);
  return {
    rows,
    objects: {
      ...real.value,
      objects: real.value.objects.map((object) =>
        object.name === at ? change(object) : object,
      ),
    },
  };
}

/** The elements `read` refused, after checking the variant's other fifteen elements are read. */
function refusedOf(read: ReturnType<typeof variantValues>) {
  assert.ok(read.ok, JSON.stringify(read));
  assert.equal(read.value.values.length, 15);
  return read.value.refused;
}

/** A select-option's field at `index` (padding left out) changed by `change`. */
function withField(
  index: number,
  change: (
    field: ClusterObject['fields'][number],
  ) => ClusterObject['fields'][number],
) {
  return withObject((object) => {
    let seen = -1;
    const fields = object.fields.map((field) => {
      if (field.padding) return field;
      seen += 1;
      return seen === index ? change(field) : field;
    });
    return { ...object, fields, rows: [] };
  });
}

describe('variantValues refuses the shapes not measured, each element alone', () => {
  it('a deep table: element-kind-not-measured, the element named', (t) => {
    const { rows, objects } = withObject((object) => ({
      ...object,
      kind: 'deep-table',
    }));
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    const read = variantValues(rows);
    assert.deepEqual(refusedOf(read), [
      { element: 'SO_BUKRS', reason: 'element-kind-not-measured' },
    ]);
  });

  it('a table of three fields: select-option-layout-not-measured', (t) => {
    const { rows, objects } = withObject((object) => ({
      ...object,
      fields: object.fields.filter((field) => !field.padding).slice(0, 3),
      rows: [],
    }));
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    const read = variantValues(rows);
    assert.deepEqual(refusedOf(read), [
      { element: 'SO_BUKRS', reason: 'select-option-layout-not-measured' },
    ]);
  });

  it('a table whose low and high differ in type: select-option-layout-not-measured', (t) => {
    const { rows, objects } = withObject((object) => {
      const fields = [...object.fields];
      const last = fields.length - 1;
      const high = fields[last];
      assert.ok(high !== undefined);
      fields[last] = { ...high, type: 'N' };
      return { ...object, fields, rows: [] };
    });
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    const read = variantValues(rows);
    assert.deepEqual(refusedOf(read), [
      { element: 'SO_BUKRS', reason: 'select-option-layout-not-measured' },
    ]);
  });

  it('a single field of two values: field-rows-not-one', (t) => {
    const { rows, objects } = withObject(
      (object) => ({
        ...object,
        rows: [...object.rows, ...object.rows],
      }),
      'PA_XABR',
    );
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    const read = variantValues(rows);
    assert.deepEqual(refusedOf(read), [
      { element: 'PA_XABR', reason: 'field-rows-not-one' },
    ]);
  });

  it('a single field of two fields: element-kind-not-measured', (t) => {
    const { rows, objects } = withObject(
      (object) => ({
        ...object,
        fields: [...object.fields, ...object.fields],
      }),
      'PA_XABR',
    );
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    const read = variantValues(rows);
    assert.deepEqual(refusedOf(read), [
      { element: 'PA_XABR', reason: 'element-kind-not-measured' },
    ]);
  });

  it('a sign of another length: select-option-layout-not-measured', (t) => {
    const { rows, objects } = withField(0, (field) => ({
      ...field,
      length: 4,
    }));
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    assert.deepEqual(refusedOf(variantValues(rows)), [
      { element: 'SO_BUKRS', reason: 'select-option-layout-not-measured' },
    ]);
  });

  it('an option of another length: select-option-layout-not-measured', (t) => {
    const { rows, objects } = withField(1, (field) => ({
      ...field,
      length: 2,
    }));
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    assert.deepEqual(refusedOf(variantValues(rows)), [
      { element: 'SO_BUKRS', reason: 'select-option-layout-not-measured' },
    ]);
  });

  it('a sign of another type: select-option-layout-not-measured', (t) => {
    const { rows, objects } = withField(0, (field) => ({
      ...field,
      type: 'N',
    }));
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    assert.deepEqual(refusedOf(variantValues(rows)), [
      { element: 'SO_BUKRS', reason: 'select-option-layout-not-measured' },
    ]);
  });

  it('every reason of its own has words', () => {
    for (const reason of [
      'element-kind-not-measured',
      'select-option-layout-not-measured',
    ] as const) {
      assert.ok(VARIANT_VALUE_REFUSAL_WORDS[reason].length > 0);
    }
  });
});

describe('variantValues names the types read but not measured', () => {
  it('a parameter of type X is answered and named; the measured ones are not', (t) => {
    const { rows, objects } = withObject(
      (object) => ({
        ...object,
        fields: object.fields.map((field) =>
          field.padding ? field : { ...field, type: 'X', length: 1 },
        ),
        rows: object.rows.map(() => Buffer.from([0xab])),
      }),
      'PA_XABR',
    );
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    const read = variantValues(rows);
    assert.ok(read.ok, JSON.stringify(read));
    assert.deepEqual(read.value.unmeasured, [
      { element: 'PA_XABR', type: 'X' },
    ]);
    assert.deepEqual(
      read.value.values.find((value) => value.name === 'PA_XABR'),
      { kind: 'parameter', name: 'PA_XABR', value: 'AB' },
    );
    assert.equal(read.value.values.length, 16);
  });

  it("a select-option of type I is named by its low's type", (t) => {
    const { rows, objects } = withObject((object) => {
      let seen = -1;
      const fields = object.fields.map((field) => {
        if (field.padding) return field;
        seen += 1;
        return seen >= 2 ? { ...field, type: 'I' as const, length: 4 } : field;
      });
      return { ...object, fields, rows: [] };
    });
    t.mock.method(exportCluster, 'decodedCluster', () => ({
      ok: true,
      value: objects,
    }));
    const read = variantValues(rows);
    assert.ok(read.ok, JSON.stringify(read));
    assert.deepEqual(read.value.unmeasured, [
      { element: 'SO_BUKRS', type: 'I' },
    ]);
  });
});
