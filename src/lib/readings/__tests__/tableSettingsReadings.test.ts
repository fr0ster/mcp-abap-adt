import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  cloudTableSettings,
  readTableSettings,
  tableSettings,
} from '../results/tableSettings';
import { stepsOf } from './corpus';
import {
  assertContains,
  assertEqual,
  assertThrows,
} from './helpers/assertions';
import { each } from './helpers/eachTitle';

/**
 * The table settings reading over the recorded reads (adt-clients
 * `corpus/adt/answers/read-table-settings-*`, 2026-11-19): every setting the
 * write replaces, the translation's four attributes, the description and the
 * ETag — and a throw naming an element a read lacks.
 */
function recorded(caseName: string): IAdtWireResponse {
  const [only] = stepsOf(caseName);
  if (!only) throw new Error(`no recorded ${caseName}`);
  return only;
}

describe('tableSettings', () => {
  it('reads every setting of the on-premise read, its translation whole, and its ETag', () => {
    const answer = recorded('read-table-settings-s4-2025');
    assertEqual(tableSettings(answer), {
      name: 'SFLIGHT',
      description: 'Flight',
      version: 'active',
      etag: answer.headers?.etag,
      settings: {
        dataClassCategory: 'APPL1',
        sizeCategory: '0',
        buffering: { allowed: 'N', type: '', areaKeyFields: 0 },
        storageType: 'C',
        sharingType: '',
        loadUnit: '',
        translation: {
          value: '',
          isVisible: false,
          isEditable: false,
          granularity: '2',
        },
        loggingEnabled: false,
      },
    });
    assertContains(answer.headers?.etag, 'table.settings.v2+xml');
  });

  it("reads the cloud's isWritableByAMDP, and no ETag where the answer kept none", () => {
    const read = tableSettings(recorded('read-table-settings-abap-cloud'));
    assert.equal(read.settings.isWritableByAMDP, false);
    assertEqual(read.settings.translation, {
      value: '',
      isVisible: false,
      isEditable: false,
      granularity: '2',
    });
    assert.equal(read.etag, undefined);
  });

  each(it, [
    ['<ts:storageType>C</ts:storageType>', 'ts:storageType is missing'],
    [' ts:isVisible="false"', 'ts:translation/@isVisible is missing'],
    ['<ts:sharingType/>', 'ts:sharingType is missing'],
  ])('throws, naming it, when the read lacks %s', (part, named) => {
    const xml = String(recorded('read-table-settings-s4-2025').data);
    assertContains(xml, part);
    assertThrows(() => readTableSettings(xml.replace(part, '')), named);
  });

  // A count past Number.MAX_SAFE_INTEGER reads as another number, and a
  // write would send that one back: refused, as adt-clients 48.0.0's own
  // reading of the patch refused it (C7, 49.0.0: the strategy is the read).
  each(it, ['9'.repeat(400), '9007199254740993'])(
    'refuses an area-key count that is no safe integer (%#)',
    (digits) => {
      const xml = String(recorded('read-table-settings-s4-2025').data);
      const part = '<ts:areaKeyFields>0</ts:areaKeyFields>';
      assertContains(xml, part);
      assertThrows(
        () =>
          readTableSettings(
            xml.replace(part, `<ts:areaKeyFields>${digits}</ts:areaKeyFields>`),
          ),
        'not a count',
      );
    },
  );

  it('refuses a document that is not ts:tableSettings', () => {
    assertThrows(
      () => readTableSettings('<other/>'),
      'no ts:tableSettings document',
    );
  });

  it('decodes character references and entities, and keeps spaces, in attributes and text', () => {
    const xml = String(recorded('read-table-settings-s4-2025').data)
      .replace(
        'adtcore:description="Flight"',
        'adtcore:description=" Caf&#xE9; &amp; &#233;t&#xe9; "',
      )
      .replace('ts:value=""', 'ts:value="  a &lt;b&gt; "')
      .replace(
        '<ts:loadUnit/>',
        '<ts:loadUnit> Caf&#xE9; &amp; x </ts:loadUnit>',
      );
    const read = readTableSettings(xml);
    assert.equal(read.description, ' Caf\u00e9 & \u00e9t\u00e9 ');
    assert.equal(read.settings.translation.value, '  a <b> ');
    assert.equal(read.settings.loadUnit, ' Caf\u00e9 & x ');
  });
});

describe('the ETag header', () => {
  each(it, ['etag', 'ETag', 'Etag'])(
    'is read whatever its case (%s)',
    (key) => {
      const answer = recorded('read-table-settings-s4-2025');
      assert.equal(
        tableSettings({ ...answer, headers: { [key]: '"E-1"' } }).etag,
        '"E-1"',
      );
    },
  );
});

describe('cloudTableSettings', () => {
  it('reads the cloud flag as a boolean', () => {
    const read = cloudTableSettings(recorded('read-table-settings-abap-cloud'));
    const flag: boolean = read.settings.isWritableByAMDP;
    assert.equal(flag, false);
  });

  it('throws for a cloud read without ts:isWritableByAMDP, naming it', () => {
    const answer = recorded('read-table-settings-abap-cloud');
    const without = {
      ...answer,
      data: String(answer.data).replace(
        '<ts:isWritableByAMDP>false</ts:isWritableByAMDP>',
        '',
      ),
    };
    assertThrows(
      () => cloudTableSettings(without),
      'ts:isWritableByAMDP is missing',
    );
  });
});
