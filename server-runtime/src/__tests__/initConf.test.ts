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
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, describe, it } from 'node:test';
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
  confStartCommand,
  initConfText,
  type LauncherEdges,
  loadYamlConfig,
  ParameterRefusal,
  type ParameterTable,
  parametersTemplate,
  readAccessRestrictions,
  readActionLists,
  readConfigFile,
  readRfcAllow,
  readStartupConfig,
  validateYamlConfig,
  type YamlConfig,
} from '@mcp-abap-adt/lib/config';
import {
  actionCatalogue,
  compactToolSetsOf,
  coreToolSets,
  familyNames,
  servableTools,
  type ToolSets,
} from '@mcp-abap-adt/lib/tool-set';
import { load } from 'js-yaml';
import { COMPACT_GROUPS } from '../../../src/__tests__/helpers/compactGroups';
import { NARROWINGS } from '../../../src/lib/access/narrowing';
import { httpParameters, readHttpConfig } from '../http/config/httpParameters';
import {
  answerInitConf,
  confTemplate,
  confText,
  libraryForConf,
} from '../initConf';
import { coreParameters, readCoreConfig } from '../stdio/config/coreParameters';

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

function textOf(binary: (typeof BINARIES)[number], folder?: string): string {
  return initConfText({
    table: binary.table,
    version: '0.0.0',
    written: { by: 'init-conf', name: 'dev', folder },
    catalogue: actionCatalogue(binary.tools, binary.table.served),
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
        const catalogue = actionCatalogue(binary.tools, binary.table.served);
        for (const each of catalogue) {
          const words = entries.get(each.text);
          assert.ok(words !== undefined, `${each.text} is listed`);
          assert.equal(words.startsWith('(w) '), each.writes, each.text);
        }
        const names = new Set(catalogue.map((each) => each.text));
        const servable = servableTools(binary.tools, binary.table.served);
        for (const [tool, narrowing] of NARROWINGS) {
          if (!names.has(tool)) continue;
          // A tool whose values are its launch's (HandlerSession, by
          // transport) lists those this binary serves.
          const definition = servable.find((each) => each.name === tool);
          const served =
            definition === undefined
              ? undefined
              : narrowing.servedBy?.(definition);
          const offered = (value: string) =>
            served === undefined || served.includes(value);
          for (const variant of ['onprem', 'cloud'] as const) {
            for (const value of narrowing.values(variant).filter(offered)) {
              assert.ok(names.has(`${tool}.${value}`), `${tool}.${value}`);
            }
          }
          for (const action of (narrowing.actions ?? []).filter(offered)) {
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
          // Over RFC: the stdio binaries only.
          assert.equal(
            text.includes(`- ${module.name}  # `),
            binary.table.served === 'stdio',
            module.name,
          );
        }
        for (const table of tables) {
          assert.ok(text.includes(`- ${table}  # `), table);
        }
        for (const script of library) {
          if (script.tables.length > 0) {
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
        // The HTTP binaries reach no RFC destination: no rfc section.
        assert.equal(
          (readRfcAllow(yaml)?.length ?? 0) > 0,
          binary.table.served === 'stdio',
        );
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
      compact.find((each) => each.text === 'HandlerWrite.delete')?.writes,
      true,
    );
    assert.equal(
      compact.find((each) => each.text === 'HandlerRead')?.writes,
      false,
    );
  });

  it('marks a function module its script declares writing (w), and an optional one as such', () => {
    const text = initConfText({
      table: BINARIES[0]?.table ?? coreParameters(coreToolSets),
      version: '0.0.0',
      written: { by: 'init-conf', name: 'dev' },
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

  it('writes conf/<name>.yaml in the folder of the stores, says how to start with it, the folder named, exit 0', () => {
    const done = run(['--init-conf', 'dev', '--auth-broker-path', folder]);
    const file = join(folder, 'conf', 'dev.yaml');
    const start = `mcp-abap-adt --conf @dev --auth-broker-path ${folder}`;
    assert.deepEqual(done, {
      answered: true,
      exits: [0],
      lines: [
        `[MCP-CONFIG] Wrote ${file}: uncomment what you need, then start: ${start}`,
      ],
    });
    const text = readFileSync(file, 'utf8');
    assert.equal(text, textOf(core, folder));
    assert.ok(
      text.includes(`\n## Start: ${start}\n`),
      'the start line names the folder',
    );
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

/** The explanation lines of `text` joined into one text: what a person reads beside the settings. */
function explained(text: string): string {
  return text
    .split('\n')
    .flatMap((line) => {
      if (!line.startsWith('# ')) return [];
      const body = line.slice(2).trimStart();
      return body.startsWith('# ') ? [body.slice(2)] : [];
    })
    .join(' ');
}

/** `text` with its runs of spaces made one. */
function oneSpaced(text: string): string {
  return text
    .split(' ')
    .filter((word) => word.length > 0)
    .join(' ');
}

describe('the --init-conf file says what each key does, whole', () => {
  for (const binary of BINARIES) {
    it(`${binary.name}: every row's whole help, its rules and defaults, reaches the file`, () => {
      const notes = oneSpaced(explained(textOf(binary)));
      for (const row of binary.table.rows) {
        if (row.yaml === undefined) continue;
        const help = oneSpaced(row.help.trim());
        const body = help.endsWith('.') ? help.slice(0, -1) : help;
        assert.ok(notes.includes(body), `${row.yaml}: ${body}`);
      }
    });
  }

  it('the defaults and rules the first sentence used to cut are there', () => {
    const first = BINARIES[0];
    assert.ok(first);
    const core = oneSpaced(explained(textOf(first)));
    for (const words of [
      'Not given: tiny',
      'Default: off — the start logs on and exits 1 when it fails',
      'Refused without --deferred-logon',
      'rfc needs the SAP NW RFC SDK',
      'Excludes --browser-program',
      'Excludes --mcp and --env-path',
    ]) {
      assert.ok(core.includes(words), words);
    }
  });
});

describe('the --init-conf file and the destination', () => {
  const [core, http, compact, compactHttp] = BINARIES;
  assert.ok(core && http && compact && compactHttp);

  it('stdio: one start serves one destination, and mcp says so', () => {
    for (const binary of [core, compact]) {
      const text = textOf(binary);
      assert.ok(
        text.includes(
          '## One start serves one destination: mcp, or the env file (env or env-path), never',
        ),
      );
      assert.ok(
        text.includes(
          '## both. For several systems: one config and one process each.',
        ),
      );
      assert.ok(!text.includes('Default destination name'));
      assert.ok(
        oneSpaced(explained(text)).includes(
          'One start serves one destination: --mcp, or the env file (--env or --env-path), never both',
        ),
      );
    }
  });

  it('stdio: sysnr and client say to quote them, for YAML reads digits as a number', () => {
    const words = oneSpaced(explained(textOf(core)));
    for (const quoted of ['("00")', '("001")']) {
      assert.ok(
        words.includes(
          `In YAML quote it ${quoted}: unquoted, YAML reads digits as a number and drops their leading zeros`,
        ),
        quoted,
      );
    }
  });

  it('HTTP: the system comes with each request, from the x-sap-* headers; nothing of sessions', () => {
    for (const binary of [http, compactHttp]) {
      const text = textOf(binary);
      assert.ok(
        text.includes(
          '## The SAP system comes with each request, in its x-sap-* headers: x-sap-url, and',
        ),
      );
      assert.ok(
        text.includes(
          "## ---- connection: the kind of SAP system; the system itself comes with each request's x-sap-* headers ----",
        ),
      );
      assert.ok(!text.includes('sessions/'), 'no word of sessions');
    }
  });
});

describe('the --init-conf file names only what its binary serves', () => {
  const [core, http, compact, compactHttp] = BINARIES;
  assert.ok(core && http && compact && compactHttp);

  it('the core files name no compact tool in the restrictions note; the compact files name theirs', () => {
    // The note under `restrictions:`, before its first key.
    const noteOf = (text: string) => {
      const at = text.indexOf('\n# restrictions:\n');
      const end = text.indexOf(
        '\n#   # ',
        text.indexOf('Prefix*, * and Tool.prefix*', at),
      );
      return oneSpaced(explained(text.slice(at, end)));
    };
    for (const binary of [core, http]) {
      const note = noteOf(textOf(binary));
      assert.ok(note.includes('Prefix*, * and Tool.prefix*.'), binary.name);
      assert.ok(!note.includes('ADT code'), binary.name);
      assert.ok(!note.includes('Handler'), binary.name);
    }
    for (const binary of [compact, compactHttp]) {
      assert.ok(
        oneSpaced(explained(textOf(binary))).includes(
          'HandlerRead and HandlerWrite also take a value by its ADT code',
        ),
        binary.name,
      );
    }
  });

  it("the own-profile example is a tool of the binary's family that changes nothing, and is stated as a setting", () => {
    for (const binary of BINARIES) {
      const yaml = load(stated(textOf(binary))) as YamlConfig;
      const profiles = yaml.profiles;
      assert.ok(
        profiles !== null &&
          typeof profiles === 'object' &&
          !Array.isArray(profiles),
      );
      const mine = profiles['my-profile'];
      assert.ok(
        mine !== null && typeof mine === 'object' && !Array.isArray(mine),
        binary.name,
      );
      const entries = mine['allow-actions'];
      assert.ok(Array.isArray(entries) && entries.length === 1, binary.name);
      const entry = String(entries[0]);
      const listed = actionCatalogue(binary.tools, binary.table.served).find(
        (each) => each.text === entry,
      );
      assert.equal(listed?.writes, false, `${binary.name}: ${entry}`);
    }
  });

  it('compact: every allow-actions entry names one of the compact groups, no old name (T24)', () => {
    for (const binary of [compact, compactHttp]) {
      // The entries the file lists (each is listed: the test above).
      const tools = actionCatalogue(binary.tools, binary.table.served).map(
        ({ text }) => {
          const dot = text.indexOf('.');
          return dot === -1 ? text : text.slice(0, dot);
        },
      );
      assert.ok(tools.length > 0, binary.name);
      const groups: readonly string[] = COMPACT_GROUPS;
      assert.deepEqual(
        [...new Set(tools.filter((tool) => !groups.includes(tool)))],
        [],
        binary.name,
      );
    }
  });

  it('HTTP: lists no tool only stdio serves', () => {
    for (const binary of [http, compactHttp]) {
      const text = textOf(binary);
      assert.ok(!text.includes('LeftoverSession'), binary.name);
    }
    assert.ok(textOf(core).includes('- ListLeftoverSessions  # '));
  });

  it('marks a tool served on some systems only, as its definition says', () => {
    assert.ok(
      textOf(core).includes('(cloud only)'),
      'a cloud-only tool is marked',
    );
    const gitErrorLog = actionCatalogue(coreToolSets).find(
      (each) => each.text === 'GetAbapGitErrorLog',
    );
    assert.ok(gitErrorLog?.words.endsWith(' (cloud only)'));
  });

  it('allow-actions says a (w) entry does nothing under set: ro, the default', () => {
    for (const binary of BINARIES) {
      assert.ok(
        oneSpaced(explained(textOf(binary))).includes(
          'Under set: ro (the default) an entry marked (w) matches nothing',
        ),
        binary.name,
      );
    }
  });
});

describe('the --init-conf file: the HTTP endpoint, the JSON answers, RFC', () => {
  const [, http, , compactHttp] = BINARIES;
  assert.ok(http && compactHttp);

  it('writes http.path with its default, and http.json-response with its true default', () => {
    for (const binary of [http, compactHttp]) {
      const text = textOf(binary);
      assert.ok(text.includes('\n#   path: /mcp/stream/http\n'), binary.name);
      assert.ok(text.includes('\n#   json-response: true\n'), binary.name);
      assert.ok(
        oneSpaced(explained(text)).includes(
          'Answer each request with one JSON response (true, the default); false answers with an SSE stream',
        ),
      );
    }
  });

  it('http.path is read like every HTTP key: CLI over environment over file; the default is the endpoint', () => {
    const yaml: YamlConfig = { http: { path: '/from-file' } };
    assert.equal(readHttpConfig([], {}, null).httpPath, '/mcp/stream/http');
    assert.equal(readHttpConfig([], {}, yaml).httpPath, '/from-file');
    assert.equal(
      readHttpConfig([], { MCP_HTTP_PATH: '/from-env' }, yaml).httpPath,
      '/from-env',
    );
    assert.equal(
      readHttpConfig(['--path=/from-cli'], { MCP_HTTP_PATH: '/from-env' }, yaml)
        .httpPath,
      '/from-cli',
    );
    assert.equal(readHttpConfig([], {}, null).httpJsonResponse, true);
    assert.equal(
      readHttpConfig([], {}, { http: { 'json-response': false } })
        .httpJsonResponse,
      false,
    );
  });

  it('HTTP: no rfc section is written, and an rfc key is refused naming the binary that serves it', () => {
    for (const binary of [http, compactHttp]) {
      assert.ok(!textOf(binary).includes('\n# rfc:'), binary.name);
      assert.deepEqual(
        validateYamlConfig(binary.table, { rfc: { allow: ['RFC_READ_TEXT'] } })
          .errors,
        [
          'rfc (config file): function modules are called over RFC only by the stdio binaries (`mcp-abap-adt`, `mcp-abap-adt-compact`) on an RFC destination; the HTTP binaries connect over HTTP from the `x-sap-*` headers, so no script of theirs reaches RFC',
        ],
      );
    }
  });
});

describe('the --init-conf file: resources, operator scripts, the environment', () => {
  it('resources.dir and resources.script-dir are keys of every binary, read CLI over environment over file', () => {
    const yaml: YamlConfig = {
      resources: { dir: '/file/res', 'script-dir': '/file/scripts' },
    };
    for (const read of [readCoreConfig, readHttpConfig]) {
      const fromFile = read([], {}, yaml);
      assert.equal(fromFile.resourceDir, '/file/res');
      assert.equal(fromFile.resourceDirSource, 'resources.dir (config file)');
      assert.equal(fromFile.scriptDir, '/file/scripts');
      const env = {
        MCP_RESOURCE_DIR: '/env/res',
        MCP_SCRIPT_DIR: '/env/scripts',
      };
      const fromEnv = read([], env, yaml);
      assert.equal(fromEnv.resourceDir, '/env/res');
      assert.equal(fromEnv.scriptDir, '/env/scripts');
      const fromCli = read(
        ['--resource-dir=/cli/res', '--script-dir=/cli/scripts'],
        env,
        yaml,
      );
      assert.equal(fromCli.resourceDir, '/cli/res');
      assert.equal(fromCli.resourceDirSource, '--resource-dir');
      assert.equal(fromCli.scriptDir, '/cli/scripts');
    }
    for (const binary of BINARIES) {
      const text = textOf(binary);
      assert.ok(text.includes('\n#   dir:\n'), binary.name);
      assert.ok(text.includes('\n#   script-dir:\n'), binary.name);
    }
  });

  it('names the debug and log switches as environment only, one line each; RFC and the broker on stdio only', () => {
    const [core, http] = BINARIES;
    assert.ok(core && http);
    const stdioText = textOf(core);
    const httpText = textOf(http);
    for (const text of [stdioText, httpText]) {
      assert.ok(
        text.includes(
          '\n## ---- environment only: debug and log switches, read from the environment, no key here ----\n',
        ),
      );
      for (const name of [
        'DEBUG_HTTP_WIRE',
        'DEBUG_HTTP_BODY_CHARS',
        'DEBUG_CONNECTORS',
        'DEBUG_CONNECTION_MANAGER',
        'HANDLER_LOG_SILENT',
      ]) {
        assert.ok(text.includes(`\n##   ${name}: `), name);
      }
    }
    for (const name of [
      'DEBUG_RFC_WIRE',
      'DEBUG_RFC_BODY_CHARS',
      'DEBUG_AUTH_LOG',
    ]) {
      assert.ok(stdioText.includes(`\n##   ${name}: `), name);
      assert.ok(!httpText.includes(`##   ${name}: `), name);
    }
  });
});

describe('--init-conf: the folder, and what an HTTP binary refuses', () => {
  const root = mkdtempSync(join(tmpdir(), 'init-conf-folder-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  const saved = process.env;
  afterEach(() => {
    process.env = saved;
  });

  function answer(
    binary: (typeof BINARIES)[number],
    argv: readonly string[],
  ): { readonly exits: readonly number[]; readonly lines: readonly string[] } {
    const exits: number[] = [];
    const lines: string[] = [];
    answerInitConf(
      {
        argv,
        stdout: (line) => lines.push(`stdout: ${line}`),
        stderr: (line) => lines.push(line),
        exit: (code) => exits.push(code),
        processLike: Object.assign(new EventEmitter(), {
          stdin: new EventEmitter(),
          stdout: new EventEmitter(),
        }),
      },
      { table: binary.table, version: '0.0.0', toolSet: binary.tools },
    );
    return { exits, lines };
  }

  it('HTTP: --auth-broker-path is refused, never ignored in silence; nothing is written', () => {
    const [, http] = BINARIES;
    assert.ok(http);
    const folder = join(root, 'refused');
    // Were the argument ignored, the file would go here, never to the user's folder.
    const fallback = join(root, 'fallback');
    process.env = { ...saved, AUTH_BROKER_PATH: fallback };
    const done = answer(http, [
      '--init-conf',
      'dev',
      '--auth-broker-path',
      folder,
    ]);
    assert.deepEqual(done, {
      exits: [1],
      lines: [
        '[MCP] --auth-broker-path: destinations and logins are served only by `mcp-abap-adt` (stdio); send `x-sap-*` headers',
      ],
    });
    assert.ok(!existsSync(folder));
    assert.ok(!existsSync(fallback));
  });

  it('HTTP: a folder from AUTH_BROKER_PATH is named in the start line by the environment', () => {
    const [, http] = BINARIES;
    assert.ok(http);
    const folder = join(root, 'by-env');
    process.env = { ...saved, AUTH_BROKER_PATH: folder };
    const done = answer(http, ['--init-conf', 'dev']);
    assert.deepEqual(done.exits, [0]);
    const start = `mcp-abap-adt-http --conf @dev, with AUTH_BROKER_PATH=${folder} in the environment`;
    assert.ok(
      readFileSync(join(folder, 'conf', 'dev.yaml'), 'utf8').includes(
        `\n## Start: ${start}\n`,
      ),
    );
    assert.deepEqual(done.lines, [
      `[MCP-CONFIG] Wrote ${join(folder, 'conf', 'dev.yaml')}: uncomment what you need, then start: ${start}`,
    ]);
  });

  it('the platform folder: the start line names no folder', () => {
    // Not written: the platform folder is the user's own.
    const [core, http] = BINARIES;
    assert.ok(core && http);
    for (const binary of [core, http]) {
      assert.equal(
        confStartCommand(binary.table, { by: 'init-conf', name: 'plain' }),
        `${binary.name} --conf @plain`,
      );
    }
    assert.ok(textOf(core).includes('\n## Start: mcp-abap-adt --conf @dev\n'));
  });
});

describe('--conf <path where no file is> writes the --init-conf file', () => {
  const root = mkdtempSync(join(tmpdir(), 'init-conf-template-'));
  after(() => rmSync(root, { recursive: true, force: true }));

  for (const binary of BINARIES) {
    it(`${binary.name}: the same text, for that path`, () => {
      const file = join(root, `${binary.name}.yaml`);
      const answer = {
        table: binary.table,
        version: '0.0.0',
        toolSet: binary.tools,
      };
      const lines: string[] = [];
      const exits: number[] = [];
      const read = readStartupConfig(
        binary.table,
        ['--conf', file],
        {},
        {
          stderr: (line) => lines.push(line),
          exit: (code) => exits.push(code),
        },
        () => 'read',
        undefined,
        undefined,
        confTemplate(answer),
      );
      assert.equal(read, undefined);
      assert.deepEqual(exits, [0]);
      const text = readFileSync(file, 'utf8');
      assert.equal(text, confText(answer, { by: 'conf', path: file }));
      assert.ok(text.includes(`\n## Start: ${binary.name} --conf ${file}\n`));
      assert.ok(text.includes('# restrictions:'), 'the catalogue is in it');
      assert.deepEqual(loadYamlConfig(binary.table, file), {});
    });
  }
});

describe('the --init-conf file: two edge cases of the writer', () => {
  it('a start line pastes for a POSIX shell: a folder with a space, $, " or \' is quoted', () => {
    const [core] = BINARIES;
    assert.ok(core);
    const at = (folder: string) =>
      confStartCommand(core.table, { by: 'init-conf', name: 'dev', folder });
    assert.equal(
      at('/srv/stores'),
      'mcp-abap-adt --conf @dev --auth-broker-path /srv/stores',
    );
    assert.equal(
      at('/srv/my stores'),
      "mcp-abap-adt --conf @dev --auth-broker-path '/srv/my stores'",
    );
    assert.equal(
      at('/srv/$HOME"x'),
      `mcp-abap-adt --conf @dev --auth-broker-path '/srv/$HOME"x'`,
    );
    assert.equal(
      at("/srv/it's"),
      `mcp-abap-adt --conf @dev --auth-broker-path '/srv/it'\\''s'`,
    );
  });

  it('with no catalogue, profiles is written bare: stated, it loads as no profile', () => {
    const [core] = BINARIES;
    assert.ok(core);
    const text = parametersTemplate(core.table, 'conf.yaml');
    assert.ok(text.includes('\n# profiles:\n'));
    assert.ok(!text.includes('my-profile'));
    const yaml = load(stated(text)) as YamlConfig;
    assert.equal(yaml.profiles, null);
    assert.deepEqual(validateYamlConfig(core.table, yaml).errors, []);
    assert.equal(readCoreConfig([], {}, yaml).profiles?.size ?? 0, 0);
  });
});
