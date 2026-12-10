/**
 * The platform part of the system kind of a test run (the rest:
 * `unit/coverage/configuredSystemKind.test.ts`): hard mode, whose client
 * starts a server process, refuses before it starts one when no kind is
 * stated; and the destination of a session file named by its native path,
 * compared with the stores' sessions directory.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { adtStandIn } from '../../../helpers/adtStandIn';
import { assertRejects } from '../../../helpers/assertions';
import { testDestinationName } from '../../../integration/helpers/configuredSystemKind';
import { createHardModeClient } from '../../../integration/helpers/testers/hardMode';

let base: string;

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'configured-kind-'));
  fs.mkdirSync(path.join(base, 'sessions'));
});

afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
});

/** A config naming the session `DEST.env` (the destination `DEST`), which holds `lines`. */
function configWithSession(
  lines: string[],
  environment: Record<string, string> = {},
): Record<string, unknown> {
  fs.writeFileSync(
    path.join(base, 'sessions', 'DEST.env'),
    `${lines.join('\n')}\n`,
  );
  return {
    auth_broker: { paths: { service_keys_dir: base } },
    environment: { env: 'DEST.env', ...environment },
  };
}

describe('hard mode', () => {
  it('hard mode refuses to spawn without a stated kind', async () => {
    const stand = await adtStandIn();
    try {
      const sessions = configWithSession([
        `SAP_URL=${stand.url}`,
        'SAP_AUTH_TYPE=basic',
        'SAP_USERNAME=PLACEHOLDER',
        'SAP_PASSWORD=placeholder',
      ]);
      const stdio = {
        ...sessions,
        integration_hard_mode: { enabled: true, transport: 'stdio' },
      };
      const http = {
        ...sessions,
        integration_hard_mode: {
          enabled: true,
          transport: 'http',
          launch_http: true,
        },
      };
      const saved = process.env.SAP_SYSTEM_TYPE;
      delete process.env.SAP_SYSTEM_TYPE;
      try {
        await assertRejects(
          createHardModeClient('full', stdio),
          'hard mode launches nothing: no system kind stated',
        );
        await assertRejects(
          createHardModeClient('compact', http),
          'hard mode launches nothing: no system kind stated',
        );
      } finally {
        if (saved !== undefined) process.env.SAP_SYSTEM_TYPE = saved;
      }
      assert.deepStrictEqual(stand.requests, []);
    } finally {
      await stand.close();
    }
  });
});

describe('testDestinationName, by path', () => {
  /** A config whose `environment.env` is `env`, its stores under `base`. */
  const named = (env: string): Record<string, unknown> => ({
    auth_broker: { paths: { service_keys_dir: base } },
    environment: { env },
  });

  it("a path into the stores' sessions directory names its file's destination", () => {
    assert.equal(
      testDestinationName(named(path.join(base, 'sessions', 'DEST.env'))),
      'DEST',
    );
  });

  it('a path elsewhere, or a file not named .env, names no destination', () => {
    assert.equal(
      testDestinationName(named(path.join(base, 'elsewhere', 'DEST.env'))),
      undefined,
    );
    assert.equal(
      testDestinationName(named(path.join(base, 'sessions', 'DEST.ENV'))),
      undefined,
    );
  });
});
