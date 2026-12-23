/**
 * `--init-conf <name>` and `--conf @<name>` (owner, 2026-12-22): a binary
 * writes its whole configuration, commented out, into
 * `<folder>/conf/<name>.yaml`, and a start reads it back by name.
 *
 * - The file as written states nothing: it parses to no key.
 * - It is complete: every row of the binary's table that has a config key,
 *   under a section; every tool, value and action of the family's catalogue;
 *   every function module and table the shipped scripts declare.
 * - Every line it comments out is a real setting: with every `# ` removed,
 *   the table accepts the file, the action lists name nothing unknown, and
 *   the RFC list and the restrictions read.
 * - It never overwrites; a name is letters, digits, - and _; `@<name>`
 *   reads it, anything else is a path as before.
 *
 * Runs in the unit suite: files in a temporary directory, nothing else
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  CONF_SECTIONS,
  confSectionOf,
  initConfText,
  type LauncherEdges,
  loadYamlConfig,
  ParameterRefusal,
  type ParameterTable,
  readAccessRestrictions,
  readActionLists,
  readConfigFile,
  readRfcAllow,
  validateYamlConfig,
  type YamlConfig,
} from '@mcp-abap-adt/lib/config';
import {
  actionCatalogue,
  compactToolSetsOf,
  coreToolSets,
  familyNames,
  type ToolSets,
} from '@mcp-abap-adt/lib/tool-set';
import { load } from 'js-yaml';
import { NARROWINGS } from '../../../src/lib/access/narrowing';
import { httpParameters } from '../http/config/httpParameters';
import { answerInitConf, libraryForConf } from '../initConf';
import { coreParameters } from '../stdio/config/coreParameters';

const compactToolSets: ToolSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

/** The four binaries: their tables over their families. */
const BINARIES: readonly {
  readonly name: string;
  readonly table: ParameterTable;
  readonly tools: ToolSets;
}[] = [
  {
    name: 'mcp-abap-adt',
    table: coreParameters(coreToolSets),
    tools: coreToolSets,
  },
  {
    name: 'mcp-abap-adt-http',
    table: httpParameters(coreToolSets),
    tools: coreToolSets,
  },
  {
    name: 'mcp-abap-adt-compact',
    table: coreParameters(compactToolSets, 'mcp-abap-adt-compact'),
    tools: compactToolSets,
  },
  {
    name: 'mcp-abap-adt-compact-http',
    table: httpParameters(compactToolSets, 'mcp-abap-adt-compact-http'),
    tools: compactToolSets,
  },
];

function textOf(binary: (typeof BINARIES)[number]): string {
  return initConfText({
    table: binary.table,
    version: '0.0.0',
    name: 'dev',
    catalogue: actionCatalogue(binary.tools),
    library: libraryForConf(),
  });
}

/** The file with every setting stated: `# ` removed before each line that has it. */
function stated(text: string): string {
  return text
    .split('\n')
    .map((line) => (line.startsWith('# ') ? line.slice(2) : line))
    .join('\n');
}

/** The setting and entry lines of `text`, as stated. */
function settingLines(text: string): readonly string[] {
  return text
    .split('\n')
    .filter(
      (line) => line.startsWith('# ') && !line.slice(2).trim().startsWith('#'),
    )
    .map((line) => line.slice(2));
}

describe('the config file --init-conf writes', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'init-conf-text-'));
  after(() => rmSync(scratch, { recursive: true, force: true }));
  for (const binary of BINARIES) {
    describe(binary.name, () => {
      const text = textOf(binary);

      it('states nothing as written: every line is a comment, and the binary loads it as no key', () => {
        const file = join(scratch, `${binary.name}.yaml`);
        writeFileSync(file, text);
        assert.deepEqual(loadYamlConfig(binary.table, file), {});
        for (const line of text.split('\n')) {
          assert.ok(line === '' || line.startsWith('#'), line);
        }
      });

      it('places every row that has a config key, and every mapping, under a section', () => {
        const settings = settingLines(text).map((line) => line.trim());
        for (const row of binary.table.rows) {
          if (row.yaml === undefined) continue;
          const segments = row.yaml.split('.');
          const top = segments[0] ?? '';
          assert.ok(
            CONF_SECTIONS.includes(confSectionOf(top) ?? ('other' as never)),
            `${row.yaml} has a section`,
          );
          const leaf = segments[segments.length - 1] ?? '';
          assert.ok(
            settings.some((line) => line.startsWith(`${leaf}:`)),
            `${row.yaml} is written`,
          );
        }
        for (const mapping of binary.table.mappings ?? []) {
          assert.ok(confSectionOf(mapping.yaml) !== undefined, mapping.yaml);
          assert.ok(settings.includes(`${mapping.yaml}:`), mapping.yaml);
        }
        assert.ok(!text.includes('## ---- other'), 'no key is left unplaced');
      });

      it('writes the answer threshold under script-runs, in the scripts section', () => {
        const heading = text.indexOf('## ---- scripts');
        assert.ok(heading >= 0, 'a scripts section');
        const next = text.indexOf('## ----', heading + 1);
        const section = text.slice(heading, next < 0 ? undefined : next);
        assert.equal(confSectionOf('script-runs'), 'scripts');
        assert.ok(section.includes('# script-runs:'), 'script-runs is there');
        assert.ok(
          section.includes('answer-max-kb:'),
          'answer-max-kb is under it',
        );
        assert.ok(!text.includes('\n# scripts:'), 'no top-level scripts key');
      });

      it('lists every tool, value and action of the family, (w) where it writes', () => {
        const entries = new Map(
          settingLines(text)
            .map((line) => line.trim())
            .filter((line) => line.startsWith('- '))
            .map((line) => {
              const hash = line.indexOf('  # ');
              return [line.slice(2, hash), line.slice(hash + 4)] as const;
            }),
        );
        const catalogue = actionCatalogue(binary.tools);
        for (const each of catalogue) {
          const words = entries.get(each.text);
          assert.ok(words !== undefined, `${each.text} is listed`);
          assert.equal(words.startsWith('(w) '), each.writes, each.text);
        }
        const names = new Set(catalogue.map((each) => each.text));
        for (const [tool, narrowing] of NARROWINGS) {
          if (!names.has(tool)) continue;
          for (const variant of ['onprem', 'cloud'] as const) {
            for (const value of narrowing.values(variant)) {
              assert.ok(names.has(`${tool}.${value}`), `${tool}.${value}`);
            }
          }
          for (const action of narrowing.actions ?? []) {
            assert.ok(names.has(`${tool}.${action}`), `${tool}.${action}`);
          }
        }
      });

      it('lists every function module and table the shipped scripts declare, under each script', () => {
        const library = libraryForConf();
        const modules = library.flatMap((script) => script.modules);
        const tables = library.flatMap((script) => script.tables);
        assert.ok(modules.length > 0 && tables.length > 0);
        for (const module of modules) {
          assert.ok(text.includes(`- ${module.name}  # `), module.name);
        }
        for (const table of tables) {
          assert.ok(text.includes(`- ${table}  # `), table);
        }
        for (const script of library) {
          if (script.modules.length > 0 || script.tables.length > 0) {
            assert.ok(text.includes(`# ${script.script}: `), script.script);
          }
        }
      });

      it('with every setting stated, the binary accepts it: the table, the action lists, the RFC list and the restrictions', () => {
        const yaml = load(stated(text)) as YamlConfig;
        assert.deepEqual(validateYamlConfig(binary.table, yaml).errors, []);
        const lists = readActionLists([], {}, yaml);
        assert.ok(lists.length > 0, 'the catalogue is a list');
        const names = familyNames(binary.tools);
        for (const list of lists) {
          assert.deepEqual(list.faults, [], list.form);
          assert.deepEqual(names.unmatched(list.entries), [], list.form);
        }
        assert.ok((readRfcAllow(yaml)?.length ?? 0) > 0);
        assert.ok(readAccessRestrictions([], {}, yaml).lists.allowedTables);
      });
    });
  }

  it('marks a tool by its own definition: a read tool bare, a write tool (w)', () => {
    const catalogue = actionCatalogue(coreToolSets);
    assert.equal(
      catalogue.find((each) => each.text === 'GetClass')?.writes,
      false,
    );
    assert.equal(
      catalogue.find((each) => each.text === 'CreateClass')?.writes,
      true,
    );
    const compact = actionCatalogue(compactToolSets);
    assert.equal(
      compact.find((each) => each.text === 'HandlerDelete.CLASS')?.writes,
      true,
    );
    assert.equal(
      compact.find((each) => each.text === 'HandlerGet')?.writes,
      false,
    );
  });

  it('marks a function module its script declares writing (w), and an optional one as such', () => {
    const text = initConfText({
      table: BINARIES[0]?.table ?? coreParameters(coreToolSets),
      version: '0.0.0',
      name: 'dev',
      catalogue: [],
      library: [
        {
          script: 'support/delete-jobs',
          purpose: 'Deletes background jobs.',
          modules: [
            { name: 'BAPI_XBP_JOB_DELETE', optional: false, writes: true },
            { name: 'RFC_READ_TEXT', optional: true, writes: false },
          ],
          tables: [],
        },
      ],
    });
    assert.ok(
      text.includes('#     # support/delete-jobs: Deletes background jobs.'),
    );
    assert.ok(
      text.includes('#     - BAPI_XBP_JOB_DELETE  # (w) the script needs it'),
    );
    assert.ok(
      text.includes(
        '#     - RFC_READ_TEXT  # optional: the script has another route',
      ),
    );
  });
});

describe('--init-conf <name> and --conf @<name>', () => {
  const folder = mkdtempSync(join(tmpdir(), 'init-conf-'));
  after(() => rmSync(folder, { recursive: true, force: true }));
  const core = BINARIES[0];
  assert.ok(core !== undefined);

  function run(argv: readonly string[]): {
    readonly answered: boolean;
    readonly exits: readonly number[];
    readonly lines: readonly string[];
  } {
    const exits: number[] = [];
    const lines: string[] = [];
    const edges: LauncherEdges = {
      argv,
      stdout: (line) => lines.push(`stdout: ${line}`),
      stderr: (line) => lines.push(line),
      exit: (code) => exits.push(code),
      processLike: Object.assign(new EventEmitter(), {
        stdin: new EventEmitter(),
        stdout: new EventEmitter(),
      }),
    };
    const answered = answerInitConf(edges, {
      table: core.table,
      version: '0.0.0',
      toolSet: core.tools,
    });
    return { answered, exits, lines };
  }

  it('writes conf/<name>.yaml in the folder of the stores, says how to start with it, exit 0', () => {
    const done = run(['--init-conf', 'dev', '--auth-broker-path', folder]);
    const file = join(folder, 'conf', 'dev.yaml');
    assert.deepEqual(done, {
      answered: true,
      exits: [0],
      lines: [
        `[MCP-CONFIG] Wrote ${file}: uncomment what you need, then start with --conf @dev`,
      ],
    });
    assert.equal(readFileSync(file, 'utf8'), textOf(core));
  });

  it('never overwrites: the name already there stops it, exit 1', () => {
    const file = join(folder, 'conf', 'kept.yaml');
    mkdirSync(join(folder, 'conf'), { recursive: true });
    writeFileSync(file, 'set: ro\n');
    const done = run([`--auth-broker-path=${folder}`, '--init-conf=kept']);
    assert.deepEqual(done.exits, [1]);
    assert.deepEqual(done.lines, [
      `[MCP] --init-conf kept: conf/kept.yaml exists in ${folder}: edit it, or choose another name`,
    ]);
    assert.equal(readFileSync(file, 'utf8'), 'set: ro\n');
  });

  it('refuses a name of other characters and a missing name; is not answered when not given', () => {
    for (const [argv, words] of [
      [
        ['--init-conf', 'a/b', '--auth-broker-path', folder],
        '[MCP] --init-conf a/b: a config name is letters, digits, - and _',
      ],
      [
        ['--init-conf', 'dev.yaml', '--auth-broker-path', folder],
        '[MCP] --init-conf dev.yaml: a config name is letters, digits, - and _',
      ],
      [['--init-conf'], '[MCP] --init-conf needs a value: --init-conf <name>'],
    ] as const) {
      const done = run(argv);
      assert.deepEqual(done.exits, [1], argv.join(' '));
      assert.deepEqual(done.lines, [words]);
    }
    assert.equal(run(['--conf', 'x.yaml']).answered, false);
  });

  it('--conf @<name> reads the config of the folder; a path is read as before', () => {
    mkdirSync(join(folder, 'conf'), { recursive: true });
    writeFileSync(join(folder, 'conf', 'named.yaml'), 'set: ro\n');
    const named = readConfigFile(
      core.table,
      ['--conf', '@named'],
      undefined,
      () => folder,
    );
    assert.ok(!named.template);
    assert.equal(named.configFile, join(folder, 'conf', 'named.yaml'));
    assert.deepEqual(named.yaml, { set: 'ro' });
    const pathFile = join(folder, 'plain.yaml');
    writeFileSync(pathFile, 'set: rw\n');
    const byPath = readConfigFile(
      core.table,
      ['--conf', pathFile],
      undefined,
      () => folder,
    );
    assert.ok(!byPath.template);
    assert.deepEqual(byPath.yaml, { set: 'rw' });
  });

  it('--conf @<name>: a name of other characters, a missing config, or no folder stops the start', () => {
    const words = (
      argv: readonly string[],
      folderOf?: () => string,
    ): string => {
      let refusal: ParameterRefusal | undefined;
      assert.throws(
        () => readConfigFile(core.table, argv, undefined, folderOf),
        (error: unknown) => {
          if (!(error instanceof ParameterRefusal)) return false;
          refusal = error;
          return true;
        },
      );
      return refusal?.words ?? '';
    };
    assert.equal(
      words(['--conf', '@a/b'], () => folder),
      '--conf @a/b: a config name is letters, digits, - and _',
    );
    assert.equal(
      words(['--conf', '@missing'], () => folder),
      `--conf @missing: there is no config missing in ${join(folder, 'conf')}: write it with --init-conf missing`,
    );
    assert.equal(
      words(['--conf', '@named']),
      "--conf @named: this start has no folder of configs; give the config file's path",
    );
  });
});
