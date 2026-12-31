/**
 * The writes of an ATC check variant (`CHKV/TYP`), live, on premise, on
 * variants of the run's own in `$TMP`: each name read free first, recorded
 * for deletion only once its create is confirmed, and read absent at the
 * end. The whole way with the core tools — a variant with one chosen check,
 * activated, a shared object checked with it by its name, the findings read,
 * the variant's versions, a second check added beside the first and the
 * first removed, the deletion — and the same with the compact calls under
 * the caller's lock.
 *
 * Another user's variant (`SAP_CP_READINESS`, which SAP delivers) is asked
 * to be changed and deleted: each refused by what its document says, the one
 * read the only request that leaves (the connection's own log says so).
 *
 * ATC reads the object it checks (`run_atc` `default_variant` of the test
 * config) and changes nothing in it.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it, mock } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  forgetCreated,
  isNotFound,
  type LiveAnswer,
  liveCall,
  liveConnection,
  livePrepare,
  liveSuite,
  recordCreated,
  throughServer,
} from '../helpers/live';
import {
  holdLock,
  lockReleased,
  member,
  ownPackage,
  payloadOf,
  releaseHeldLocks,
  succeeded,
  unlockSending,
} from './ownObjects';

const nameOfRun = () =>
  `ZMCP_CHKV_${randomBytes(3).toString('hex').toUpperCase()}`;
const CORE = nameOfRun();
const COMPACT = nameOfRun();
const ANOTHERS = 'SAP_CP_READINESS';
const PATTERN = 'CI_SEARCH_ABAP_PATTERN';
const WHERE = 'CI_ANALYZE_WHERE';
/** A statement every function group's modules have. */
const FINDS_FUNCTIONS = {
  check: PATTERN,
  parameters: [{ name: 'StatementPattern', value: ['FUNCTION *'] }],
};

const readOf = (name: string) => ({
  tool: 'GetCheckVariant',
  args: { check_variant_name: name },
});

/** Records `name` for deletion when its create answered, or it reads after a failed answer. */
async function recordWhenCreated(name: string, answer: LiveAnswer) {
  if (answer.isError === true) {
    const read = readOf(name);
    const found = await livePrepare(read.tool, read.args);
    if (found.isError === true) {
      if (!isNotFound(found)) {
        console.error(
          `[check variants] create outcome unknown, nothing recorded for deletion: ${name}`,
        );
      }
      return;
    }
  }
  recordCreated('DeleteCheckVariant', { check_variant_name: name });
}

/** The variant read at `medium`. */
async function variantRead(name: string): Promise<unknown> {
  const answer = await livePrepare('GetCheckVariant', {
    check_variant_name: name,
    detail: 'medium',
  });
  return payloadOf(succeeded('GetCheckVariant', answer));
}

/** The newest and the oldest version a listing answered, by number. */
function ends(listed: LiveAnswer): { to: string; from: string } {
  const versions = member(payloadOf(listed), 'versions');
  assert.ok(Array.isArray(versions) && versions.length > 0, listed.text);
  console.log(`[check variants] ${versions.length} version(s)`);
  return {
    to: String(member(versions[0], 'versionId')),
    from: String(member(versions[versions.length - 1], 'versionId')),
  };
}

/** A version's content names `check`. */
function holdsCheck(read: LiveAnswer, check: string): void {
  const source = member(payloadOf(read), 'source');
  assert.ok(typeof source === 'string' && source.includes(check), read.text);
  console.log(`[check variants] a version's content: ${source}`);
}

/** The checks of a variant read, each with its parameters by name. */
function checksOf(variant: unknown): Record<string, Record<string, unknown>> {
  const checks = member(variant, 'checks');
  assert.ok(Array.isArray(checks), JSON.stringify(variant));
  return Object.fromEntries(
    checks.map((each: unknown) => {
      const parameters = member(each, 'parameters');
      return [
        String(member(each, 'check')),
        Object.fromEntries(
          (Array.isArray(parameters) ? parameters : []).map(
            (parameter: unknown) => [
              String(member(parameter, 'name')),
              member(parameter, 'value') ?? member(parameter, 'values'),
            ],
          ),
        ),
      ];
    }),
  );
}

/** The shared object ATC checks. */
function checkedObject(): { name: string; type: string } {
  const params = getTestCase('run_atc', 'default_variant')?.params;
  const name = member(params, 'object_name');
  const type = member(params, 'object_type');
  assert.ok(typeof name === 'string' && typeof type === 'string');
  return { name, type };
}

/** The shared object checked with `variant`: every finding is the one chosen check's. */
async function ranWith(variant: string) {
  const ran = await livePrepare('RunATC', {
    objects: [checkedObject()],
    check_variant: variant,
    wait: true,
  });
  const run = payloadOf(succeeded('RunATC', ran));
  assert.equal(member(run, 'check_variant'), variant, ran.text);
  const found = await livePrepare('GetATCFindings', {
    worklist_id: String(member(run, 'worklist_id')),
    detail: 'full',
  });
  const findings = member(
    payloadOf(succeeded('GetATCFindings', found)),
    'findings',
  );
  assert.ok(Array.isArray(findings), found.text);
  assert.ok(findings.length > 0, found.text);
  console.log(
    `[check variants] ${findings.length} finding(s) with ${variant}, the first: ${JSON.stringify(findings[0])}`,
  );
}

liveSuite(['onprem'], 'A check variant of the run, written', () => {
  // Before the server's own end (the hooks run in this order): only the
  // server knows the logged-on user, whose a variant to delete must be.
  after(async () => {
    await releaseHeldLocks();
    await deleteRecorded();
  });
  throughServer();

  it('core: created, given its checks, activated, run, changed and deleted', async () => {
    await expectNameFree(readOf(CORE));
    const created = await liveCall('CreateCheckVariant', {
      check_variant_name: CORE,
      package_name: ownPackage(),
      description: 'MCP check variant',
    });
    await recordWhenCreated(CORE, created);
    succeeded('CreateCheckVariant', created);

    // The name is taken now: a second create changes nothing.
    const again = await livePrepare('CreateCheckVariant', {
      check_variant_name: CORE,
      package_name: ownPackage(),
      description: 'MCP check variant, again',
    });
    assert.equal(again.isError, true, again.text);

    const updated = await liveCall('UpdateCheckVariant', {
      check_variant_name: CORE,
      checks: [FINDS_FUNCTIONS],
    });
    succeeded('UpdateCheckVariant', updated);
    const activate = () =>
      livePrepare('ActivateObjects', {
        objects: [{ name: CORE, type: 'CHKV/TYP' }],
      });
    succeeded('ActivateObjects', await activate());

    const active = await variantRead(CORE);
    assert.equal(member(active, 'version'), 'active');
    assert.equal(typeof member(active, 'responsible'), 'string');
    assert.equal(member(active, 'description'), 'MCP check variant');
    assert.deepEqual(checksOf(active)[PATTERN]?.StatementPattern, [
      'FUNCTION *',
    ]);
    await ranWith(CORE);

    const versions = await liveCall('GetObjectVersions', {
      object_type: 'check_variant',
      object_name: CORE,
      detail: 'full',
    });
    const { to, from } = ends(succeeded('GetObjectVersions', versions));
    const read = await liveCall('GetObjectVersionSource', {
      object_type: 'check_variant',
      object_name: CORE,
      version_id: to,
    });
    holdsCheck(succeeded('GetObjectVersionSource', read), PATTERN);
    const diff = await liveCall('GetObjectVersionDiff', {
      object_type: 'check_variant',
      object_name: CORE,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('GetObjectVersionDiff', diff);

    succeeded(
      'UpdateCheckVariant, a check added',
      await livePrepare('UpdateCheckVariant', {
        check_variant_name: CORE,
        checks: [
          {
            check: WHERE,
            parameters: [{ name: 'NoWhereCondition', value: 'false' }],
          },
        ],
      }),
    );
    succeeded('ActivateObjects', await activate());
    const both = checksOf(await variantRead(CORE));
    assert.deepEqual(both[PATTERN]?.StatementPattern, ['FUNCTION *']);
    assert.equal(both[WHERE]?.NoWhereCondition, 'false');
    assert.equal(both[WHERE]?.NoIndexInWhereCondition, 'true');

    succeeded(
      'UpdateCheckVariant, a check removed',
      await livePrepare('UpdateCheckVariant', {
        check_variant_name: CORE,
        description: 'MCP check variant, one check',
        remove_checks: [PATTERN],
      }),
    );
    succeeded('ActivateObjects', await activate());
    const one = await variantRead(CORE);
    assert.deepEqual(Object.keys(checksOf(one)), [WHERE]);
    assert.equal(member(one, 'description'), 'MCP check variant, one check');

    const deleted = await liveCall('DeleteCheckVariant', {
      check_variant_name: CORE,
    });
    succeeded('DeleteCheckVariant', deleted);
    await expectAbsent({
      tool: 'GetCheckVariant',
      args: { check_variant_name: CORE },
    });
    forgetCreated('DeleteCheckVariant', { check_variant_name: CORE });
  });

  it('compact: validated, created, given its checks under a lock, activated, run and deleted', async () => {
    const validated = await liveCall('HandlerWrite', {
      action: 'validate',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      package_name: ownPackage(),
      description: 'MCP check variant',
    });
    assert.equal(
      member(payloadOf(succeeded('validate', validated)), 'admissible'),
      true,
      validated.text,
    );
    await expectNameFree(readOf(COMPACT));
    const created = await liveCall('HandlerWrite', {
      action: 'create',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      package_name: ownPackage(),
      description: 'MCP check variant',
    });
    await recordWhenCreated(COMPACT, created);
    succeeded('create', created);

    const locked = await liveCall('HandlerWrite', {
      action: 'lock',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
    });
    const handle = String(
      member(payloadOf(succeeded('lock', locked)), 'lock_handle'),
    );
    holdLock({
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      lock_handle: handle,
    });
    const updated = await liveCall('HandlerWrite', {
      action: 'update',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      checks: [FINDS_FUNCTIONS],
      lock_handle: handle,
    });
    succeeded('update', updated);
    unlockSending(handle);
    const unlocked = await liveCall('HandlerWrite', {
      action: 'unlock',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      lock_handle: handle,
    });
    succeeded('unlock', unlocked);
    lockReleased(handle);

    const activated = await liveCall('HandlerWrite', {
      action: 'activate',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
    });
    succeeded('activate', activated);
    const active = await variantRead(COMPACT);
    assert.equal(member(active, 'version'), 'active');
    assert.deepEqual(checksOf(active)[PATTERN]?.StatementPattern, [
      'FUNCTION *',
    ]);
    await ranWith(COMPACT);

    const listed = await liveCall('HandlerRead', {
      part: 'versions',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      detail: 'full',
    });
    const { to, from } = ends(succeeded('versions', listed));
    const read = await liveCall('HandlerRead', {
      part: 'version_source',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      version_id: to,
    });
    holdsCheck(succeeded('version_source', read), PATTERN);
    const diff = await liveCall('HandlerRead', {
      part: 'version_diff',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('version_diff', diff);

    const relocked = await livePrepare('HandlerWrite', {
      action: 'lock',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
    });
    const second = String(
      member(
        payloadOf(succeeded('lock for the delete', relocked)),
        'lock_handle',
      ),
    );
    holdLock({
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      lock_handle: second,
    });
    const deleted = await liveCall('HandlerWrite', {
      action: 'delete',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      lock_handle: second,
    });
    succeeded('delete', deleted);
    await expectAbsent({
      tool: 'HandlerRead',
      args: { object_type: 'CHECK_VARIANT', object_name: COMPACT },
    });
    forgetCreated('DeleteCheckVariant', { check_variant_name: COMPACT });
    unlockSending(second);
    const freed = await livePrepare('HandlerWrite', {
      action: 'unlock',
      object_type: 'CHECK_VARIANT',
      object_name: COMPACT,
      lock_handle: second,
    });
    if (freed.isError !== true) lockReleased(second);
  });

  it('another user’s variant: refused by its own document, nothing else leaves', async () => {
    const connection = liveConnection();
    const sent: string[] = [];
    const send = connection.makeAdtRequest.bind(connection);
    const watched = mock.method(
      connection,
      'makeAdtRequest',
      (options: Parameters<typeof send>[0]) => {
        sent.push(`${options.method} ${options.url}`);
        return send(options);
      },
    );
    try {
      for (const [tool, args] of [
        [
          'UpdateCheckVariant',
          { check_variant_name: ANOTHERS, description: 'never written' },
        ],
        ['DeleteCheckVariant', { check_variant_name: ANOTHERS }],
      ] as const) {
        sent.length = 0;
        const refused = await livePrepare(tool, args);
        console.log(
          `[check variants] ${tool} ${ANOTHERS} sent: ${JSON.stringify(sent)}`,
        );
        assert.equal(refused.isError, true, refused.text);
        assert.equal(
          member(payloadOf(refused), 'code'),
          'NOT_YOUR_CHECK_VARIANT',
          refused.text,
        );
        assert.equal(sent.length, 1);
        assert.ok(sent[0]?.startsWith('GET '), sent[0]);
      }
    } finally {
      watched.mock.restore();
    }
  });
});
