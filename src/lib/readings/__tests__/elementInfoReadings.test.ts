import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  readServiceDefinitionElementInfo,
  readStructureElementInfo,
  serviceDefinitionElementInfo,
  structureElementInfo,
} from '../results/elementInfo';
import { answerFor } from './corpus';
import { assertEqual, objectContaining } from './helpers/assertions';

/**
 * The element-info readings, against answers recorded on premise and on ABAP
 * cloud (2026-11-05). `read-elementinfo-structure`,
 * `read-elementinfo-structure-named-include`, `read-elementinfo-srvd` and the
 * two unknown-name answers came byte for byte the same from both systems.
 */
describe('structureElementInfo', () => {
  it('reads the structure, its components in order and its package', () => {
    const info = structureElementInfo(answerFor('read-elementinfo-structure'));
    assert.equal(info.name, '/dmo/s_booking_supplement_key');
    assert.equal(info.type, 'TABL/DS');
    assert.equal(
      info.uri,
      '/sap/bc/adt/ddic/structures/%2fdmo%2fs_booking_supplement_key',
    );
    assert.equal(info.description, 'Key structure of Booking Supplements');
    assertEqual(
      info.components.map((c) => c.name),
      [
        '.include',
        '.include',
        'travel_id',
        'booking_id',
        'booking_supplement_id',
      ],
    );
    assertEqual(info.package, {
      name: '/DMO/FLIGHT_LEGACY',
      uri: '/sap/bc/adt/packages/%2fdmo%2fflight_legacy',
    });
  });

  it('reads each include: the structure it names, its URI, where it sits', () => {
    const info = structureElementInfo(answerFor('read-elementinfo-structure'));
    assertEqual(info.includes, [
      objectContaining({
        name: '.include',
        type: 'TABL/DS',
        includeName: '/dmo/s_booking_key',
        uri: '/sap/bc/adt/ddic/structures/%2fdmo%2fs_booking_key/source/main',
        partOfInclude: undefined,
        includeLevel: undefined,
      }),
      objectContaining({
        name: '.include',
        includeName: '/dmo/s_travel_key',
        uri: '/sap/bc/adt/ddic/structures/%2fdmo%2fs_travel_key/source/main',
        partOfInclude: '/dmo/s_booking_key',
        includeLevel: 1,
      }),
    ]);
  });

  it('reads each field: its type facts and the include it is part of', () => {
    const info = structureElementInfo(answerFor('read-elementinfo-structure'));
    const travel = info.components.find((c) => c.name === 'travel_id');
    assertEqual(
      travel,
      objectContaining({
        unknownType: 'TABL/DTF',
        uri: undefined,
        includeName: undefined,
        dataElement: '/dmo/travel_id',
        dataType: 'numc',
        length: 8,
        decimals: undefined,
        isKey: false,
        partOfInclude: '/dmo/s_travel_key',
        includeLevel: 2,
      }),
    );
    assert.equal(travel?.properties.ddicLength, '000008');
    const own = info.components.find((c) => c.name === 'booking_supplement_id');
    assert.equal(own?.partOfInclude, undefined);
    assert.equal(own?.includeLevel, undefined);
  });

  it('reads a named include as an .include: its group name is not stated', () => {
    const info = structureElementInfo(
      answerFor('read-elementinfo-structure-named-include'),
    );
    assertEqual(
      info.includes.map((c) => [c.name, c.includeName]),
      [
        ['.include', '/dmo/s_travel_key'],
        ['.include', '/dmo/s_travel_intx'],
      ],
    );
  });

  it('reads an append (extend type) as an .append naming the append', () => {
    const info = structureElementInfo(
      answerFor('read-elementinfo-structure-append'),
    );
    assertEqual(info.includes, [
      objectContaining({
        name: '.append',
        includeName: '/dmo/zz_s_ext_agency_slogan',
        uri: '/sap/bc/adt/ddic/structures/%2fdmo%2fzz_s_ext_agency_slogan/source/main',
      }),
    ]);
    const dummy = info.components.find((c) => c.name === 'dummy_field');
    assert.equal(dummy?.dataElement, undefined);
    assert.equal(dummy?.dataType, 'char');
    const slogan = info.components.find((c) => c.name === '/dmo/zzsloganzag');
    assert.equal(slogan?.partOfInclude, '/dmo/zz_s_ext_agency_slogan');
    assert.equal(slogan?.includeLevel, 1);
  });

  it('reads the answer to an unknown name as naming nothing', () => {
    const info = structureElementInfo(
      answerFor('read-elementinfo-structure-unknown'),
    );
    assert.equal(info.name, undefined);
    assert.equal(info.type, undefined);
    assertEqual(info.components, []);
    assertEqual(info.includes, []);
    assert.equal(info.package, undefined);
  });

  it('reads an empty document as naming nothing', () => {
    assert.equal(readStructureElementInfo('').name, undefined);
    assertEqual(readStructureElementInfo('').components, []);
  });
});

describe('serviceDefinitionElementInfo', () => {
  it('reads the definition, its exposed entities and the extension link', () => {
    const info = serviceDefinitionElementInfo(
      answerFor('read-elementinfo-srvd'),
    );
    assert.equal(info.name, '/DMO/UI_AGENCY');
    assert.equal(info.type, 'SRVD/SRV');
    assert.equal(info.uri, '/sap/bc/adt/ddic/srvd/sources/%2fdmo%2fui_agency');
    assert.equal(info.description, 'Agency');
    assertEqual(info.entities, [
      {
        unknownType: 'DDLS/STOB',
        name: '/DMO/C_AgencyTP',
        uri: '/sap/bc/adt/ddic/ddl/sources/%2fdmo%2fc_agencytp',
        alias: 'Agency',
        description: 'Agency',
      },
      {
        unknownType: 'DDLS/STOB',
        name: '/DMO/ZZ_C_Agency_ReviewTP',
        uri: '/sap/bc/adt/ddic/ddl/sources/%2fdmo%2fzz_c_agency_reviewtp',
        alias: '/DMO/ZZ_Review',
        description: 'Agency Review',
      },
    ]);
    assertEqual(info.links, [
      {
        rel: 'http://www.sap.com/adt/relations/ddic/srvd/extention',
        href: '/sap/bc/adt/ddic/srvd/sources/%2fdmo%2fzz_x_review_ui_agency',
        title: '/DMO/ZZ_X_REVIEW_UI_AGENCY',
      },
    ]);
    assertEqual(info.package, {
      name: '/DMO/FLIGHT_REUSE_AGENCY',
      uri: '/sap/bc/adt/packages/%2fdmo%2fflight_reuse_agency',
    });
  });

  it('reads an expose without `as` as an entity with no alias', () => {
    const info = serviceDefinitionElementInfo(
      answerFor('read-elementinfo-srvd-no-alias'),
    );
    assertEqual(info.entities, [
      objectContaining({ name: '/DMO/R_AgencyTP', alias: undefined }),
    ]);
    assertEqual(info.links, []);
  });

  it('reads the answer to an unknown name as naming nothing', () => {
    const info = serviceDefinitionElementInfo(
      answerFor('read-elementinfo-srvd-unknown'),
    );
    assert.equal(info.name, undefined);
    assert.equal(info.uri, '/sap/bc/adt/ddic/srvd/sources/zzz_no_such_srvd_x');
    assertEqual(info.entities, []);
    assert.equal(info.package, undefined);
  });

  it('reads an empty document as naming nothing', () => {
    assert.equal(readServiceDefinitionElementInfo('').name, undefined);
    assertEqual(readServiceDefinitionElementInfo('').entities, []);
  });
});
