/**
 * The ATC setup reads, live, on premise, read only: `GetATCCustomizing`,
 * `ListCheckVariants`, `GetATCChecks` and `GetCheckVariant`, and the compact
 * calls that answer the same (`HandlerTest` `atc_customizing`,
 * `atc_variants`, `atc_checks`; `HandlerRead` `CHECK_VARIANT`).
 *
 * The variants read are the ones SAP delivers (measured on premise,
 * 2026-12-30): `SAP_CP_READINESS`, a repository object ADT serves, and
 * `SAP_CP_READINESS_INTERNAL`, a classic variant ADT answers `404` for, read
 * from its tables. Nothing is written.
 *
 * Every call goes through the server's dispatch (`throughServer`): the table
 * lists are checked there, and a classic variant's tables are read only by a
 * call they were checked for.
 *
 * On ABAP Cloud nothing of this is measured: the ledger names the reason.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type LiveAnswer,
  liveCall,
  liveSuite,
  throughServer,
} from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

/** The list `field` of the answer. */
function listed(what: string, raw: LiveAnswer, field: string): unknown[] {
  const answer = succeeded(what, raw);
  const list = member(payloadOf(answer), field);
  assert.ok(Array.isArray(list), answer.text.slice(0, 500));
  return list;
}

const namesOf = (list: readonly unknown[]) =>
  list.map((each) => member(each, 'name'));

function customizingRead(what: string, raw: LiveAnswer) {
  const answer = succeeded(what, raw);
  const payload = payloadOf(answer);
  const variant = member(payload, 'system_variant');
  assert.equal(typeof variant, 'string', answer.text.slice(0, 500));
  assert.notEqual(variant, '');
  assert.ok(listed(what, raw, 'reasons').length > 0);
  assert.ok(listed(what, raw, 'validities').length > 0);
}

function variantsRead(what: string, raw: LiveAnswer) {
  const names = namesOf(listed(what, raw, 'variants'));
  assert.ok(names.includes('SAP_CP_READINESS'), names.join(', '));
  assert.ok(names.includes('SAP_CP_READINESS_INTERNAL'), names.join(', '));
}

function whereCheckRead(what: string, raw: LiveAnswer) {
  const [check] = listed(what, raw, 'checks');
  assert.equal(member(check, 'check'), 'CI_ANALYZE_WHERE');
  assert.equal(member(check, 'class'), 'CL_CI_TEST_SELECT_TAW_A');
  const parameters = member(check, 'parameters');
  assert.ok(Array.isArray(parameters));
  assert.deepEqual(member(parameters[0], 'name'), 'NoWhereCondition');
  assert.equal(member(parameters[0], 'default'), 'true');
}

function repositoryRead(what: string, raw: LiveAnswer) {
  const answer = succeeded(what, raw);
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'kind'), 'repository');
  assert.equal(member(payload, 'route'), 'adt');
  assert.equal(member(payload, 'parameters_unread'), undefined, answer.text);
  const checks = listed(what, raw, 'checks');
  const pattern = checks.find(
    (each) => member(each, 'check') === 'CI_SEARCH_ABAP_PATTERN',
  );
  assert.ok(Array.isArray(member(pattern, 'parameters')), answer.text);
}

function classicRead(what: string, raw: LiveAnswer) {
  const answer = succeeded(what, raw);
  assert.equal(member(payloadOf(answer), 'kind'), 'classic');
  const checks = listed(what, raw, 'checks');
  assert.equal(
    member(checks[0], 'class'),
    'CL_CI_TEST_EXTENDED_CHECK_VERS',
    answer.text.slice(0, 500),
  );
}

liveSuite(['onprem'], 'the ATC setup read', () => {
  throughServer();

  describe('core', () => {
    it('GetATCCustomizing: the system variant, what an exemption may name', async () => {
      const raw = await liveCall('GetATCCustomizing', {});
      customizingRead('GetATCCustomizing', raw);
    });

    it('ListCheckVariants: both kinds of variant under one name pattern', async () => {
      const raw = await liveCall('ListCheckVariants', {
        name: 'SAP_CP_READINESS*',
        detail: 'full',
      });
      variantsRead('ListCheckVariants', raw);
    });

    it('ListCheckVariants: a list as long as its limit says there may be more', async () => {
      const raw = await liveCall('ListCheckVariants', {
        name: 'SAP_CP_READINESS*',
        max_results: 1,
        detail: 'full',
      });
      const answer = succeeded('ListCheckVariants max_results', raw);
      assert.equal(typeof member(payloadOf(answer), 'partial'), 'string');
      assert.equal(member(payloadOf(answer), 'count'), 1);
    });

    it('GetATCChecks: a named check with its defaults', async () => {
      const raw = await liveCall('GetATCChecks', {
        check_names: ['CI_ANALYZE_WHERE'],
        detail: 'medium',
      });
      whereCheckRead('GetATCChecks', raw);
    });

    it('GetATCChecks: the whole catalogue', async () => {
      const raw = await liveCall('GetATCChecks', { detail: 'full' });
      const checks = listed('GetATCChecks all', raw, 'checks');
      assert.ok(checks.length > 100, String(checks.length));
    });

    it('GetCheckVariant: a repository variant, from ADT', async () => {
      const raw = await liveCall('GetCheckVariant', {
        check_variant_name: 'SAP_CP_READINESS',
        detail: 'medium',
      });
      repositoryRead('GetCheckVariant repository', raw);
    });

    it('GetCheckVariant: a classic variant, from its tables', async () => {
      const raw = await liveCall('GetCheckVariant', {
        check_variant_name: 'SAP_CP_READINESS_INTERNAL',
        detail: 'medium',
      });
      classicRead('GetCheckVariant classic', raw);
    });
  });

  describe('compact', () => {
    it('HandlerTest atc_customizing', async () => {
      const raw = await liveCall('HandlerTest', { action: 'atc_customizing' });
      customizingRead('HandlerTest atc_customizing', raw);
    });

    it('HandlerTest atc_variants', async () => {
      const raw = await liveCall('HandlerTest', {
        action: 'atc_variants',
        name: 'SAP_CP_READINESS*',
        detail: 'full',
      });
      variantsRead('HandlerTest atc_variants', raw);
    });

    it('HandlerTest atc_checks', async () => {
      const raw = await liveCall('HandlerTest', {
        action: 'atc_checks',
        check_names: ['CI_ANALYZE_WHERE'],
        detail: 'medium',
      });
      whereCheckRead('HandlerTest atc_checks', raw);
    });

    it('HandlerRead CHECK_VARIANT: both kinds', async () => {
      const repository = await liveCall('HandlerRead', {
        object_type: 'CHECK_VARIANT',
        object_name: 'SAP_CP_READINESS',
        part: 'metadata',
        detail: 'medium',
      });
      repositoryRead('HandlerRead repository', repository);
      const classic = await liveCall('HandlerRead', {
        object_type: 'CHECK_VARIANT',
        object_name: 'SAP_CP_READINESS_INTERNAL',
        part: 'metadata',
        detail: 'medium',
      });
      classicRead('HandlerRead classic', classic);
    });
  });
});
