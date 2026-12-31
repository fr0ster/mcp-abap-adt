/**
 * `eligible(tool, args, connection, 'compact')`: what `tools/batch-handlers.json` admits
 * into a communication batch — a tool must be listed, an entry's `when` must
 * hold for the arguments, and its `connection` (when it names one) must be
 * the call's. Arguments are compared as the handlers read them: upper-cased,
 * an absent `part` of `HandlerRead` read as `source`.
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
    assert.deepStrictEqual(eligible('HandlerGetData', {}, 'rfc', 'compact'), {
      ok: true,
    });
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

  it('HandlerRead TRANSPORT is admitted with part metadata as without part: the same one request', () => {
    const args = { object_type: 'TRANSPORT', transport_number: 'ZZZK900001' };
    for (const asked of [args, { ...args, part: 'metadata' }]) {
      assert.deepStrictEqual(
        eligible('HandlerRead', asked, 'http', 'compact'),
        {
          ok: true,
        },
      );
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
    it("HandlerTest's ATC reads are eligible; atc_run and atc_status are not", () => {
      const no = { ok: false, reason: 'arguments' };
      const test = (args: Record<string, unknown>) =>
        eligible('HandlerTest', args, 'http', 'compact');
      assert.deepStrictEqual(
        {
          atc_findings: test({ action: 'atc_findings', worklist_id: 'W' }),
          atc_results: test({ action: 'atc_results', created_by: '*' }),
          atc_result: test({ action: 'atc_result', display_id: 'D' }),
          atc_customizing: test({ action: 'atc_customizing' }),
          atc_variants: test({ action: 'atc_variants', name: 'Z*' }),
          atc_checks: test({ action: 'atc_checks' }),
          atc_run: test({
            action: 'atc_run',
            atc_objects: [{ object_type: 'CLASS', object_name: 'ZCL_A' }],
          }),
        },
        {
          atc_findings: { ok: true },
          atc_results: { ok: true },
          atc_result: { ok: true },
          atc_customizing: { ok: true },
          atc_variants: { ok: true },
          atc_checks: { ok: true },
          atc_run: no,
        },
      );
    });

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
    // A CDS unit test's create is its class's create alone: listed.
    assert.deepStrictEqual(
      eligible(
        'HandlerWrite',
        { action: 'create', object_type: 'CDS_UNIT_TEST' },
        'http',
        'compact',
      ),
      { ok: true },
    );
    // A type whose create is a chain is refused by the tool and not listed.
    for (const object_type of ['UNIT_TEST']) {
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

  it('HandlerRead part contents is not eligible; absent part reads as source, a package part as metadata', () => {
    const cls = { object_type: 'CLASS', object_name: 'CLAS_A' };
    assert.deepStrictEqual(eligible('HandlerRead', cls, 'http', 'compact'), {
      ok: true,
    });
    assert.deepStrictEqual(
      eligible('HandlerRead', { ...cls, part: 'source' }, 'http', 'compact'),
      {
        ok: true,
      },
    );
    const pkg = { object_type: 'PACKAGE', object_name: 'PKG_A' };
    assert.deepStrictEqual(
      eligible('HandlerRead', { ...pkg, part: 'metadata' }, 'http', 'compact'),
      { ok: true },
    );
    // A package has no source: part source is refused and sends nothing, so
    // nothing admits it; an absent part reads its metadata, one request.
    assert.deepStrictEqual(
      eligible('HandlerRead', { ...pkg, part: 'source' }, 'http', 'compact'),
      { ok: false, reason: 'arguments' },
    );
    assert.deepStrictEqual(eligible('HandlerRead', pkg, 'http', 'compact'), {
      ok: true,
    });
    assert.deepStrictEqual(
      eligible('HandlerRead', { ...pkg, part: 'contents' }, 'http', 'compact'),
      { ok: false, reason: 'arguments' },
    );
    // A unit-test run's result: one request, with its run_id.
    for (const action of ['unit_result', 'cds_result']) {
      assert.deepStrictEqual(
        eligible('HandlerTest', { action, run_id: 'RUN_A' }, 'http', 'compact'),
        {
          ok: true,
        },
      );
      assert.deepStrictEqual(
        eligible('HandlerTest', { action }, 'http', 'compact'),
        {
          ok: false,
          reason: 'arguments',
        },
      );
    }
    // Each part one request, a function module's at the group given: eligible.
    for (const part of ['source', 'metadata']) {
      assert.deepStrictEqual(
        eligible(
          'HandlerRead',
          { object_type: 'CLASS', part, object_name: 'CLAS_A' },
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
        'HandlerRead',
        {
          object_type: 'FUNCTION_MODULE',
          part,
          object_name: 'FM_A',
          parent_name: 'FUGR_A',
        },
        'http',
        'compact',
      );
    assert.deepStrictEqual(
      [module('source'), module('metadata')],
      [{ ok: false, reason: 'arguments' }, { ok: true }],
    );
    // Its group given in parent_name; without one a
    // repository search is answered first, so nothing of it is recorded.
    for (const part of ['metadata', 'draft']) {
      for (const [names, admitted] of [
        [{ object_name: 'FM_A', parent_name: 'FUGR_A' }, true],
        [{ object_name: 'FM_A' }, false],
        [{ object_name: 'FM_A', parent_name: ' ' }, false],
      ] as const) {
        assert.equal(
          eligible(
            'HandlerRead',
            { object_type: 'function_module', part, ...names },
            'http',
            'compact',
          ).ok,
          admitted,
          `${part} ${JSON.stringify(names)}`,
        );
      }
    }
  });

  it("HandlerWrite's lock of a PACKAGE over rfc is not eligible", () => {
    const pkg = {
      action: 'lock',
      object_type: 'PACKAGE',
      object_name: 'PKG_A',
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

  it('HandlerTransport is eligible by its action: the one-request writes, and the creates as their own chain', () => {
    const of = (action: string) =>
      eligible('HandlerTransport', { action }, 'http', 'compact');
    for (const action of [
      // Their own chain (owner, 2026-12-29): the task typed in a later envelope.
      'create_request',
      'create_task',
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
  it('every member HandlerActivate activates is eligible on each variant — a function module as its own chain (its group read first)', () => {
    for (const variant of PROJECTION_VARIANTS) {
      for (const member of COMPACT_ACTIVATE[variant]) {
        const object_name = member === 'FUNCTION_MODULE' ? 'G|M' : 'O';
        // A function module's group is checked before the run (#2): its
        // own chain, the activation in a later envelope (a `chain` entry).
        const recorded = { ok: true };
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
    assert.deepStrictEqual(
      eligible(
        'HandlerRun',
        {
          action: 'run',
          object_type: 'CLASS',
          object_name: 'C',
          profiler_id: 'P',
        },
        'http',
        'compact',
      ),
      { ok: true },
    );
    assert.deepStrictEqual(
      eligible(
        'HandlerRun',
        { action: 'run', object_type: 'CLASS', object_name: 'C' },
        'http',
        'compact',
      ),
      { ok: true },
    );
    assert.deepStrictEqual(
      eligible('HandlerRun', { action: 'schedule' }, 'http', 'compact'),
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
        'HandlerRead',
        { part: 'node_structure', object_name: 'C' },
        'http',
        'compact',
      ),
      no,
    );
  });

  it('a function module addressed through its group: its own chain is recorded where a chain entry lists it; a list or an ADT code naming one is not (#2)', () => {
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
        'HandlerSearch where_used functionmodule': eligible(
          'HandlerSearch',
          {
            action: 'where_used',
            parent_name: 'G',
            object_name: 'M',
            object_type: 'functionmodule',
          },
          'http',
          'compact',
        ),
        'HandlerTest syntax FUNCTION_MODULE': eligible(
          'HandlerTest',
          {
            action: 'syntax',
            object_name: 'M',
            parent_name: 'G',
            object_type: 'FUNCTION_MODULE',
          },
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
        'HandlerSearch where_used functionmodule': { ok: true },
        // Recorded with its own chain (owner, 2026-12-29): the check is
        // built from the module's metadata, a later envelope.
        'HandlerTest syntax FUNCTION_MODULE': { ok: true },
        'HandlerDeletionCheck FUNCTION_MODULE': { ok: true },
      },
    );
  });

  it('HandlerSearch is eligible by its action: the reads whose requests do not chain, and the chains a chain entry lists', () => {
    const no = { ok: false, reason: 'arguments' };
    const system = (args: Record<string, unknown>) =>
      eligible('HandlerSearch', args, 'http', 'compact');
    assert.deepStrictEqual(
      {
        search_object: system({ action: 'search_object', query: 'Z*' }),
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
        search_source: { ok: true },
        package_tree: no,
        transports: no,
        'no action': no,
        'where_used objects': no,
        'where_used enable_all_types': { ok: true },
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
        'HandlerSearch where_used of a function module (%s) is recorded as its own chain: its group is read first (#2)',
        object_type,
      ),
      () => {
        assert.deepStrictEqual(
          eligible(
            'HandlerSearch',
            {
              action: 'where_used',
              parent_name: 'G',
              object_name: 'M',
              object_type,
            },
            'http',
            'compact',
          ),
          { ok: true },
        );
      },
    );
  }

  it('an empty objects list is the single form, as HandlerActivate dispatches it: a function module there is recorded as its own chain (#2)', () => {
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
      // The single form of a function module is its own chain; its ADT code is not listed.
      { single: { ok: true }, code: no, class: { ok: true } },
    );
  });
});

describe('eligible by set', () => {
  it('a compact entry admits no core call', () => {
    assert.deepStrictEqual(
      eligible('HandlerServiceBindingValidate', {}, 'rfc', 'core'),
      {
        ok: false,
        reason: 'not-listed',
      },
    );
    assert.deepStrictEqual(
      eligible(
        'HandlerRead',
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

  it("an absent part of HandlerRead reads as its type's: metadata for a type with no source, else source", () => {
    for (const type of ['PACKAGE', 'domain', 'DATA_ELEMENT', 'TABLE_TYPE']) {
      assert.equal(
        absentReadsAs('HandlerRead', 'part', { object_type: type }),
        'metadata',
        type,
      );
    }
    for (const type of ['CLASS', 'FUNCTION_GROUP']) {
      assert.equal(
        absentReadsAs('HandlerRead', 'part', { object_type: type }),
        'source',
        type,
      );
    }
    assert.equal(absentReadsAs('HandlerRead', 'part', {}), 'source');
    assert.equal(absentReadsAs('HandlerRead', 'part'), 'source');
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

  it('versions: the list of every kind (a function module and an enhancement as their own chain), the content of every kind that has one', () => {
    const admitted = (tool: string, object_type: string): boolean =>
      eligible(
        tool,
        {
          object_type,
          object_name: 'OBJ_A',
          function_group_name: 'FUGR_A',
          version_id: '00001',
        },
        'http',
        'core',
      ).ok;
    // A function module's and an enhancement's list chain (owner,
    // 2026-12-29): recorded, the later steps in later envelopes.
    for (const kind of VERSIONED_KINDS.onprem) {
      assert.equal(admitted('GetObjectVersions', kind), true, kind);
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
