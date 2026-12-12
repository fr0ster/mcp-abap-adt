/**
 * The five access-restriction rows (spec §2): every row in each of its
 * three forms — CLI, environment, YAML — read CLI over environment over
 * YAML; an absent form restricts nothing; an empty entry, a stray separator,
 * a non-string YAML item and every malformed entry stop the start, named in
 * the form given; denied and allowed tables together stop it too.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type AccessRestrictions,
  parsePackageEntry,
  parseRequestEntry,
  parseTableEntry,
} from '../../../lib/access/accessLists';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import { SCRIPT_MODEL_CEILING } from '../../../lib/access/toolAccess';
import {
  ACCESS_RESTRICTION_ROWS,
  accessRestrictionRows,
  accessRestrictionsRemoved,
  DENY_ACTIONS_ROW,
  readAccessRestrictions,
  SCRIPT_ONLY_ACTIONS_ROW,
} from '../../../lib/config/accessRestrictions';
import {
  ParameterRefusal,
  validateYamlParameters,
} from '../../../lib/config/authParameters';
import type { JsonValue } from '../../../lib/json';
import { readAccessDocExamples } from '../../helpers/accessDocsExamples';

interface Row {
  readonly cli: string;
  readonly env: string;
  readonly yaml: string;
  /** Two valid entries. */
  readonly valid: readonly [string, string];
  /** Malformed entries of the row's grammar. */
  readonly malformed: readonly string[];
  /** The row's read value in `AccessRestrictions`, comparable. */
  readonly readOf: (read: AccessRestrictions) => unknown;
  /** What the row reads `entries` into. */
  readonly expected: (entries: readonly string[], name: string) => unknown;
}

const ROWS: readonly Row[] = [
  {
    cli: '--deny-actions',
    env: 'MCP_DENY_ACTIONS',
    yaml: 'deny-actions',
    valid: ['DeleteClass', 'HandlerBatch.end'],
    malformed: ['.CLASS', 'Handler-Get', 'Del*ete', '*.CLASS', 'A.B.C'],
    readOf: (read) =>
      read.deniedActions.length === 0 ? undefined : read.deniedActions,
    expected: (entries, name) =>
      entries.map((entry) => parseDeniedEntry(entry, name)),
  },
  {
    cli: '--allowed-packages',
    env: 'MCP_ALLOWED_PACKAGES',
    yaml: 'allowed-packages',
    valid: ['ZFOO', 'ZBAR/**'],
    malformed: ['Z*O', 'ZFOO**', 'Z*/**', '/**', 'ZF OO'],
    readOf: (read) => read.lists.allowedPackages,
    expected: (entries, name) =>
      entries.map((entry) => parsePackageEntry(entry, name)),
  },
  {
    cli: '--allowed-requests',
    env: 'MCP_ALLOWED_REQUESTS',
    yaml: 'allowed-requests',
    valid: ['A4HK900123', 'B4HK*'],
    malformed: ['A4HK/1', 'A*K'],
    readOf: (read) => read.lists.allowedRequests,
    expected: (entries, name) =>
      entries.map((entry) => parseRequestEntry(entry, name)),
  },
  {
    cli: '--denied-tables',
    env: 'MCP_DENIED_TABLES',
    yaml: 'denied-tables',
    valid: ['MARA', 'ZT*'],
    malformed: ['ZT/**', 'Z*T'],
    readOf: (read) => read.lists.deniedTables,
    expected: (entries, name) =>
      entries.map((entry) => parseTableEntry(entry, name)),
  },
  {
    cli: '--allowed-tables',
    env: 'MCP_ALLOWED_TABLES',
    yaml: 'allowed-tables',
    valid: ['MARA', 'ZT*'],
    malformed: ['ZT/**', 'Z*T'],
    readOf: (read) => read.lists.allowedTables,
    expected: (entries, name) =>
      entries.map((entry) => parseTableEntry(entry, name)),
  },
];

type Form = 'cli' | 'env' | 'yaml';
const FORMS: readonly Form[] = ['cli', 'env', 'yaml'];

/** The form's name as a refusal gives it. */
function nameOf(row: Row, form: Form): string {
  if (form === 'cli') return row.cli;
  if (form === 'env') return row.env;
  return `restrictions.${row.yaml} (config file)`;
}

/** Reads `value` given in `form` for `row`. */
function readIn(row: Row, form: Form, value: JsonValue): AccessRestrictions {
  if (form === 'cli') {
    return readAccessRestrictions([`${row.cli}=${String(value)}`], {}, null);
  }
  if (form === 'env') {
    return readAccessRestrictions([], { [row.env]: String(value) }, null);
  }
  return readAccessRestrictions(
    [],
    {},
    { restrictions: { [row.yaml]: value } },
  );
}

function refusesNaming(read: () => unknown, ...names: readonly string[]) {
  assert.throws(
    read,
    (error: unknown) =>
      error instanceof ParameterRefusal &&
      names.every((name) => error.words.includes(name)),
  );
}

for (const row of ROWS) {
  describe(row.cli, () => {
    for (const form of FORMS) {
      const name = nameOf(row, form);

      it(`reads two entries, trimmed (${form})`, () => {
        const value =
          form === 'yaml'
            ? [` ${row.valid[0]} `, row.valid[1]]
            : ` ${row.valid[0]} , ${row.valid[1]} `;
        assert.deepEqual(
          row.readOf(readIn(row, form, value)),
          row.expected(row.valid, name),
        );
      });

      if (form === 'yaml') {
        it('reads one YAML string as a list', () => {
          assert.deepEqual(
            row.readOf(readIn(row, form, `${row.valid[0]},${row.valid[1]}`)),
            row.expected(row.valid, name),
          );
        });
        it('refuses a non-string item, naming the row', () => {
          refusesNaming(() => readIn(row, form, [row.valid[0], 42]), name);
          refusesNaming(
            () => readIn(row, form, [{ entry: row.valid[0] }]),
            name,
          );
        });
        it('refuses an empty item', () => {
          refusesNaming(() => readIn(row, form, [row.valid[0], ' ']), name);
        });
        it('reads an empty sequence as absent', () => {
          assert.equal(row.readOf(readIn(row, form, [])), undefined);
        });
      } else {
        it(`refuses a stray separator (${form})`, () => {
          for (const value of [
            `${row.valid[0]},,${row.valid[1]}`,
            `${row.valid[0]},`,
            `,${row.valid[0]}`,
          ]) {
            refusesNaming(() => readIn(row, form, value), name);
          }
        });
        it(`reads an empty value as absent (${form})`, () => {
          assert.equal(row.readOf(readIn(row, form, '')), undefined);
        });
      }

      for (const malformed of row.malformed) {
        it(`refuses "${malformed}" (${form})`, () => {
          const value = form === 'yaml' ? [malformed] : malformed;
          refusesNaming(() => readIn(row, form, value), name, malformed);
        });
      }
    }

    it('is absent when no form gives it', () => {
      assert.equal(row.readOf(readAccessRestrictions([], {}, null)), undefined);
      assert.equal(
        row.readOf(readAccessRestrictions([], {}, { restrictions: {} })),
        undefined,
      );
    });

    it('reads CLI over env over YAML', () => {
      const [first, second] = row.valid;
      const yaml = { restrictions: { [row.yaml]: [second] } };
      assert.deepEqual(
        row.readOf(
          readAccessRestrictions(
            [`${row.cli}=${first}`],
            { [row.env]: second },
            yaml,
          ),
        ),
        row.expected([first], row.cli),
      );
      assert.deepEqual(
        row.readOf(readAccessRestrictions([], { [row.env]: first }, yaml)),
        row.expected([first], row.env),
      );
    });

    it('takes the CLI form with a separate value', () => {
      assert.deepEqual(
        row.readOf(readAccessRestrictions([row.cli, row.valid[0]], {}, null)),
        row.expected([row.valid[0]], row.cli),
      );
    });
  });
}

describe('the deny entries naming an ADT type code', () => {
  for (const code of [
    'HandlerActivate.CLAS/OC',
    'HandlerGet.DDLS/DF',
    'HandlerActivate.ENHO/XHH',
  ]) {
    it(`reads ${code} as one entry in every form`, () => {
      for (const read of [
        readAccessRestrictions([`--deny-actions=${code}`], {}, null),
        readAccessRestrictions([], { MCP_DENY_ACTIONS: code }, null),
        readAccessRestrictions(
          [],
          {},
          { restrictions: { 'deny-actions': [code] } },
        ),
      ]) {
        assert.equal(read.deniedActions.length, 1);
        assert.equal(read.deniedActions[0]?.text, code);
      }
    });
  }
});

describe('nothing configured', () => {
  it('reads no restriction', () => {
    assert.deepEqual(readAccessRestrictions([], {}, null), {
      deniedActions: [],
      lists: {},
    });
  });
});

describe('denied tables beside allowed tables', () => {
  it('stops the start, naming both forms', () => {
    refusesNaming(
      () =>
        readAccessRestrictions(
          ['--denied-tables=MARA', '--allowed-tables=ZT*'],
          {},
          null,
        ),
      '--denied-tables',
      '--allowed-tables',
    );
    refusesNaming(
      () =>
        readAccessRestrictions(
          [],
          { MCP_DENIED_TABLES: 'MARA' },
          { restrictions: { 'allowed-tables': ['ZT*'] } },
        ),
      'MCP_DENIED_TABLES',
      'restrictions.allowed-tables (config file)',
    );
  });
});

describe('--script-only-actions', () => {
  const entries = (name: string) => [
    parseScriptOnlyEntry('GetClass', name),
    parseScriptOnlyEntry('Get*', name),
  ];

  it('script-only from the CLI, env and YAML', () => {
    assert.deepEqual(
      readAccessRestrictions(['--script-only-actions=GetClass,Get*'], {}, null)
        .scriptOnlyActions,
      entries('--script-only-actions'),
    );
    assert.deepEqual(
      readAccessRestrictions(
        [],
        { MCP_SCRIPT_ONLY_ACTIONS: 'GetClass,Get*' },
        null,
      ).scriptOnlyActions,
      entries('MCP_SCRIPT_ONLY_ACTIONS'),
    );
    assert.deepEqual(
      readAccessRestrictions(
        [],
        {},
        { restrictions: { 'script-only-actions': ['GetClass', 'Get*'] } },
      ).scriptOnlyActions,
      entries('restrictions.script-only-actions (config file)'),
    );
  });

  it('script-only: CLI beats env beats YAML', () => {
    const yaml = { restrictions: { 'script-only-actions': ['GetTable'] } };
    const env = { MCP_SCRIPT_ONLY_ACTIONS: 'GetProgram' };
    assert.deepEqual(
      readAccessRestrictions(['--script-only-actions=GetClass'], env, yaml)
        .scriptOnlyActions,
      [parseScriptOnlyEntry('GetClass', '--script-only-actions')],
    );
    assert.deepEqual(readAccessRestrictions([], env, yaml).scriptOnlyActions, [
      parseScriptOnlyEntry('GetProgram', 'MCP_SCRIPT_ONLY_ACTIONS'),
    ]);
  });

  it('script-only absent when not given', () => {
    assert.equal(
      'scriptOnlyActions' in readAccessRestrictions([], {}, null),
      false,
    );
    assert.equal(
      'scriptOnlyActions' in
        readAccessRestrictions(
          [],
          {},
          { restrictions: { 'script-only-actions': [] } },
        ),
      false,
    );
  });

  it('a malformed script-only entry names its form', () => {
    refusesNaming(
      () =>
        readAccessRestrictions([], { MCP_SCRIPT_ONLY_ACTIONS: 'Get**' }, null),
      'MCP_SCRIPT_ONLY_ACTIONS',
    );
  });

  it('an exact RunScript stops the start', () => {
    refusesNaming(
      () =>
        readAccessRestrictions(['--script-only-actions=RunScript'], {}, null),
      '--script-only-actions',
      'hide them with --deny-actions',
    );
  });

  it('the refusal names the deny list in the form the entry came from', () => {
    refusesNaming(
      () =>
        readAccessRestrictions(
          [],
          { MCP_SCRIPT_ONLY_ACTIONS: 'RunScript' },
          null,
        ),
      'MCP_SCRIPT_ONLY_ACTIONS',
      'hide them with MCP_DENY_ACTIONS',
    );
    refusesNaming(
      () =>
        readAccessRestrictions(
          [],
          {},
          { restrictions: { 'script-only-actions': ['RunScript'] } },
        ),
      'restrictions.script-only-actions',
      'hide them with restrictions.deny-actions',
    );
  });

  it('the row follows the deny row', () => {
    assert.equal(
      ACCESS_RESTRICTION_ROWS.indexOf(SCRIPT_ONLY_ACTIONS_ROW),
      ACCESS_RESTRICTION_ROWS.indexOf(DENY_ACTIONS_ROW) + 1,
    );
  });
});

describe('a literal dotted YAML key `restrictions.script-only-actions`', () => {
  const tableOf = (ceiling: ReadonlySet<string> | undefined) => ({
    program: 'test',
    rows: accessRestrictionRows(ceiling),
    removed: accessRestrictionsRemoved(ceiling),
  });
  const literal = { 'restrictions.script-only-actions': [] };
  const unknown =
    'Config file key "restrictions.script-only-actions" is not a parameter of this binary';

  it('is refused under a model ceiling, not taken for the nested key nor skipped', () => {
    assert.ok(
      validateYamlParameters(tableOf(SCRIPT_MODEL_CEILING), literal).some(
        (error) => error.startsWith(unknown),
      ),
    );
  });

  it('is an unknown key without a ceiling, as before', () => {
    assert.ok(
      validateYamlParameters(tableOf(undefined), literal).some((error) =>
        error.startsWith(unknown),
      ),
    );
  });

  it('the nested key is still refused in its own words under a ceiling', () => {
    const errors = validateYamlParameters(tableOf(SCRIPT_MODEL_CEILING), {
      restrictions: { 'script-only-actions': [] },
    });
    assert.ok(
      errors.some((error) =>
        error.startsWith('restrictions.script-only-actions (config file): '),
      ),
      errors.join('\n'),
    );
    assert.equal(
      errors.some((error) => error.startsWith(unknown)),
      false,
    );
  });
});

describe('the examples of ACCESS_RESTRICTIONS.md', () => {
  const docs = readAccessDocExamples();

  it('every YAML example is read verbatim and carries script-only entries', () => {
    assert.ok(docs.examples.length > 0);
    for (const example of docs.examples) {
      const read = readAccessRestrictions([], {}, example.config);
      assert.ok(
        (read.scriptOnlyActions ?? []).length > 0,
        `no script-only entries in:\n${example.yaml}`,
      );
    }
  });

  it('the first example reads the same from the command line and the environment', () => {
    const first = docs.examples[0];
    if (first === undefined) throw new Error('no example');
    const fromYaml = readAccessRestrictions([], {}, first.config);
    const [cli, env] = docs.commandLine;
    assert.equal(docs.commandLine.length, 2);
    assert.ok(cli?.startsWith('--script-only-actions='));
    assert.ok(env?.startsWith('MCP_SCRIPT_ONLY_ACTIONS='));
    const fromCli = readAccessRestrictions([cli ?? ''], {}, null);
    const [name, value] = (env ?? '').split('=');
    const fromEnv = readAccessRestrictions([], { [name ?? '']: value }, null);
    const texts = (read: typeof fromYaml) =>
      read.scriptOnlyActions?.map((entry) => entry.text).join();
    assert.equal(texts(fromCli), texts(fromYaml));
    assert.equal(texts(fromEnv), texts(fromYaml));
  });
});
