/**
 * `--profile` / `MCP_PROFILE` / YAML `profile` and YAML `profiles` (named
 * tool profiles design, 2026-12-16): one row in every binary's table, read
 * CLI over environment over YAML; the config file's own profiles parsed in
 * their lists' grammar, a malformed one refused at startup naming its key,
 * and `profiles` itself never refused as an unknown key.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import {
  CORE_PARAMETERS,
  readCoreConfig,
} from '../../../../server-runtime/src/stdio/config/coreParameters';
import {
  ParameterRefusal,
  readCustomProfiles,
  validateYamlParameters,
} from '../../../lib/config';
import type { YamlConfig } from '../../../lib/config/yamlConfig';

type Reader = (
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null,
) => string | undefined;

const READERS: ReadonlyArray<readonly [string, Reader]> = [
  ['stdio', (argv, env, yaml) => readCoreConfig(argv, env, yaml).profile],
  [
    'Streamable HTTP',
    (argv, env, yaml) => readHttpConfig(argv, env, yaml).profile,
  ],
];

for (const [label, read] of READERS) {
  describe(`${label}: --profile`, () => {
    it('is absent when no form gives it', () => {
      assert.equal(read([], {}, null), undefined);
    });
    it('reads CLI over environment over YAML', () => {
      const yaml = { profile: 'from-yaml' };
      const env = { MCP_PROFILE: 'from-env' };
      assert.equal(read(['--profile=from-cli'], env, yaml), 'from-cli');
      assert.equal(read([], env, yaml), 'from-env');
      assert.equal(read([], {}, yaml), 'from-yaml');
    });
  });
}

describe('YAML profiles', () => {
  it('parses each list in its grammar', () => {
    const profiles = readCustomProfiles({
      profiles: {
        reads: {
          'allow-actions': ['GetProgram', 'HandlerGet.PROGRAM'],
          'deny-actions': 'Delete*',
          'script-only-actions': ['GetSqlQuery'],
        },
      },
    });
    const reads = profiles.get('reads');
    assert.ok(reads !== undefined);
    assert.deepEqual(
      reads.allowed.map((entry) => entry.text),
      ['GetProgram', 'HandlerGet.PROGRAM'],
    );
    assert.deepEqual(
      reads.denied.map((entry) => entry.text),
      ['Delete*'],
    );
    assert.deepEqual(
      reads.scriptOnly.map((entry) => entry.text),
      ['GetSqlQuery'],
    );
  });

  it('none given: none', () => {
    assert.equal(readCustomProfiles(null).size, 0);
    assert.equal(readCustomProfiles({}).size, 0);
  });

  it('refuses what it cannot serve, naming the key', () => {
    const refused = (yaml: YamlConfig, words: string) =>
      assert.throws(
        () => readCustomProfiles(yaml),
        (error: unknown) =>
          error instanceof ParameterRefusal && error.words.includes(words),
      );
    refused({ profiles: ['a'] }, 'Invalid profiles (config file)');
    refused({ profiles: { a: 'GetProgram' } }, 'Invalid profiles.a');
    refused(
      { profiles: { a: { allow: ['GetProgram'] } } },
      '"allow" is none of allow-actions',
    );
    refused(
      { profiles: { a: { 'allow-actions': ['Get*'] } } },
      'profiles.a.allow-actions (config file)',
    );
    refused(
      { profiles: { a: { 'script-only-actions': ['RunScript'] } } },
      'profiles.a.script-only-actions (config file)',
    );
  });

  it('is a key of every binary’s config file, its names never refused as unknown', () => {
    assert.deepEqual(
      validateYamlParameters(CORE_PARAMETERS, {
        profile: 'reads',
        profiles: { reads: { 'allow-actions': ['GetProgram'] } },
      }),
      [],
    );
    const errors = validateYamlParameters(CORE_PARAMETERS, {
      profiles: { reads: { allow: ['GetProgram'] } },
    });
    assert.equal(errors.length, 1, errors.join('\n'));
  });
});
