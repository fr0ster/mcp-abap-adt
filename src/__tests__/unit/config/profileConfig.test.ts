/**
 * `--profile` / `MCP_PROFILE` / YAML `profile` and YAML `profiles` (named
 * tool profiles design, 2026-12-16): one row in every binary's table, read
 * CLI over environment over YAML; the config file's own profiles parsed in
 * the allow list's grammar, a malformed one refused at startup naming its key,
 * and `profiles` itself never refused as an unknown key.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  httpParameters,
  readHttpConfig,
} from '../../../../server-runtime/src/http/config/httpParameters';
import {
  CORE_PARAMETERS,
  readCoreConfig,
} from '../../../../server-runtime/src/stdio/config/coreParameters';
import {
  ParameterRefusal,
  readCustomProfiles,
  validateYamlConfig,
  validateYamlParameters,
} from '../../../lib/config';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { coreToolSets } from '../../../lib/toolSet';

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
  it('parses the list in its grammar', () => {
    const profiles = readCustomProfiles({
      profiles: {
        reads: {
          'allow-actions': ['GetProgram', 'HandlerRead.PROGRAM'],
        },
      },
    });
    const reads = profiles.get('reads');
    assert.ok(reads !== undefined);
    assert.deepEqual(
      reads.allowed.map((entry) => entry.text),
      ['GetProgram', 'HandlerRead.PROGRAM'],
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
      '"allow" is no key of a profile',
    );
    refused(
      { profiles: { a: { 'allow-actions': ['Get*'] } } },
      'profiles.a.allow-actions (config file)',
    );
    // A profile is the list of what it shows the model: what is denied, and
    // what scripts alone reach, is the restrictions'.
    refused(
      {
        profiles: {
          a: { 'allow-actions': ['GetProgram'], 'deny-actions': ['Delete*'] },
        },
      },
      '"deny-actions" is no key of a profile',
    );
    refused(
      { profiles: { a: { 'script-only-actions': ['GetSqlQuery'] } } },
      '"script-only-actions" is no key of a profile',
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
  });

  it('the published validator refuses a malformed entry of an action list, as in 26.5', () => {
    for (const list of [
      'deny-actions',
      'allow-actions',
      'script-only-actions',
    ]) {
      for (const table of [CORE_PARAMETERS, httpParameters(coreToolSets)]) {
        for (const value of [['Bad-Name'], [42], { a: 'b' }]) {
          const read = validateYamlConfig(table, {
            restrictions: { [list]: value },
          });
          assert.equal(read.valid, false, list);
          assert.equal(read.errors.length, 1);
          assert.ok(read.errors[0]?.includes(`restrictions.${list}`));
        }
        assert.deepEqual(
          validateYamlConfig(table, { restrictions: { [list]: ['GetClass'] } }),
          { valid: true, errors: [] },
        );
      }
    }
  });

  it('a fault of it is the start’s to tell, with the action lists’, not the file validation’s', () => {
    const yaml = {
      profiles: { reads: { allow: ['GetProgram'] } },
      restrictions: { 'deny-actions': ['Del*ete'] },
    };
    assert.deepEqual(
      validateYamlParameters(CORE_PARAMETERS, yaml, {
        actionListsAtStart: true,
      }),
      [],
    );
    for (const read of [readCoreConfig, readHttpConfig]) {
      assert.throws(
        () => read([], {}, yaml),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words.includes('"Del*ete"') &&
          error.words.includes('"allow" is no key of a profile'),
      );
    }
  });
});
