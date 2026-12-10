/**
 * The platform part of `--deferred-logon` (the rest:
 * `server-runtime/src/__tests__/stdio/config/deferredLogonParameters.test.ts`):
 * the destination's `.env`, read from disk by its native path, is not a
 * source.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, describe, it } from 'node:test';
import type { YamlConfig } from '@mcp-abap-adt/lib/config';
import { readCoreConfig } from '../../config/coreParameters';
import { readEnvFileContext } from '../../config/envFileContext';

const deferred = (
  argv: string[],
  env: NodeJS.ProcessEnv = {},
  yaml: YamlConfig | null = null,
) => readCoreConfig(argv, env, yaml).deferredLogon;

describe('--deferred-logon: its forms and their precedence', () => {
  describe("the destination's .env is not a source", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deferred-env-'));
    after(() => fs.rmSync(dir, { recursive: true, force: true }));

    it('MCP_DEFERRED_LOGON stated in it changes nothing', () => {
      const envFile = path.join(dir, 'destination.env');
      fs.writeFileSync(envFile, 'MCP_DEFERRED_LOGON=true\n');
      assert.deepEqual(readEnvFileContext(envFile), {});
      assert.equal(deferred([`--env-path=${envFile}`], {}), false);
    });
  });
});
