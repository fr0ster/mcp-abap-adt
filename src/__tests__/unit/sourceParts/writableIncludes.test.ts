/**
 * `writableIncludeOf` (spec §3) and the partial update's refusal words (§6).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { refusalFields, UPDATE_WORDS } from '../../../lib/sourceParts/answers';
import { LEGACY_SOURCE_PARTS_WORDS } from '../../../lib/sourceParts/legacy';
import type { SourceObject } from '../../../lib/sourceParts/types';
import { writableIncludeOf } from '../../../lib/sourceParts/writableIncludes';

const CLASS: SourceObject = { type: 'CLAS/OC', name: 'ZCL_A' };
const GROUP: SourceObject = { type: 'FUGR/F', name: 'ZG' };
const FM: SourceObject = { type: 'FUGR/FF', name: 'Z_FM', group: 'ZG' };

describe('writableIncludeOf', () => {
  const accepted: [string, SourceObject, string, string, object][] = [
    [
      'class main',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_a/source/main',
      'class_main',
      { kind: 'class', name: 'ZCL_A' },
    ],
    [
      'class implementations',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_a/includes/implementations',
      'class_implementations',
      { kind: 'class', name: 'ZCL_A' },
    ],
    [
      'class definitions',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_a/includes/definitions',
      'class_definitions',
      { kind: 'class', name: 'ZCL_A' },
    ],
    [
      'class macros',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_a/includes/macros',
      'class_macros',
      { kind: 'class', name: 'ZCL_A' },
    ],
    [
      'class testclasses',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_a/includes/testclasses',
      'class_testclasses',
      { kind: 'class', name: 'ZCL_A' },
    ],
    [
      'interface',
      { type: 'INTF/OI', name: 'ZIF_A' },
      '/sap/bc/adt/oo/interfaces/zif_a/source/main',
      'interface',
      { kind: 'interface', name: 'ZIF_A' },
    ],
    [
      'program',
      { type: 'PROG/P', name: 'ZP' },
      '/sap/bc/adt/programs/programs/zp/source/main',
      'program',
      { kind: 'program', name: 'ZP' },
    ],
    [
      'include of a PROG/P',
      { type: 'PROG/P', name: 'ZP' },
      '/sap/bc/adt/programs/includes/zp_top/source/main',
      'program_include',
      { kind: 'include', name: 'zp_top' },
    ],
    [
      'include as PROG/I',
      { type: 'PROG/I', name: 'ZP_TOP' },
      '/sap/bc/adt/programs/includes/zp_top/source/main',
      'program_include',
      { kind: 'include', name: 'ZP_TOP' },
    ],
    [
      'function include',
      GROUP,
      '/sap/bc/adt/functions/groups/zg/includes/lzgtop/source/main',
      'function_include',
      { kind: 'function_include', name: 'lzgtop', group: 'ZG' },
    ],
    [
      'function module of FUGR/F',
      GROUP,
      '/sap/bc/adt/functions/groups/zg/fmodules/z_fm/source/main',
      'function_module',
      { kind: 'function_module', name: 'z_fm', group: 'ZG' },
    ],
    [
      'function module of FUGR/FF',
      FM,
      '/sap/bc/adt/functions/groups/zg/fmodules/z_fm/source/main',
      'function_module',
      { kind: 'function_module', name: 'Z_FM', group: 'ZG' },
    ],
  ];
  for (const [label, object, link, row, lockTarget] of accepted) {
    it(`accepts ${label}`, () => {
      assert.deepEqual(writableIncludeOf(object, link), {
        row,
        include: link,
        lockTarget,
      });
    });
  }

  it('compares names case-insensitively', () => {
    const link = '/sap/bc/adt/oo/classes/zcl_a/source/main';
    assert.equal(
      (
        writableIncludeOf({ type: 'CLAS/OC', name: 'zCl_A' }, link) as {
          row: string;
        }
      ).row,
      'class_main',
    );
    assert.equal(
      (writableIncludeOf(CLASS, link.toUpperCase()) as { row: string }).row,
      'class_main',
    );
  });

  it('a namespaced class is linked with %2f', () => {
    const answer = writableIncludeOf(
      { type: 'CLAS/OC', name: '/NS/CL_A' },
      '/sap/bc/adt/oo/classes/%2fns%2fcl_a/source/main',
    );
    assert.equal((answer as { row: string }).row, 'class_main');
  });

  const notMember: [string, SourceObject, string][] = [
    ['another class', CLASS, '/sap/bc/adt/oo/classes/zcl_b/source/main'],
    [
      'another class include',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_b/includes/macros',
    ],
    [
      'an interface link for a class',
      CLASS,
      '/sap/bc/adt/oo/interfaces/zcl_a/source/main',
    ],
    [
      'an unknown class include',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_a/includes/other',
    ],
    ['a garbage link', CLASS, 'garbage'],
    ['an empty link', CLASS, ''],
    [
      'a suffix after main',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_a/source/main/x',
    ],
    [
      'a program include with an empty name',
      { type: 'PROG/P', name: 'ZP' },
      '/sap/bc/adt/programs/includes//source/main',
    ],
    [
      'another include for PROG/I',
      { type: 'PROG/I', name: 'ZP_TOP' },
      '/sap/bc/adt/programs/includes/zother/source/main',
    ],
    [
      'a function include of another group',
      GROUP,
      '/sap/bc/adt/functions/groups/zh/includes/lzgtop/source/main',
    ],
    [
      'a function include for a module object',
      FM,
      '/sap/bc/adt/functions/groups/zg/includes/lzgtop/source/main',
    ],
    [
      'another module of the group for a module object',
      FM,
      '/sap/bc/adt/functions/groups/zg/fmodules/z_other/source/main',
    ],
    [
      'a module of another group',
      GROUP,
      '/sap/bc/adt/functions/groups/zh/fmodules/z_fm/source/main',
    ],
    [
      'the group main for a module object',
      FM,
      '/sap/bc/adt/functions/groups/zg/source/main',
    ],
  ];
  for (const [label, object, link] of notMember) {
    it(`refuses ${label}: include_not_member`, () => {
      assert.deepEqual(writableIncludeOf(object, link), {
        code: 'include_not_member',
        include: link,
      });
    });
  }

  it("the group's source/main is not_writable", () => {
    const link = '/sap/bc/adt/functions/groups/ZG/source/main';
    assert.deepEqual(writableIncludeOf(GROUP, link), {
      code: 'not_writable',
      include: link,
    });
  });
});

describe('the partial update words', () => {
  it('a refusal without words gets its fixed words and fields', () => {
    const fields = refusalFields({
      code: 'source_changed',
      version: 'active',
      source_hash: 'h',
    });
    assert.equal(fields.code, 'source_changed');
    assert.equal(fields.version, 'active');
    assert.equal(fields.source_hash, 'h');
    assert.equal(typeof fields.message, 'string');
    assert.equal('etag' in fields, false);
    assert.match(
      String(refusalFields({ code: 'inactive_version' }).message),
      /version "inactive"/,
    );
  });
  it('every new code has non-empty words', () => {
    for (const [code, words] of Object.entries(UPDATE_WORDS)) {
      assert.ok(words.length > 0, code);
    }
  });
  it("PROG/I locks the object's own name", () => {
    const r = writableIncludeOf(
      { type: 'PROG/I', name: 'ZP_TOP' },
      '/sap/bc/adt/programs/includes/ZP_Top/source/main',
    );
    assert.deepEqual((r as { lockTarget: object }).lockTarget, {
      kind: 'include',
      name: 'ZP_TOP',
    });
  });
  it('the legacy words name the partial update', () => {
    assert.match(LEGACY_SOURCE_PARTS_WORDS, /partial update/);
  });
});
