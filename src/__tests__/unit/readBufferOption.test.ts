/**
 * `--read-buffer` / `MCP_READ_BUFFER` / YAML `read-buffer.enabled` and
 * `--read-buffer-mb` / `MCP_READ_BUFFER_MB` / YAML `read-buffer.mb`: whether
 * an instance keeps the sources its partial reads fetched, and the megabytes
 * it keeps. On by default with 64; `false` turns it off; a bound beside an
 * off buffer is a startup refusal naming the forms.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HTTP_PARAMETERS } from '../../../server-runtime/src/http/config/httpParameters';
import { SSE_PARAMETERS } from '../../../server-runtime/src/sse/config/sseParameters';
import { CORE_PARAMETERS } from '../../../server-runtime/src/stdio/config/coreParameters';
import {
  ParameterRefusal,
  type ParameterTable,
  parametersTemplate,
  READ_BUFFER_MB_ROW,
  READ_BUFFER_ROW,
  readBufferSettings,
  readParameters,
  type YamlConfig,
} from '../../lib/config';

const TABLE: ParameterTable = {
  program: 'read-buffer',
  rows: [READ_BUFFER_ROW, READ_BUFFER_MB_ROW],
  removed: [],
};

const settings = (
  argv: string[],
  env: NodeJS.ProcessEnv = {},
  yaml: YamlConfig | null = null,
) =>
  readBufferSettings(
    TABLE,
    readParameters(TABLE, argv, env, yaml),
    argv,
    env,
    yaml,
  );

const refusal = (
  argv: string[],
  env: NodeJS.ProcessEnv = {},
  yaml: YamlConfig | null = null,
) => {
  try {
    settings(argv, env, yaml);
  } catch (error) {
    assert.ok(error instanceof ParameterRefusal);
    return error.words;
  }
  return assert.fail('not refused');
};

describe('the read buffer: on, with 64 megabytes, unless told otherwise', () => {
  it('not given: on, 64', () => {
    assert.deepEqual(settings([]), { maxMegabytes: 64 });
    assert.equal(READ_BUFFER_ROW.default, true);
    assert.equal(READ_BUFFER_MB_ROW.default, 64);
    assert.deepEqual(settings([], { MCP_READ_BUFFER: '' }), {
      maxMegabytes: 64,
    });
  });

  it('the bound is read from the CLI, the environment and YAML; the CLI beats the environment, which beats YAML', () => {
    const yaml = { 'read-buffer': { mb: 30 } };
    const env = { MCP_READ_BUFFER_MB: '20' };
    assert.deepEqual(settings(['--read-buffer-mb=10'], env, yaml), {
      maxMegabytes: 10,
    });
    assert.deepEqual(settings([], env, yaml), { maxMegabytes: 20 });
    assert.deepEqual(settings([], {}, yaml), { maxMegabytes: 30 });
  });

  it('the switch: CLI beats environment beats YAML', () => {
    const yaml = { 'read-buffer': { enabled: false } };
    assert.equal(settings([], {}, yaml), false);
    assert.deepEqual(settings([], { MCP_READ_BUFFER: 'true' }, yaml), {
      maxMegabytes: 64,
    });
    assert.equal(
      settings(['--read-buffer=false'], { MCP_READ_BUFFER: 'true' }, null),
      false,
    );
    assert.deepEqual(
      settings(['--read-buffer'], { MCP_READ_BUFFER: 'false' }, yaml),
      { maxMegabytes: 64 },
    );
  });

  it('false in each form turns it off', () => {
    assert.equal(settings(['--read-buffer=false']), false);
    assert.equal(settings([], { MCP_READ_BUFFER: 'false' }), false);
    assert.equal(
      settings([], {}, { 'read-buffer': { enabled: false } }),
      false,
    );
  });

  for (const value of ['0', '-1', '1.5', 'x']) {
    it(`"${value}" is refused naming the CLI form, the value not echoed`, () => {
      assert.equal(
        refusal([`--read-buffer-mb=${value}`]),
        'Invalid --read-buffer-mb: must be a whole number of megabytes from 1',
      );
    });
    it(`"${value}" in the environment names the variable`, () => {
      assert.equal(
        refusal([], { MCP_READ_BUFFER_MB: value }),
        'Invalid MCP_READ_BUFFER_MB: must be a whole number of megabytes from 1',
      );
    });
  }

  for (const value of [0, 1.5, true, 'x']) {
    it(`YAML ${JSON.stringify(value)} names the YAML key`, () => {
      assert.equal(
        refusal([], {}, { 'read-buffer': { mb: value } }),
        'Invalid read-buffer.mb (config file): must be a whole number of megabytes from 1',
      );
    });
  }

  it('a bound with the buffer off is refused, naming both forms as given', () => {
    assert.equal(
      refusal(['--read-buffer=false', '--read-buffer-mb=8']),
      '--read-buffer-mb is given while --read-buffer turns the read buffer off: give one of them',
    );
    assert.equal(
      refusal([], { MCP_READ_BUFFER: 'false', MCP_READ_BUFFER_MB: '8' }),
      'MCP_READ_BUFFER_MB is given while MCP_READ_BUFFER turns the read buffer off: give one of them',
    );
    assert.equal(
      refusal([], {}, { 'read-buffer': { enabled: false, mb: 8 } }),
      'read-buffer.mb (config file) is given while read-buffer.enabled (config file) turns the read buffer off: give one of them',
    );
    assert.equal(
      refusal(['--read-buffer-mb=8'], { MCP_READ_BUFFER: 'false' }),
      '--read-buffer-mb is given while MCP_READ_BUFFER turns the read buffer off: give one of them',
    );
  });

  it('an explicit true beside a bound is the bound, not a refusal', () => {
    assert.deepEqual(settings(['--read-buffer=true', '--read-buffer-mb=8']), {
      maxMegabytes: 8,
    });
    assert.deepEqual(
      settings([], { MCP_READ_BUFFER: 'true', MCP_READ_BUFFER_MB: '8' }),
      { maxMegabytes: 8 },
    );
    assert.deepEqual(
      settings([], {}, { 'read-buffer': { enabled: true, mb: 8 } }),
      { maxMegabytes: 8 },
    );
  });

  it('off and the bound in different sources are refused, naming each form', () => {
    assert.equal(
      refusal(['--read-buffer=false'], {}, { 'read-buffer': { mb: 8 } }),
      'read-buffer.mb (config file) is given while --read-buffer turns the read buffer off: give one of them',
    );
    assert.equal(
      refusal(
        [],
        { MCP_READ_BUFFER_MB: '8' },
        {
          'read-buffer': { enabled: false },
        },
      ),
      'MCP_READ_BUFFER_MB is given while read-buffer.enabled (config file) turns the read buffer off: give one of them',
    );
    assert.equal(
      refusal(['--read-buffer-mb=8'], { MCP_READ_BUFFER: 'false' }),
      '--read-buffer-mb is given while MCP_READ_BUFFER turns the read buffer off: give one of them',
    );
  });

  it('an empty bound counts as not given: the buffer off is not refused', () => {
    assert.equal(settings(['--read-buffer=false', '--read-buffer-mb=']), false);
    assert.equal(
      settings([], { MCP_READ_BUFFER: 'false', MCP_READ_BUFFER_MB: '' }),
      false,
    );
  });

  it('the limits: 1 is accepted, the largest safe integer is accepted, one above it is refused', () => {
    assert.deepEqual(settings(['--read-buffer-mb=1']), { maxMegabytes: 1 });
    assert.deepEqual(
      settings([`--read-buffer-mb=${Number.MAX_SAFE_INTEGER}`]),
      { maxMegabytes: Number.MAX_SAFE_INTEGER },
    );
    assert.equal(
      refusal([`--read-buffer-mb=${Number.MAX_SAFE_INTEGER + 2}`]),
      'Invalid --read-buffer-mb: must be a whole number of megabytes from 1',
    );
    assert.equal(
      refusal([], {}, { 'read-buffer': { mb: Number.MAX_SAFE_INTEGER + 2 } }),
      'Invalid read-buffer.mb (config file): must be a whole number of megabytes from 1',
    );
  });

  it('every binary reads both rows, and its YAML template carries both keys', () => {
    for (const table of [CORE_PARAMETERS, HTTP_PARAMETERS, SSE_PARAMETERS]) {
      assert.ok(table.rows.includes(READ_BUFFER_ROW));
      assert.ok(table.rows.includes(READ_BUFFER_MB_ROW));
      const template = parametersTemplate(table);
      assert.match(template, /read-buffer:/);
      assert.match(template, /enabled:/);
      assert.match(template, /mb:/);
    }
  });
});
