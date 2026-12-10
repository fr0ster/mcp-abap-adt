/**
 * The platform part of core's parameter table (the rest:
 * `server-runtime/src/__tests__/stdio/config/coreTable.test.ts`): the env
 * file, read from disk by its native path, names its source.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import type { YamlConfig } from '@mcp-abap-adt/lib/config';
import { SYSTEM_TYPE_ROW } from '@mcp-abap-adt/responsible-rules';
import { CORE_ROWS, readCoreConfig } from '../../config/coreParameters';

/** core's own rows, and the system type it shares, read alone (no defaults of other rows). */
const AUTH_PARAMETERS = [...CORE_ROWS, SYSTEM_TYPE_ROW] as const;
/** The program's reading of `process.argv` and `process.env`. */
const parse = (yaml?: YamlConfig) =>
  readCoreConfig(process.argv.slice(2), process.env, yaml ?? null);

const NO_ENV = ['MCP_DESTINATION', 'MCP_ENV'];
/** Removed in 16.0.0: its only purpose was to switch off the working directory's .env. */
const REMOVED_ENV = 'MCP_USE_AUTH_BROKER';
const ENV_NAMES = [
  ...AUTH_PARAMETERS.flatMap((p) => (p.env ? [p.env] : [])),
  ...NO_ENV,
  REMOVED_ENV,
];
const savedArgv = process.argv;
const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  process.argv = ['node', 'server'];
  for (const n of ENV_NAMES) {
    savedEnv[n] = process.env[n];
    delete process.env[n];
  }
});
afterEach(() => {
  process.argv = savedArgv;
  for (const n of ENV_NAMES) {
    if (savedEnv[n] === undefined) delete process.env[n];
    else process.env[n] = savedEnv[n];
  }
});

/**
 * The env file's source, as the user gave it: it names the refusal of a file
 * that does not exist (Ruling 3), so it must be the form actually used.
 */
describe('the env file names its source', () => {
  let dir: string;
  const savedCwd = process.cwd();
  beforeEach(() => {
    // Real path: on macOS the temp dir is under /var, a link to /private/var,
    // and the parser resolves against the working directory's real path.
    dir = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'env-source-')),
    );
    process.chdir(dir);
  });
  afterEach(() => {
    process.chdir(savedCwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  for (const [argv, env, yaml, source] of [
    [['--env-path=./conn.env'], {}, undefined, '--env-path'],
    [['--env=./conn.env'], {}, undefined, '--env'],
    [[], { MCP_ENV_PATH: './conn.env' }, undefined, 'MCP_ENV_PATH'],
    [[], {}, { 'env-path': './conn.env' }, 'env-path (config file)'],
    [[], {}, { env: './conn.env' }, 'env (config file)'],
    // --env with --env-path is refused (D26 D3): contradictoryDestination.test.ts
  ] as const) {
    it(format('%j %j %j → %s', argv, env, yaml, source), () => {
      process.argv = ['node', 'server', ...argv];
      Object.assign(process.env, env);
      const parsed = parse(yaml);
      assert.equal(parsed.envFile, path.resolve(dir, 'conn.env'));
      assert.equal(parsed.envFileSource, source);
    });
  }

  for (const [argv, env, yaml] of [[[], {}, undefined]] as const) {
    it(
      format(
        "the working directory's .env is never read (%j %j %j)",
        argv,
        env,
        yaml,
      ),
      () => {
        fs.writeFileSync(
          path.join(dir, '.env'),
          'SAP_URL=https://x.example.test\n',
        );
        process.argv = ['node', 'server', ...argv];
        Object.assign(process.env, env);
        const parsed = parse(yaml);
        assert.equal(parsed.envFile, undefined);
        assert.equal(parsed.envFileSource, undefined);
      },
    );
  }

  it('a relative --env-path still resolves against the working directory', () => {
    fs.writeFileSync(
      path.join(dir, '.env'),
      'SAP_URL=https://x.example.test\n',
    );
    process.argv = ['node', 'server', '--env-path=./.env'];
    assert.equal(parse().envFile, path.resolve(dir, '.env'));
  });

  it('no env file → no source', () => {
    assert.equal(parse().envFileSource, undefined);
  });

  it('reaches CoreConfig through the reader', () => {
    process.argv = ['node', 'server', '--env-path=./conn.env'];
    assert.equal(parse().envFileSource, '--env-path');
  });
});
