/**
 * The user a call is logged on as, as the server knows him: the one the
 * system named as the connection's parameters were made, never the
 * responsible stated beside him, which is somebody else's name at times. The
 * parameters clear the login of the call's scope, and a recorded call runs
 * over a view without a record of its own: the user goes with them.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import * as connectionFactory from '../../lib/connectionFactory';
import { runWithRequestContext } from '../../lib/requestContext';
import {
  loggedOnUser,
  parametersOf,
  type SystemContextRules,
  type SystemLookup,
  withKnownSystemContext,
} from '../../lib/requestSystemResolution';

const RESPONSIBLE = 'SAPUSER02';
const LOGIN = 'SAPUSER01';
/** A login the system takes that is no user name of its own: an alias. */
const ALIAS = 'login.alias';

/** Rules that take the responsible stated, as the launchers' do. */
const rules: SystemContextRules = {
  parametersFor: (_, call) => ({ responsible: call.responsible }),
};
const call = (login: string | undefined) => () => ({
  kind: 'onprem' as const,
  responsible: RESPONSIBLE,
  login,
  masterSystem: undefined,
  warn: () => {},
});

/** Who a call over a connection of no record is logged on as, its parameters made from `lookup`. */
const userOf = (
  lookup: SystemLookup,
  login: string | undefined,
  given: SystemContextRules | null = rules,
) =>
  runWithRequestContext({ login }, () =>
    withKnownSystemContext(
      parametersOf(lookup, given, call(login)).parameters,
      () => loggedOnUser({}),
    ),
  );

describe('the logged-on user of a call', () => {
  afterEach(() => mock.restoreAll());

  const named: SystemLookup = { system: { responsible: LOGIN } };
  const silent: SystemLookup = { system: null, absent: true };

  it('is the one the system named, not the responsible stated', async () => {
    assert.equal(await userOf(named, undefined), LOGIN);
    assert.equal(await userOf(named, undefined, null), LOGIN);
  });

  it('is the one the system named beside a login that differs', async () => {
    mock.method(connectionFactory, 'siblingRecordOf', () => ({
      settings: { username: ALIAS },
    }));
    assert.equal(await userOf(named, ALIAS), LOGIN);
    assert.equal(await userOf(named, ALIAS, null), LOGIN);
    assert.equal(await userOf(silent, undefined, null), ALIAS);
  });

  it('is the login stated where the system names nobody', async () => {
    assert.equal(await userOf(silent, LOGIN), LOGIN);
    assert.equal(await userOf(silent, LOGIN, null), LOGIN);
  });

  it('is unknown where neither does: the responsible stated is not taken for it', async () => {
    assert.equal(await userOf(silent, undefined), undefined);
  });
});
