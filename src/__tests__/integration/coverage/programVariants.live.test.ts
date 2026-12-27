/**
 * `GetProgramVariant`, live, on premise, read only: each committed `VARI`
 * fixture (`tests/fixtures/clusters`) names a variant — parameters of type
 * C, D, T, N and P, select-options empty, of one range and of a BT range —
 * and holds the values `RS_VARIANT_CONTENTS_RFC` gave for it (`VALUTABL`,
 * `MOVE_OR_WRITE` `M`, on premise, 2026-12-24). The tool reads the variant
 * by program and name from `VARID` and `VARI`, decodes it here; its values
 * must be those, element for element. The version-05 variant, which the RFC
 * itself cannot import, is named unread with its reason.
 *
 * Compact `HandlerRead` reads the same variant as `PROGRAM_VARIANT` through
 * the same handler.
 *
 * On premise only: the SQL read of these tables is served there; on ABAP
 * Cloud the ledger names the reason.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';
import { liveCall, liveSuite } from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

interface VariantFixture {
  readonly report: string;
  readonly variant: string;
  readonly expected: readonly Readonly<Record<string, string>>[];
  /** Cells the fixture holds scrubbed: the system's value is compared by its length, then stands as the fixture's. */
  readonly scrubbed?:
    | readonly {
        readonly SELNAME: string;
        readonly field: 'LOW' | 'HIGH';
        readonly value: string;
      }[]
    | undefined;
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

/** One answered value as the RFC's VALUTABL lists it: a parameter one P row, a select-option one S row per range, an empty one a row of blanks. */
function asValutab(value: unknown): Readonly<Record<string, unknown>>[] {
  const name = member(value, 'name');
  if (member(value, 'kind') === 'parameter') {
    return [
      {
        SELNAME: name,
        KIND: 'P',
        SIGN: '',
        OPTION: '',
        LOW: member(value, 'value'),
        HIGH: '',
      },
    ];
  }
  const ranges = member(value, 'ranges');
  assert.ok(Array.isArray(ranges));
  if (ranges.length === 0) {
    return [
      { SELNAME: name, KIND: 'S', SIGN: '', OPTION: '', LOW: '', HIGH: '' },
    ];
  }
  return ranges.map((range) => ({
    SELNAME: name,
    KIND: 'S',
    SIGN: member(range, 'sign'),
    OPTION: member(range, 'option'),
    LOW: member(range, 'low'),
    HIGH: member(range, 'high'),
  }));
}

/** The answer read for `name` holds its one variant, its values as the RFC gave them. */
function readsAsRfc(name: string, raw: Parameters<typeof succeeded>[1]) {
  const f = fixture(name);
  const answer = succeeded(`GetProgramVariant ${name}`, raw);
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'unread'), undefined, answer.text.slice(0, 500));
  assert.equal(member(payload, 'failed'), undefined, answer.text.slice(0, 500));
  const variants = member(payload, 'variants');
  assert.ok(Array.isArray(variants), answer.text.slice(0, 500));
  // The fixtures were recorded on the on-premise system the suite runs on:
  // a variant not returned is a selection that went wrong, never skipped.
  assert.equal(variants.length, 1, answer.text.slice(0, 500));
  const [variant] = variants;
  assert.equal(member(variant, 'variant'), f.variant);
  const values = member(variant, 'values');
  assert.ok(Array.isArray(values));
  const read = values.flatMap(asValutab).map((row) => {
    const cell = f.scrubbed?.find((each) => each.SELNAME === row.SELNAME);
    if (cell === undefined) return row;
    const stored = row[cell.field];
    assert.equal(typeof stored, 'string');
    assert.equal(String(stored).length, cell.value.length, cell.SELNAME);
    return { ...row, [cell.field]: cell.value };
  });
  assert.deepEqual(read, f.expected);
  return variant;
}

liveSuite(['onprem'], 'program variants read from their tables', () => {
  it('a variant of 46 elements, a BT range and a packed parameter, is read as the RFC gave it', async () => {
    const raw = await liveCall('GetProgramVariant', {
      program: 'RFKQSF10',
      variant: '1',
    });
    readsAsRfc('VARI_VA_RFKQSF10_1.json', raw);
  });

  it('a variant of 16 elements is read as the RFC gave it', async () => {
    const raw = await liveCall('GetProgramVariant', {
      program: 'RMVKON00',
      variant: 'MBW_ABR',
    });
    readsAsRfc('VARI_VA_RMVKON00_MBW_ABR.json', raw);
  });

  it("a function group's variant of 75 elements, dates and times, is read as the RFC gave it", async () => {
    const raw = await liveCall('GetProgramVariant', {
      program: '/SCWM/SAPLUI_DLV_PRD',
      variant: '24111804453270',
    });
    readsAsRfc('VARI_VA_SCWM_SAPLUI_DLV_PRD_24111804453270.json', raw);
  });

  it('compact HandlerRead PROGRAM_VARIANT reads the variant as the RFC gave it, with its text', async () => {
    const raw = await liveCall('HandlerRead', {
      part: 'source',
      object_type: 'PROGRAM_VARIANT',
      parent_name: 'RMVKON00',
      object_name: 'MBW_ABR',
      variant_language: 'E',
    });
    const variant = readsAsRfc('VARI_VA_RMVKON00_MBW_ABR.json', raw);
    // VARIT holds "Test" for it in E (read on premise, 2026-12-24).
    assert.equal(member(variant, 'text'), 'Test');
  });

  it('a version-05 variant is named unread, version-not-measured', async () => {
    const raw = await liveCall('GetProgramVariant', {
      program: 'RFTBDF07',
      variant: 'SAP_ALL',
    });
    const answer = succeeded('GetProgramVariant RFTBDF07', raw);
    const payload = payloadOf(answer);
    const unread = member(payload, 'unread');
    assert.ok(Array.isArray(unread), answer.text.slice(0, 500));
    assert.equal(unread.length, 1);
    assert.equal(member(unread[0], 'variant'), 'SAP_ALL');
    assert.equal(member(unread[0], 'reason'), 'version-not-measured');
    assert.deepEqual(member(payload, 'variants'), []);
  });

  it('values false answers the header alone', async () => {
    const raw = await liveCall('GetProgramVariant', {
      program: 'RMVKON00',
      variant: 'MBW_ABR',
      values: false,
    });
    const answer = succeeded('GetProgramVariant headers', raw);
    const variants = member(payloadOf(answer), 'variants');
    assert.ok(Array.isArray(variants), answer.text.slice(0, 500));
    assert.equal(variants.length, 1);
    assert.equal(member(variants[0], 'values'), undefined);
  });
});
