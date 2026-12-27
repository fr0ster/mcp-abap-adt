/**
 * `eligible(tool, args, connection, 'compact')`: what `tools/batch-handlers.json` admits
 * into a communication batch — a tool must be listed, an entry's `when` must
 * hold for the arguments, and its `connection` (when it names one) must be
 * the call's. Arguments are compared as the handlers read them: upper-cased,
 * an absent `part` of `HandlerGet` read as `source`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import {
  COMPACT_ACTIVATE,
  PROJECTION_VARIANTS,
  VERSION_LIST_KINDS,
  VERSIONED_KINDS,
} from '../../../lib/adtProjections';
import {
  absentReadsAs,
  admits,
  type BatchEntry,
  batchEntryOf,
  eligible,
  whenHolds,
} from '../../../lib/batch/eligibility';
import type { ToolArgs } from '../../../lib/handlers/interfaces';

const LOCK = 'LOCK_HANDLE_PLACEHOLDER';

describe('eligible', () => {
  it('a listed tool with no when is eligible', () => {
    assert.deepStrictEqual(
      eligible('HandlerProfileList', {}, 'rfc', 'compact'),
      {
        ok: true,
      },
    );
  });

  it("a full-set tool is not listed: batch mode is the compact sets'", () => {
    for (const tool of [
      'SearchObject',
      'GetClass',
      'ActivateClass',
      'RuntimeRunClass',
      'CreateFunctionGroup',
      'CreatePackage',
      'RuntimeListFeeds',
      'GetWhereUsed',
      'GetObjectVersions',
      'GetFunctionModule',
    ]) {
      assert.deepStrictEqual(
        { tool, eligible: eligible(tool, {}, 'http', 'compact') },
        {
          tool,
          eligible: { ok: false, reason: 'not-listed' },
        },
      );
    }
  });

  it('HandlerGet TRANSPORT is admitted with part metadata as without part: the same one request', () => {
    const args = { object_type: 'TRANSPORT', transport_number: 'ZZZK900001' };
    for (const asked of [args, { ...args, part: 'metadata' }]) {
      assert.deepStrictEqual(eligible('HandlerGet', asked, 'http', 'compact'), {
        ok: true,
      });
    }
  });

  it("HandlerWrite's update needs lock_handle; every type then sends its one write", () => {
    const write = { object_name: 'CLAS_A', source_code: 'x' };
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        { action: 'update', object_type: 'CLASS', ...write, lock_handle: LOCK },
        'http',
        'compact',
      ),
      { ok: true },
    );
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        { action: 'update', object_type: 'CLASS', ...write },
        'http',
        'compact',
      ),
      { ok: false, reason: 'arguments' },
    );
    // The metadata document is written as given: one PUT, no read first.
    for (const object_type of ['DOMAIN', 'DATA_ELEMENT', 'FUNCTION_GROUP']) {
      for (const connection of ['http', 'rfc'] as const) {
        assert.deepStrictEqual(
          eligible(
            'HandlerWrite',
            {
              action: 'update',
              object_type,
              object_name: 'OBJ_A',
              source_code: '<doc/>',
              lock_handle: LOCK,
            },
            connection,
            'compact',
          ),
          { ok: true },
        );
      }
    }
    // A package's lock over RFC is held in an ABAP session of its own.
    const pkg = {
      action: 'update',
      object_type: 'PACKAGE',
      object_name: 'PKG_A',
      source_code: '<doc/>',
      lock_handle: LOCK,
    };
    assert.deepStrictEqual(eligible('HandlerWrite', pkg, 'http', 'compact'), {
      ok: true,
    });
    assert.deepStrictEqual(eligible('HandlerWrite', pkg, 'rfc', 'compact'), {
      ok: false,
      reason: 'connection',
    });
    // Presence, as the rule reads it (`!== undefined`), not truthiness.
    const present = [{ argument: 'lock_handle', present: true }];
    for (const lock_handle of ['', 0, false]) {
      assert.equal(whenHolds('HandlerWrite', present, { lock_handle }), true);
    }
    assert.equal(whenHolds('HandlerWrite', present, {}), false);
  });

  it("HandlerWrite's create is eligible per type, with no flag", () => {
    const domain = {
      action: 'create',
      object_type: 'DOMAIN',
      object_name: 'DOM_A',
    };
    assert.deepStrictEqual(
      eligible('HandlerWrite', domain, 'http', 'compact'),
      {
        ok: true,
      },
    );
    assert.deepStrictEqual(eligible('HandlerWrite', domain, 'rfc', 'compact'), {
      ok: true,
    });
    // A type whose create is a chain is refused by the tool and not listed.
    for (const object_type of ['CDS_UNIT_TEST']) {
      assert.deepStrictEqual(
        eligible(
          'HandlerWrite',
          { action: 'create', object_type },
          'http',
          'compact',
        ),
        {
          ok: false,
          reason: 'arguments',
        },
      );
    }
    // A request is HandlerTransport's, not a type created here.
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        { action: 'create', object_type: 'TRANSPORT' },
        'http',
        'compact',
      ),
      { ok: false, reason: 'arguments' },
    );
    // A package over RFC is created in an ABAP session of its own.
    const pkg = { action: 'create', object_type: 'PACKAGE', object_name: 'P' };
    assert.deepStrictEqual(eligible('HandlerWrite', pkg, 'http', 'compact'), {
      ok: true,
    });
    assert.deepStrictEqual(eligible('HandlerWrite', pkg, 'rfc', 'compact'), {
      ok: false,
      reason: 'connection',
    });
  });

  it('HandlerGet part contents is not eligible, UNIT_TEST/CDS_UNIT_TEST with run_id are; absent part reads as source, a package part as metadata', () => {
    const cls = { object_type: 'CLASS', class_name: 'CLAS_A' };
    assert.deepStrictEqual(eligible('HandlerGet', cls, 'http', 'compact'), {
      ok: true,
    });
    assert.deepStrictEqual(
      eligible('HandlerGet', { ...cls, part: 'source' }, 'http', 'compact'),
      {
        ok: true,
      },
    );
    const pkg = { object_type: 'PACKAGE', package_name: 'PKG_A' };
    assert.deepStrictEqual(
      eligible('HandlerGet', { ...pkg, part: 'metadata' }, 'http', 'compact'),
      { ok: true },
    );
    // A package has no source: part source is refused and sends nothing, so
    // nothing admits it; an absent part reads its metadata, one request.
    assert.deepStrictEqual(
      eligible('HandlerGet', { ...pkg, part: 'source' }, 'http', 'compact'),
      { ok: false, reason: 'arguments' },
    );
    assert.deepStrictEqual(eligible('HandlerGet', pkg, 'http', 'compact'), {
      ok: true,
    });
    assert.deepStrictEqual(
      eligible('HandlerGet', { ...pkg, part: 'contents' }, 'http', 'compact'),
      { ok: false, reason: 'arguments' },
    );
    // A unit-test run's result: one request, with its run_id.
    for (const object_type of ['UNIT_TEST', 'CDS_UNIT_TEST']) {
      assert.deepStrictEqual(
        eligible(
          'HandlerGet',
          { object_type, run_id: 'RUN_A' },
          'http',
          'compact',
        ),
        { ok: true },
      );
      assert.deepStrictEqual(
        eligible('HandlerGet', { object_type }, 'http', 'compact'),
        {
          ok: false,
          reason: 'arguments',
        },
      );
      assert.deepStrictEqual(
        eligible(
          'HandlerGet',
          { object_type, part: 'metadata', run_id: 'RUN_A' },
          'http',
          'compact',
        ),
        { ok: false, reason: 'arguments' },
      );
    }
    for (const tool of ['HandlerUnitTestResult', 'HandlerCdsUnitTestResult']) {
      assert.deepStrictEqual(
        eligible(tool, { run_id: 'RUN_A' }, 'http', 'compact'),
        {
          ok: true,
        },
      );
      assert.deepStrictEqual(eligible(tool, {}, 'http', 'compact'), {
        ok: false,
        reason: 'arguments',
      });
    }
    // Each part one request, a function module's at the group given: eligible.
    for (const part of ['source', 'metadata']) {
      assert.deepStrictEqual(
        eligible(
          'HandlerGet',
          { object_type: 'CLASS', part, class_name: 'CLAS_A' },
          'http',
          'compact',
        ),
        { ok: true },
      );
    }
    // A function module's source is read after its metadata names the group
    // given (#2): two requests, the second after the first answer. Its
    // metadata is the one request, checked locally.
    const module = (part: string) =>
      eligible(
        'HandlerGet',
        {
          object_type: 'FUNCTION_MODULE',
          part,
          function_module_name: 'FM_A',
          function_group_name: 'FUGR_A',
        },
        'http',
        'compact',
      );
    assert.deepStrictEqual(
      [module('source'), module('metadata')],
      [{ ok: false, reason: 'arguments' }, { ok: true }],
    );
    // Its group given in any of the ways the tool takes; without one a
    // repository search is answered first, so nothing of it is recorded.
    for (const part of ['metadata', 'draft']) {
      for (const [names, admitted] of [
        [{ function_module_name: 'FUGR_A|FM_A' }, true],
        [{ object_name: 'FUGR_A|FM_A' }, true],
        [{ object_name: 'FM_A', function_group_name: 'FUGR_A' }, true],
        [{ function_module_name: 'FM_A' }, false],
        [{ object_name: 'FM_A' }, false],
        [{ object_name: 'FM_A', function_group_name: ' ' }, false],
      ] as const) {
        assert.equal(
          eligible(
            'HandlerGet',
            { object_type: 'function_module', part, ...names },
            'http',
            'compact',
          ).ok,
          admitted,
          `${part} ${JSON.stringify(names)}`,
        );
      }
    }
    // A package node is one request too: its blank body is answered as it is.
    assert.deepStrictEqual(
      eligible(
        'HandlerGet',
        { part: 'node_structure', object_adt_type: 'devc/k', object_name: 'P' },
        'http',
        'compact',
      ),
      { ok: true },
    );
    assert.deepStrictEqual(
      eligible(
        'HandlerGet',
        {
          part: 'node_structure',
          object_adt_type: 'CLAS/OC',
          object_name: 'C',
        },
        'http',
        'compact',
      ),
      { ok: true },
    );
  });

  it("HandlerWrite's lock of a PACKAGE over rfc is not eligible", () => {
    const pkg = {
      action: 'lock',
      object_type: 'PACKAGE',
      object_name: 'PKG_A',
      super_package: 'PKG_SUPER',
    };
    assert.deepStrictEqual(eligible('HandlerWrite', pkg, 'http', 'compact'), {
      ok: true,
    });
    assert.deepStrictEqual(eligible('HandlerWrite', pkg, 'rfc', 'compact'), {
      ok: false,
      reason: 'connection',
    });
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        {
          action: 'unlock',
          object_type: 'PACKAGE',
          object_name: 'PKG_A',
          lock_handle: LOCK,
        },
        'rfc',
        'compact',
      ),
      { ok: false, reason: 'connection' },
    );
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        { action: 'lock', object_type: 'CLASS', object_name: 'CLAS_A' },
        'rfc',
        'compact',
      ),
      { ok: true },
    );
  });

  it("object_type 'domain' and 'DOMAIN' read the same", () => {
    for (const object_type of ['domain', 'DOMAIN', 'Domain']) {
      assert.deepStrictEqual(
        eligible(
          'HandlerWrite',
          { action: 'lock', object_type, object_name: 'DOM_A' },
          'http',
          'compact',
        ),
        { ok: true },
      );
      assert.deepStrictEqual(
        eligible(
          'HandlerWrite',
          {
            action: 'update',
            object_type,
            source_code: '<doc/>',
            lock_handle: LOCK,
          },
          'http',
          'compact',
        ),
        { ok: true },
      );
    }
    for (const object_type of ['unit_test', 'UNIT_TEST']) {
      assert.deepStrictEqual(
        eligible(
          'HandlerGet',
          { object_type, run_id: 'RUN_A' },
          'http',
          'compact',
        ),
        { ok: true },
      );
    }
  });

  it("the transport creates are not listed: each types its task from the create's answer", () => {
    for (const tool of ['CreateTransport', 'CreateTransportTask']) {
      assert.deepStrictEqual(
        { tool, eligible: eligible(tool, {}, 'http', 'compact') },
        {
          tool,
          eligible: { ok: false, reason: 'not-listed' },
        },
      );
    }
  });

  it('HandlerTransport is eligible by its action: the one-request writes, never a create', () => {
    const of = (action: string) =>
      eligible('HandlerTransport', { action }, 'http', 'compact');
    for (const action of ['create_request', 'create_task']) {
      assert.deepStrictEqual(of(action), { ok: false, reason: 'arguments' });
    }
    for (const action of [
      'add_object',
      'remove_object',
      'move_objects',
      'sort_and_compress',
    ]) {
      assert.deepStrictEqual(of(action), { ok: true });
    }
  });

  it('an unlisted tool is not eligible', () => {
    for (const tool of ['SearchSource', 'RunATC', 'DebugStep', 'Nope']) {
      assert.deepStrictEqual(eligible(tool, {}, 'http', 'compact'), {
        ok: false,
        reason: 'not-listed',
      });
    }
  });

  /**
   * Every member HandlerActivate activates (`COMPACT_ACTIVATE`, each
   * variant) sends one request: its type's own activation, or one activation
   * run — a function module's under its group, named GROUP|MODULE. Each is
   * listed, so a member the activate routes gain cannot be left out.
   */
  it('every member HandlerActivate activates is eligible but a function module, on each variant', () => {
    for (const variant of PROJECTION_VARIANTS) {
      for (const member of COMPACT_ACTIVATE[variant]) {
        const object_name = member === 'FUNCTION_MODULE' ? 'G|M' : 'O';
        // A function module's group is checked before the run (#2): its
        // metadata read is answered before the activation is sent.
        const recorded =
          member === 'FUNCTION_MODULE'
            ? { ok: false, reason: 'arguments' }
            : { ok: true };
        assert.deepStrictEqual(
          {
            variant,
            member,
            eligible: eligible(
              'HandlerWrite',
              { action: 'activate', object_type: member, object_name },
              'http',
              'compact',
            ),
          },
          { variant, member, eligible: recorded },
        );
      }
    }
  });

  it('the writes and runs are eligible only under the arguments whose requests do not chain', () => {
    const no = { ok: false, reason: 'arguments' };
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        { action: 'activate', object_type: 'CLASS', object_name: 'C' },
        'http',
        'compact',
      ),
      { ok: true },
    );
    // An activation run is its one POST, answered { run_id }; objects[],
    // object_adt_type and the unmapped single types start one.
    for (const args of [
      {
        action: 'activate',
        objects: [{ object_name: 'C', object_adt_type: 'CLAS/OC' }],
      },
      {
        action: 'activate',
        object_type: 'CLASS',
        object_name: 'C',
        object_adt_type: 'CLAS/OC',
      },
      { action: 'activate', object_type: 'PACKAGE', object_name: 'P' },
    ]) {
      assert.deepStrictEqual(
        eligible('HandlerWrite', args, 'http', 'compact'),
        {
          ok: true,
        },
      );
    }
    // The activation run's reads, by run_id.
    for (const action of ['activation_status', 'activation_results']) {
      assert.deepStrictEqual(
        eligible('HandlerWrite', { action, run_id: 'R' }, 'http', 'compact'),
        { ok: true },
      );
    }
    for (const part of ['activation_status', 'activation_results']) {
      assert.deepStrictEqual(
        eligible('HandlerGet', { part, run_id: 'R' }, 'http', 'compact'),
        {
          ok: true,
        },
      );
      assert.deepStrictEqual(
        eligible('HandlerGet', { part }, 'http', 'compact'),
        no,
      );
    }
    assert.deepStrictEqual(
      eligible(
        'HandlerProfileRun',
        { target_type: 'CLASS', class_name: 'C', profiler_id: 'P' },
        'http',
        'compact',
      ),
      { ok: true },
    );
    assert.deepStrictEqual(
      eligible(
        'HandlerProfileRun',
        { target_type: 'CLASS', class_name: 'C' },
        'http',
        'compact',
      ),
      { ok: true },
    );
    assert.deepStrictEqual(
      eligible('HandlerProfileSchedule', {}, 'http', 'compact'),
      {
        ok: true,
      },
    );
    // A package create over RFC opens an ABAP session of its own.
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        {
          action: 'create',
          object_type: 'PACKAGE',
          object_name: 'P',
          super_package: 'S',
        },
        'rfc',
        'compact',
      ),
      { ok: false, reason: 'connection' },
    );
    assert.deepStrictEqual(
      eligible(
        'HandlerGet',
        { part: 'node_structure', object_name: 'C' },
        'http',
        'compact',
      ),
      no,
    );
  });

  it('a function module addressed through its group is not recorded: its metadata is read first (#2)', () => {
    const no = { ok: false, reason: 'arguments' };
    const listed = (type: string) =>
      eligible(
        'HandlerWrite',
        {
          action: 'activate',
          objects: [
            { object_name: 'DDL_A', object_adt_type: 'DDLS/DF' },
            {
              object_name: 'FM_A',
              object_adt_type: type,
              parent_name: 'FUGR_A',
            },
          ],
        },
        'http',
        'compact',
      );
    assert.deepStrictEqual(
      {
        'objects FUGR/FF': listed('FUGR/FF'),
        'objects fugr/ff': listed('fugr/ff'),
        'objects function_module': listed('function_module'),
        'objects without a module': listed('BDEF/BDO'),
        'object_adt_type FUGR/FF': eligible(
          'HandlerWrite',
          {
            action: 'activate',
            object_name: 'FM_A',
            object_adt_type: 'FUGR/FF',
            parent_name: 'G',
          },
          'http',
          'compact',
        ),
        'HandlerSystem where_used functionmodule': eligible(
          'HandlerSystem',
          {
            action: 'where_used',
            object_name: 'G|M',
            object_type: 'functionmodule',
          },
          'http',
          'compact',
        ),
        'HandlerCheckRun FUNCTION_MODULE': eligible(
          'HandlerCheckRun',
          { object_name: 'G|M', object_type: 'FUNCTION_MODULE' },
          'http',
          'compact',
        ),
        'HandlerDeletionCheck FUNCTION_MODULE': eligible(
          'HandlerWrite',
          {
            action: 'delete_check',
            object_name: 'G|M',
            object_type: 'FUNCTION_MODULE',
          },
          'http',
          'compact',
        ),
      },
      {
        'objects FUGR/FF': no,
        'objects fugr/ff': no,
        'objects function_module': no,
        'objects without a module': { ok: true },
        'object_adt_type FUGR/FF': no,
        'HandlerSystem where_used functionmodule': no,
        'HandlerCheckRun FUNCTION_MODULE': no,
        'HandlerDeletionCheck FUNCTION_MODULE': no,
      },
    );
  });

  it('HandlerSystem is eligible by its action: the reads whose requests do not chain', () => {
    const no = { ok: false, reason: 'arguments' };
    const system = (args: Record<string, unknown>) =>
      eligible('HandlerSystem', args, 'http', 'compact');
    assert.deepStrictEqual(
      {
        search_object: system({ action: 'search_object', object_name: 'Z*' }),
        where_used: system({
          action: 'where_used',
          object_name: 'CLAS_A',
          object_type: 'class',
        }),
        'where_used enable_all_types false': system({
          action: 'where_used',
          object_name: 'CLAS_A',
          object_type: 'class',
          enable_all_types: false,
        }),
        atc_findings: system({ action: 'atc_findings', worklist_id: 'W' }),
        atc_results: system({ action: 'atc_results', created_by: '*' }),
        atc_result: system({ action: 'atc_result', display_id: 'D' }),
        search_source: system({
          action: 'search_source',
          query: 'q',
          packages: ['Z'],
        }),
        package_tree: system({ action: 'package_tree', package_name: 'Z' }),
        transports: system({ action: 'transports' }),
        'no action': system({ object_name: 'Z*' }),
        'where_used objects': system({
          action: 'where_used',
          objects: [{ object_name: 'CLAS_A', object_type: 'class' }],
        }),
        'where_used enable_all_types': system({
          action: 'where_used',
          object_name: 'CLAS_A',
          object_type: 'class',
          enable_all_types: true,
        }),
        'where_used enable_only_types': system({
          action: 'where_used',
          object_name: 'CLAS_A',
          object_type: 'class',
          enable_only_types: ['CLAS/OC'],
        }),
        'where_used disable_types': system({
          action: 'where_used',
          object_name: 'CLAS_A',
          object_type: 'class',
          disable_types: ['CLAS/OC'],
        }),
        'where_used in_object': system({
          action: 'where_used',
          object_name: 'CLAS_A',
          object_type: 'class',
          in_object: { object_type: 'CLAS/OC', object_name: 'ZCL_B' },
        }),
        'where_used object_identifiers': system({
          action: 'where_used',
          object_identifiers: ['ID_A', 'ID_B'],
        }),
      },
      {
        search_object: { ok: true },
        where_used: { ok: true },
        'where_used enable_all_types false': { ok: true },
        atc_findings: { ok: true },
        atc_results: { ok: true },
        atc_result: { ok: true },
        search_source: no,
        package_tree: no,
        transports: no,
        'no action': no,
        'where_used objects': no,
        'where_used enable_all_types': no,
        'where_used enable_only_types': no,
        'where_used disable_types': no,
        // Its code lines are read with the identifiers of its first answer.
        'where_used in_object': no,
        // A usage that came without a line is asked again, alone.
        'where_used object_identifiers': no,
      },
    );
  });

  for (const object_type of [
    'FUGR/FF',
    'fugr/ff',
    'function',
    'functionmodule',
    'function_module',
    'func',
    'FUNC',
  ]) {
    it(
      format(
        'HandlerSystem where_used of a function module (%s) is not recorded: its group is read first (#2)',
        object_type,
      ),
      () => {
        assert.deepStrictEqual(
          eligible(
            'HandlerSystem',
            { action: 'where_used', object_name: 'G|M', object_type },
            'http',
            'compact',
          ),
          { ok: false, reason: 'arguments' },
        );
      },
    );
  }

  it('an empty objects list is the single form, as HandlerActivate dispatches it: a function module there is not recorded (#2)', () => {
    const no = { ok: false, reason: 'arguments' };
    assert.deepStrictEqual(
      {
        single: eligible(
          'HandlerWrite',
          {
            action: 'activate',
            objects: [],
            object_type: 'FUNCTION_MODULE',
            object_name: 'G|M',
          },
          'http',
          'compact',
        ),
        code: eligible(
          'HandlerWrite',
          {
            action: 'activate',
            objects: [],
            object_name: 'M',
            object_adt_type: 'FUGR/FF',
            parent_name: 'G',
          },
          'http',
          'compact',
        ),
        class: eligible(
          'HandlerWrite',
          {
            action: 'activate',
            objects: [],
            object_type: 'CLASS',
            object_name: 'ZCL_A',
          },
          'http',
          'compact',
        ),
      },
      { single: no, code: no, class: { ok: true } },
    );
  });
});

describe('eligible by set', () => {
  it('a compact entry admits no core call', () => {
    assert.deepStrictEqual(eligible('HandlerProfileList', {}, 'rfc', 'core'), {
      ok: false,
      reason: 'not-listed',
    });
    assert.deepStrictEqual(
      eligible(
        'HandlerGet',
        { object_type: 'CLASS', object_name: 'CLAS_A' },
        'http',
        'core',
      ),
      { ok: false, reason: 'not-listed' },
    );
  });

  it('a core entry admits no compact call, and a compact one no core call', () => {
    const core: BatchEntry = {
      tool: 'GetClass',
      set: 'core',
      handler: 'src/handlers/class/high/handleGetClass.ts#handleGetClass',
      sends: 'one request: GET the part asked',
    };
    assert.deepStrictEqual(admits([core], 'GetClass', {}, 'http'), {
      ok: true,
    });
    assert.deepStrictEqual(admits([], 'GetClass', {}, 'http'), {
      ok: false,
      reason: 'not-listed',
    });
  });

  it('the loader reads a core row and refuses any other set', () => {
    const row = {
      tool: 'GetClass',
      handler: 'src/handlers/class/high/handleGetClass.ts#handleGetClass',
      sends: 'one request: GET the part asked',
    };
    assert.equal(batchEntryOf({ ...row, set: 'core' }, 0).set, 'core');
    assert.equal(batchEntryOf({ ...row, set: 'compact' }, 0).set, 'compact');
    assert.throws(
      () => batchEntryOf({ ...row, set: 'full' }, 3),
      /row 3 is malformed/,
    );
  });

  it('an absent part of GetFunctionModule reads as source', () => {
    assert.equal(absentReadsAs('GetFunctionModule', 'part'), 'source');
  });

  it("an absent part of HandlerGet reads as its type's: metadata for a type with no source, else source", () => {
    for (const type of ['PACKAGE', 'domain', 'DATA_ELEMENT', 'TABLE_TYPE']) {
      assert.equal(
        absentReadsAs('HandlerGet', 'part', { object_type: type }),
        'metadata',
        type,
      );
    }
    for (const type of ['CLASS', 'FUNCTION_GROUP']) {
      assert.equal(
        absentReadsAs('HandlerGet', 'part', { object_type: type }),
        'source',
        type,
      );
    }
    assert.equal(absentReadsAs('HandlerGet', 'part', {}), 'source');
    assert.equal(absentReadsAs('HandlerGet', 'part'), 'source');
  });
});

describe('the core entries', () => {
  const MODULE = {
    function_module_name: 'FM_A',
    function_group_name: 'FUGR_A',
  };

  it('GetFunctionModule is admitted for part metadata, refused for source and for no part', () => {
    assert.deepStrictEqual(
      eligible(
        'GetFunctionModule',
        { ...MODULE, part: 'metadata' },
        'http',
        'core',
      ),
      { ok: true },
    );
    for (const args of [
      { ...MODULE, part: 'source' },
      MODULE,
      { function_module_name: 'FM_A', part: 'metadata' },
      { ...MODULE, function_group_name: '', part: 'metadata' },
    ]) {
      assert.deepStrictEqual(
        eligible('GetFunctionModule', args, 'http', 'core'),
        { ok: false, reason: 'arguments' },
      );
    }
  });

  it('a draft is admitted but for a function module named without its group', () => {
    const draft = (args: ToolArgs): boolean =>
      eligible('GetObjectDraft', args, 'http', 'core').ok;
    assert.ok(draft({ object_type: 'CLASS', object_name: 'CLAS_A' }));
    const module = { object_type: 'FUNCTION_MODULE', object_name: 'FM_A' };
    assert.ok(!draft(module));
    assert.ok(draft({ ...module, function_group_name: 'FUGR_A' }));
  });

  it('versions: the list of every kind but a function module and an enhancement, the content of every kind that has one', () => {
    const admitted = (tool: string, object_type: string): boolean =>
      eligible(
        tool,
        {
          object_type,
          object_name: 'OBJ_A',
          function_group_name: 'FUGR_A',
          content_uri: 'URI',
        },
        'http',
        'core',
      ).ok;
    for (const kind of VERSIONED_KINDS.onprem) {
      assert.equal(
        admitted('GetObjectVersions', kind),
        !['function_module', 'enhancement'].includes(kind),
        kind,
      );
    }
    for (const tool of ['GetObjectVersionSource', 'GetObjectVersionDiff']) {
      for (const kind of ['class', 'function_module', 'enhancement']) {
        assert.ok(admitted(tool, kind), `${tool} ${kind}`);
      }
      for (const kind of VERSION_LIST_KINDS.onprem) {
        assert.ok(!admitted(tool, kind), `${tool} ${kind}`);
      }
    }
  });

  it('an object read is admitted for every part and version, over HTTP and RFC', () => {
    for (const args of [
      { class_name: 'CLAS_A' },
      { class_name: 'CLAS_A', part: 'metadata' },
      { class_name: 'CLAS_A', version: 'inactive' },
    ]) {
      for (const connection of ['http', 'rfc'] as const) {
        assert.deepStrictEqual(eligible('GetClass', args, connection, 'core'), {
          ok: true,
        });
      }
    }
  });

  it('a core entry admits no compact call', () => {
    assert.deepStrictEqual(
      eligible('GetClass', { class_name: 'CLAS_A' }, 'http', 'compact'),
      { ok: false, reason: 'not-listed' },
    );
  });
});
