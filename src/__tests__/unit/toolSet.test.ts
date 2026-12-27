/**
 * The tool-set contract: a launcher serves
 * the groups its `ToolSet` builds, and the binary fixes the set — no flag
 * chooses it.
 *
 * - the four sets, one per kind of binary: `fullToolSet` (core: readonly
 *   with system and search, high, debug, the leftover-session list and
 *   logoff, background runs, the debugger batch), `fullReadOnlyToolSet`
 *   (core-ro: readonly with system and search, the leftover-session list
 *   and logoff), `compactToolSetOf` (compact: both halves, the compact
 *   debugger, the compact leftover-session list and logoff, background
 *   runs, `HandlerBatch`) and `compactReadOnlyToolSetOf` (compact-ro: the
 *   read-only half, the leftover-session list and logoff, `HandlerBatch`);
 *   batch mode is the compact sets';
 * - no `-ro` set holds a write, debugger or background-run tool, and no
 *   set a resume tool (a stdio process is born on its one leftover session
 *   at its start); each write set holds every tool of its `-ro` set;
 * - the binaries duplicate no tool: the full sets carry no low tool and no
 *   compact one, the compact sets no high or low one (readonly alone may be
 *   in both);
 * - `--exposition` and YAML `exposition` are removed parameters of every
 *   set: each word stops the start with its own sentence, naming the binary
 *   of the binary's own transport that serves what it asked for.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  CompactReadOnlyHandlersGroup,
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { compactDebugEntries } from '../../lib/compact/debug/group';
import { CompactHandlersGroup } from '../../lib/compact/group';
import { compactScriptEntries } from '../../lib/compact/scriptRuns/group';
import {
  isWriteRead,
  WRITE_ACTIONS,
} from '../../lib/compact/write/definitions';
import {
  ParameterRefusal,
  refuseRemovedParameters,
} from '../../lib/config/index';
import type { YamlConfig } from '../../lib/config/yamlConfig';
import {
  AbapGitHandlersGroup,
  BackgroundRunHandlersGroup,
  DebugBatchHandlersGroup,
  DebugHandlersGroup,
  EnvelopeHandlersGroup,
  HighLevelHandlersGroup,
  LeftoverSessionHandlersGroup,
  ReadOnlyHandlersGroup,
  RuntimeRunHandlersGroup,
  ScriptRunHandlersGroup,
  SearchHandlersGroup,
  SystemHandlersGroup,
  UnitTestRunHandlersGroup,
} from '../../lib/handlers';
import type {
  HandlerContext,
  IHandlerGroup,
} from '../../lib/handlers/interfaces';
import {
  BINARIES,
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  compactToolSetsOf,
  coreToolSets,
  expositionGoneWords,
  fullReadOnlyToolSet,
  fullToolSet,
  LOW_SET_GONE,
  registryOf,
  type ServedTransport,
  type ToolSet,
  type ToolSets,
} from '../../lib/toolSet';
import { listedJson } from '../helpers/listedJson';
import { repositoryRoot } from '../helpers/repoRoot';

const context = {
  connection: undefined as never,
  logger: undefined,
} satisfies HandlerContext;

/** Each group's name and its tools, in order: what a server registers. */
function shape(groups: readonly IHandlerGroup[]) {
  return groups.map((group) => ({
    group: group.getName(),
    tools: group.getHandlers().map((entry) => entry.toolDefinition.name),
  }));
}

const namesOf = (groups: readonly IHandlerGroup[]) =>
  groups.flatMap((g) => g.getHandlers().map((e) => e.toolDefinition.name));

const toolsOf = (set: ToolSet, transport: ServedTransport = 'stdio') =>
  namesOf(set.groups(context, transport, { dataTools: false }));

const compact = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});
const compactRo = compactReadOnlyToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  run: compactRunEntries,
});

/** The four sets, by the kind of binary that serves them. */
const SETS: ReadonlyArray<readonly [string, ToolSet]> = [
  ['core', fullToolSet],
  ['core-ro', fullReadOnlyToolSet],
  ['compact', compact],
  ['compact-ro', compactRo],
];

/** The two families, as the binaries are handed them. */
const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});
const FAMILIES: ReadonlyArray<readonly ['core' | 'compact', ToolSets]> = [
  ['core', coreToolSets],
  ['compact', compactSets],
];

/** The help of the family whose set `kind` is. */
const helpOf = (kind: string, transport: ServedTransport): string =>
  (kind.startsWith('compact') ? compactSets : coreToolSets).toolsHelp(
    transport,
  );

describe('the four tool sets', () => {
  it('core: readonly (with system), background runs, high, debug, search, the leftover-session list and logoff, the debugger batch, the read envelopes, the script runs; no batch mode', () => {
    const overriding = [
      new HighLevelHandlersGroup(context),
      new DebugHandlersGroup(context),
    ];
    assert.deepStrictEqual(
      shape(fullToolSet.groups(context, 'stdio', { dataTools: false })),
      shape([
        new ReadOnlyHandlersGroup(context, new Set(namesOf(overriding))),
        new SystemHandlersGroup(context),
        new RuntimeRunHandlersGroup(context),
        new BackgroundRunHandlersGroup(context),
        ...overriding,
        new SearchHandlersGroup(context),
        new LeftoverSessionHandlersGroup(context),
        new DebugBatchHandlersGroup(context),
        new EnvelopeHandlersGroup(context),
        new AbapGitHandlersGroup(context),
        new ScriptRunHandlersGroup(context),
      ]),
    );
  });

  it('core-ro: readonly (with system), search, background runs, the read envelopes, the script runs, the leftover-session list and logoff, the class, program and unit-test runs, the debugger and its batch; no batch mode', () => {
    assert.deepStrictEqual(
      shape(fullReadOnlyToolSet.groups(context, 'stdio', { dataTools: false })),
      shape([
        // The memory snapshot reads are the debugger group's here.
        new ReadOnlyHandlersGroup(
          context,
          new Set(namesOf([new DebugHandlersGroup(context)])),
        ),
        new SystemHandlersGroup(context),
        new SearchHandlersGroup(context),
        new AbapGitHandlersGroup(context, 'reads'),
        new BackgroundRunHandlersGroup(context),
        new EnvelopeHandlersGroup(context),
        new ScriptRunHandlersGroup(context),
        new LeftoverSessionHandlersGroup(context),
        new RuntimeRunHandlersGroup(context),
        new UnitTestRunHandlersGroup(context),
        new DebugHandlersGroup(context),
        new DebugBatchHandlersGroup(context),
      ]),
    );
  });

  it('compact: both halves in one group, the debugger, the debugger batch, background runs, the script runs, the leftover-session list and logoff, HandlerBatch', () => {
    // A tool both halves serve (HandlerTest, HandlerProfile, HandlerWrite)
    // is joined into one.
    const both = namesOf([
      new CompactHandlersGroup(context, [
        compactReadOnlyEntries,
        compactModifyEntries,
      ]),
    ]);
    // The domain tools both halves serve but the data tool (HandlerGetData,
    // opt-in); the others have groups of their own (below) (2026-12-27).
    assert.deepStrictEqual([...both].sort(), [
      'HandlerFeed',
      'HandlerProfile',
      'HandlerRead',
      'HandlerSearch',
      'HandlerTest',
      'HandlerTransport',
      'HandlerWrite',
    ]);
    assert.deepStrictEqual(
      shape(compact.groups(context, 'stdio', { dataTools: false })),
      [
        { group: 'CompactHandlers', tools: both },
        { group: 'CompactDebugHandlers', tools: ['HandlerDebug'] },
        {
          group: 'CompactAbapGitHandlers',
          tools: ['HandlerAbapGit'],
        },
        { group: 'CompactScriptHandlers', tools: ['HandlerScript'] },
        { group: 'CompactBatchHandlers', tools: ['HandlerBatch'] },
        { group: 'CompactSessionHandlers', tools: ['HandlerSession'] },
      ],
    );
  });

  it('compact-ro: the reads with the runs, the debugger and its batch, background runs, the script runs, the leftover-session list and logoff, HandlerBatch', () => {
    const half = namesOf([new CompactReadOnlyHandlersGroup(context)]);
    // The domain tools that change nothing but the data tool (HandlerGetData,
    // opt-in); HandlerWrite there serves its reads alone (2026-12-27).
    assert.deepStrictEqual([...half].sort(), [
      'HandlerFeed',
      'HandlerProfile',
      'HandlerRead',
      'HandlerSearch',
      'HandlerTest',
      'HandlerWrite',
    ]);
    // The runs share the group, so HandlerTest's and HandlerProfile's halves join.
    assert.ok(half.includes('HandlerTest'));
    assert.deepStrictEqual(
      shape(compactRo.groups(context, 'stdio', { dataTools: false })),
      [
        {
          group: 'CompactReadOnlyHandlers',
          tools: [...half],
        },
        { group: 'CompactAbapGitHandlers', tools: ['HandlerAbapGit'] },
        { group: 'CompactScriptHandlers', tools: ['HandlerScript'] },
        { group: 'CompactBatchHandlers', tools: ['HandlerBatch'] },
        { group: 'CompactSessionHandlers', tools: ['HandlerSession'] },
        {
          group: 'CompactDebugHandlers',
          tools: compactDebugEntries().map((e) => e.toolDefinition.name),
        },
      ],
    );
  });

  it('a registry of a set lists the same tools', () => {
    for (const [, set] of SETS) {
      for (const transport of ['stdio', 'http'] as const) {
        assert.deepStrictEqual(
          namesOf(
            registryOf(set, transport, { dataTools: false }).getHandlerGroups(),
          ),
          toolsOf(set, transport),
        );
      }
    }
  });

  it('every set serves background runs (a -ro set those of its long reads), so every launcher creates a store', () => {
    assert.deepStrictEqual(
      SETS.map(([kind, set]) => [kind, set.kind, set.backgroundRuns]),
      [
        ['core', 'core', true],
        ['core-ro', 'core-ro', true],
        ['compact', 'compact', true],
        ['compact-ro', 'compact-ro', true],
      ],
    );
  });

  it('every set serves script runs, so every launcher creates an owner of them where the Node runs scripts', () => {
    assert.deepStrictEqual(
      SETS.map(([kind, set]) => [kind, set.scriptRuns]),
      [
        ['core', true],
        ['core-ro', true],
        ['compact', true],
        ['compact-ro', true],
      ],
    );
  });

  it('no set lists a tool twice', () => {
    for (const [kind, set] of SETS) {
      const names = toolsOf(set);
      assert.deepStrictEqual(
        {
          kind,
          twice: names.filter((n, i) => names.indexOf(n) !== i),
        },
        { kind, twice: [] },
      );
    }
  });
});

/**
 * The leftover-session tools are stdio's only (the owner): the
 * runtime files exist for stdio, where the process serves one user. An http
 * server holds many sessions of different users, so none of its
 * binaries — compact ones included — lists a leftover-session tool, and its
 * help names none. stdio keeps the list and the logoff on every set, and no
 * set serves a resume: a stdio process is born on the one leftover session
 * of its destination at its start, before any tool call.
 */
describe('the leftover-session tools are served on stdio only', () => {
  const LEFTOVER = [
    'ListLeftoverSessions',
    'ResumeLeftoverSession',
    'LogoffLeftoverSession',
    'HandlerSession.leftover_list',
    'HandlerSession.leftover_resume',
    'HandlerSession.leftover_logoff',
  ];
  // Compact's HandlerSession by its actions (spec R6): `Tool.action` each.
  const leftoverOf = (set: ToolSet, transport: ServedTransport) =>
    set
      .groups(context, transport, { dataTools: false })
      .flatMap((group) => group.getHandlers())
      .flatMap(({ toolDefinition: { name, members } }) =>
        name === 'HandlerSession'
          ? (members ?? []).map((member) => `${name}.${member}`)
          : [name],
      )
      .filter((n) => LEFTOVER.includes(n));

  it('stdio: each set keeps the list, a full set the logoff too, and no set a resume', () => {
    assert.deepStrictEqual(
      SETS.map(([kind, set]) => [kind, leftoverOf(set, 'stdio')]),
      [
        ['core', ['ListLeftoverSessions', 'LogoffLeftoverSession']],
        ['core-ro', ['ListLeftoverSessions', 'LogoffLeftoverSession']],
        [
          'compact',
          ['HandlerSession.leftover_list', 'HandlerSession.leftover_logoff'],
        ],
        [
          'compact-ro',
          ['HandlerSession.leftover_list', 'HandlerSession.leftover_logoff'],
        ],
      ],
    );
    for (const [kind, set] of SETS) {
      for (const transport of ['stdio', 'http'] as const) {
        assert.deepStrictEqual(
          {
            kind,
            transport,
            resume: toolsOf(set, transport).filter((n) =>
              n.toLowerCase().includes('resume'),
            ),
          },
          { kind, transport, resume: [] },
        );
      }
    }
  });

  for (const transport of ['http'] as const) {
    it(
      format(
        '%s: no set lists a leftover-session tool, and no help names one',
        transport,
      ),
      () => {
        for (const [kind, set] of SETS) {
          assert.deepStrictEqual(
            { kind, tools: leftoverOf(set, transport) },
            {
              kind,
              tools: [],
            },
          );
          assert.deepStrictEqual(
            {
              kind,
              named: helpOf(kind, transport).includes('leftover'),
            },
            { kind, named: false },
          );
          // The rest of the set is stdio's, unchanged; on http beside its
          // long-session tools, which are Streamable HTTP's.
          assert.deepStrictEqual(
            {
              kind,
              rest: toolsOf(set, transport).filter(
                (n) =>
                  n !== 'SessionOpen' &&
                  n !== 'SessionClose' &&
                  n !== 'HandlerSession',
              ),
            },
            {
              kind,
              rest: toolsOf(set, 'stdio').filter(
                (n) => !LEFTOVER.includes(n) && n !== 'HandlerSession',
              ),
            },
          );
        }
      },
    );
  }

  it('stdio: each help names the leftover sessions', () => {
    for (const [kind, set] of SETS) {
      assert.deepStrictEqual(
        {
          kind,
          named: helpOf(kind, 'stdio').includes('the leftover SAP sessions'),
        },
        { kind, named: true },
      );
    }
  });
});

/**
 * What a `-ro` set must not hold: every tool that writes (the high group,
 * the compact modify half) or works in a debug session (the debugger groups,
 * the memory snapshot reads aside: they read what the system holds, outside
 * any session, and core-ro serves them). Since 24.0.0
 * (D24, the owner) it serves the background-run tools: its long reads run
 * in the background, and only reads run there.
 */
describe('a -ro set holds no write, the debugger and the background-run tools; a write set holds its -ro set', () => {
  // A high tool the readonly group also defines reads (GetUnitTestResult,
  // the Get<Type> object reads): the high group's copy replaces it in core,
  // and it is no write.
  const readonlyNames = namesOf([new ReadOnlyHandlersGroup(context)]);
  // Running code is in the set ro.
  const unitTestRuns = namesOf([new UnitTestRunHandlersGroup(context)]);
  const compactRuns = compactRunEntries().map((e) => e.toolDefinition.name);
  const KINDS = {
    write: [
      ...namesOf([new HighLevelHandlersGroup(context)]).filter(
        (n) => !readonlyNames.includes(n) && !unitTestRuns.includes(n),
      ),
      ...compactModifyEntries()
        .map((e) => e.toolDefinition.name)
        .filter((n) => !compactRuns.includes(n)),
    ],
    debug: [
      ...namesOf([new DebugHandlersGroup(context)]).filter(
        (n) => !readonlyNames.includes(n),
      ),
      ...compactDebugEntries().map((e) => e.toolDefinition.name),
    ],
    background: [
      ...namesOf([new BackgroundRunHandlersGroup(context)]),
      ...compactScriptEntries('all').map((e) => e.toolDefinition.name),
    ],
  };

  it('knows tools of each kind, so the checks below are not vacuous', () => {
    assert.ok(KINDS.write.length > 9);
    assert.ok(KINDS.debug.length > 4);
    assert.equal(KINDS.background.length, 4);
  });

  for (const [kind, set] of [
    ['core-ro', fullReadOnlyToolSet],
    ['compact-ro', compactRo],
  ] as const) {
    it(format('%s holds no write, and its debugger', kind), () => {
      const names = toolsOf(set);
      assert.deepStrictEqual(
        {
          kind,
          // HandlerWrite under ro is its read half: checked by its actions.
          write: names.filter(
            (n) =>
              KINDS.write.includes(n) &&
              !(kind === 'compact-ro' && n === 'HandlerWrite'),
          ),
          debug: names.filter((n) => KINDS.debug.includes(n)).sort(),
        },
        {
          kind,
          write: [],
          // Whole: it changes a program's runtime, no persistent object.
          debug: KINDS.debug
            .filter((n) => n.startsWith('Handler') === (kind === 'compact-ro'))
            .sort(),
        },
      );
      if (kind === 'compact-ro') {
        const write = compactReadOnlyEntries().find(
          (entry) => entry.toolDefinition.name === 'HandlerWrite',
        );
        // The actions its schema takes, of HandlerWrite's every action.
        const action = write?.toolDefinition.inputSchema.shape.action;
        const actions = WRITE_ACTIONS.filter(
          (each) => action?.safeParse(each).success === true,
        );
        assert.ok(actions.length > 0);
        assert.deepStrictEqual(
          actions.filter((each) => !isWriteRead(each)),
          [],
        );
      }
    });
  }

  it('core-ro serves the memory snapshot reads', () => {
    const names = toolsOf(fullReadOnlyToolSet);
    for (const name of [
      'MemorySnapshotList',
      'MemorySnapshotGet',
      'MemorySnapshotDelta',
    ]) {
      assert.deepEqual([name, names.includes(name)], [name, true]);
    }
  });

  for (const [kind, set, get] of [
    ['core-ro', fullReadOnlyToolSet, 'GetBackgroundRun'],
    ['compact-ro', compactRo, 'HandlerScript'],
  ] as const) {
    it(
      format('%s serves the background-run tools of its long reads', kind),
      () => {
        const names = toolsOf(set);
        const own = KINDS.background.filter((n) =>
          get === 'GetBackgroundRun'
            ? !n.startsWith('Handler')
            : n.startsWith('Handler'),
        );
        assert.deepStrictEqual(
          { kind, missing: own.filter((n) => !names.includes(n)) },
          {
            kind,
            missing: [],
          },
        );
      },
    );
  }

  for (const [kind, set] of [
    ['core', fullToolSet],
    ['compact', compact],
  ] as const) {
    it(format('%s holds each kind of them', kind), () => {
      const names = toolsOf(set);
      for (const tools of Object.values(KINDS)) {
        assert.deepStrictEqual(
          { kind, any: names.some((n) => tools.includes(n)) },
          {
            kind,
            any: true,
          },
        );
      }
    });
  }

  // Writing needs reading: every tool of the -ro set is in the write set,
  // under the same name.
  for (const [kind, write, readOnly] of [
    ['core', fullToolSet, fullReadOnlyToolSet],
    ['compact', compact, compactRo],
  ] as const) {
    it(format('%s holds every tool of its -ro set', kind), () => {
      const names = toolsOf(write);
      const held = (n: string) => names.includes(n);
      assert.deepStrictEqual(
        {
          kind,
          missing: toolsOf(readOnly).filter((n) => !held(n)),
        },
        { kind, missing: [] },
      );
    });
  }
});

/**
 * The ATC tools read and run checks, and change no object: the
 * read-only object-oriented binaries serve them on every transport, as the
 * full ones do. No compact set has an ATC route.
 */
describe('the ATC tools', () => {
  const ATC = [
    'RunATC',
    'GetATCRunStatus',
    'GetATCFindings',
    'ListATCResults',
    'GetATCResult',
  ];
  const transports: ServedTransport[] = ['stdio', 'http'];

  for (const [kind, set] of [
    ['core', fullToolSet],
    ['core-ro', fullReadOnlyToolSet],
  ] as const) {
    it(format('%s serves all of them on every transport', kind), () => {
      for (const transport of transports) {
        const names = toolsOf(set, transport);
        assert.deepStrictEqual(
          {
            kind,
            transport,
            served: ATC.filter((n) => names.includes(n)),
          },
          { kind, transport, served: ATC },
        );
      }
    });
  }

  for (const [kind, set] of [
    ['compact', compact],
    ['compact-ro', compactRo],
  ] as const) {
    it(format('%s serves none of them', kind), () => {
      const names = toolsOf(set);
      assert.deepStrictEqual(
        { kind, served: ATC.filter((n) => names.includes(n)) },
        {
          kind,
          served: [],
        },
      );
    });
  }
});

/**
 * The run tools change the system (the code they run can change data), so
 * only the full set serves them, with `background` and its pointer to
 * GetBackgroundRun; a -ro set serves neither them nor the trace parameters
 * they schedule (the owner's decision: a read-only set changes nothing).
 */
describe('both sets serve the run tools', () => {
  const RUN_TOOLS = [
    'RuntimeCreateProfilerTraceParameters',
    'RuntimeRunClass',
    'RuntimeRunProgram',
  ];
  const runTools = (set: ToolSet) =>
    set
      .groups(context, 'stdio', { dataTools: false })
      .flatMap((g) => g.getHandlers())
      .filter((e) => RUN_TOOLS.includes(e.toolDefinition.name))
      .map((e) => ({
        name: e.toolDefinition.name,
        background: Object.hasOwn(
          listedJson(e.toolDefinition.inputSchema).properties ?? {},
          'background',
        ),
      }));

  for (const [kind, set] of [
    ['core', fullToolSet],
    ['core-ro', fullReadOnlyToolSet],
  ] as const) {
    it(`${kind}: all three, the two runs with background`, () => {
      assert.deepStrictEqual(runTools(set), [
        { name: 'RuntimeCreateProfilerTraceParameters', background: false },
        { name: 'RuntimeRunClass', background: true },
        { name: 'RuntimeRunProgram', background: true },
      ]);
    });
  }
});

/**
 * The binaries duplicate no tool (the owner): the full sets carry no
 * low tool — the fixed list of every tool the low set registered, the three
 * System `*Low` reads included — and no compact tool; the compact sets carry
 * none of the full set's high or low tools. Readonly alone may be in both.
 */
describe('the full and the compact binaries duplicate no tool', () => {
  const LOW_TOOLS = (
    JSON.parse(
      fs.readFileSync(
        path.join(repositoryRoot(__dirname), 'tools', 'low-to-compact.json'),
        'utf-8',
      ),
    ) as { rows: Array<{ tool: string }> }
  ).rows.map((row) => row.tool);

  const compactNames = new Set([...toolsOf(compact), ...toolsOf(compactRo)]);
  const highNames = namesOf([new HighLevelHandlersGroup(context)]);

  it('knows the 112 low tools and some compact tools, so the checks below are not vacuous', () => {
    assert.equal(LOW_TOOLS.length, 112);
    {
      const actual = LOW_TOOLS;
      for (const expected of [
        'GetVirtualFoldersLow',
        'GetNodeStructureLow',
        'GetObjectStructureLow',
      ]) {
        assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
      }
    }
    assert.ok(compactNames.size > 10);
    assert.ok(highNames.length > 0);
  });

  for (const [kind, set] of [
    ['core', fullToolSet],
    ['core-ro', fullReadOnlyToolSet],
  ] as const) {
    it(format('%s carries no low and no compact tool', kind), () => {
      const names = toolsOf(set);
      assert.ok(names.length > 0);
      assert.deepStrictEqual(
        {
          kind,
          // The fixed list, and any name in the low set's style: a surviving
          // `…Low` TOOL_DEFINITION registered again under a new name.
          low: names.filter((n) => LOW_TOOLS.includes(n) || n.endsWith('Low')),
          compact: names.filter((n) => compactNames.has(n)),
        },
        { kind, low: [], compact: [] },
      );
    });
  }

  it('the compact sets carry none of the full set’s high or low tools', () => {
    const names = [...compactNames];
    assert.deepStrictEqual(
      {
        high: names.filter((n) => highNames.includes(n)),
        low: names.filter((n) => LOW_TOOLS.includes(n)),
      },
      { high: [], low: [] },
    );
  });
});

/** The transports, one binary per family on each. */
const TRANSPORTS: readonly ServedTransport[] = ['stdio', 'http'];

/**
 * The removed `--exposition`: one sentence per word, naming the binary of the
 * binary's own transport. Asserted verbatim for every transport.
 */
describe('--exposition is gone: each word stops the start with its sentence', () => {
  const expected = (
    family: 'core' | 'compact',
    transport: ServedTransport,
    form: string,
    word: string | undefined,
  ): string => {
    const b = BINARIES[transport];
    const n = (kind: keyof typeof b) =>
      `\`${b[kind].bin}\` (\`${b[kind].pkg}\`)`;
    const gone = `${form} is gone (19.0.0): --set and --profile choose the tools, so remove it`;
    switch (word) {
      case 'low':
        return family === 'core'
          ? LOW_SET_GONE
          : `${gone}; the low set is gone from mcp-abap-adt / -http, and this binary serves its analogue, the compact tools`;
      case 'compact':
        return `${gone}; the compact tools are served by ${n('compact')} with --set rw --profile full, those of the set ro with --profile full`;
      case 'high':
        return `${gone}; the high tools are served, beside the readonly ones, by ${n('core')} with --set rw --profile full`;
      case 'rw':
        return `${gone}; all compact tools are served by ${n('compact')} with --set rw --profile full`;
      case 'debug':
        return family === 'core'
          ? `${gone}; the debugger is served by ${n('core')} with --profile support or --profile full`
          : `${gone}; the compact debugger is served by ${n('compact')} with --profile support or --profile full`;
      case 'readonly':
        return `${gone}; the readonly tools (with system and search), beside the runs and the debugger, are served by ${n('core')} with --profile full`;
      case 'ro':
        return `${gone}; the compact tools that change no development object are served by ${n('compact')} with --profile full`;
      default:
        return family === 'core'
          ? `${gone}; ${n('core')} serves readonly, high and debug with --set rw --profile full, the readonly tools, the runs and the debugger with --profile full`
          : `${gone}; ${n('compact')} serves all compact tools with --set rw --profile full, those of the set ro with --profile full`;
    }
  };

  // Every kind on stdio and Streamable HTTP.
  it('the binaries are the owner’s names', () => {
    assert.deepStrictEqual(
      TRANSPORTS.map((t) =>
        Object.values(BINARIES[t]).map((b) => `${b.bin} ${b.pkg}`),
      ),
      [
        [
          'mcp-abap-adt @mcp-abap-adt/core',
          'mcp-abap-adt-compact @mcp-abap-adt/compact',
        ],
        [
          'mcp-abap-adt-http @mcp-abap-adt/http',
          'mcp-abap-adt-compact-http @mcp-abap-adt/compact-http',
        ],
      ],
    );
  });

  it('the words of each binary (stdio, one per word, verbatim)', () => {
    const words = (family: 'core' | 'compact', value: string) =>
      expositionGoneWords(family, 'stdio', '--exposition', value);
    assert.deepStrictEqual(
      {
        readonly: words('core', 'readonly'),
        high: words('core', 'high'),
        debug: words('core', 'debug'),
        ro: words('compact', 'ro'),
        rw: words('compact', 'rw'),
        compactDebug: words('compact', 'debug'),
        compact: words('core', 'compact'),
        low: words('core', 'low'),
        compactLow: words('compact', 'low'),
        other: words('core', 'search'),
        compactOther: words('compact', ''),
      },
      {
        readonly:
          '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the readonly tools (with system and search), beside the runs and the debugger, are served by `mcp-abap-adt` (`@mcp-abap-adt/core`) with --profile full',
        high: '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the high tools are served, beside the readonly ones, by `mcp-abap-adt` (`@mcp-abap-adt/core`) with --set rw --profile full',
        debug:
          '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the debugger is served by `mcp-abap-adt` (`@mcp-abap-adt/core`) with --profile support or --profile full',
        ro: '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the compact tools that change no development object are served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --profile full',
        rw: '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; all compact tools are served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --set rw --profile full',
        compactDebug:
          '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the compact debugger is served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --profile support or --profile full',
        compact:
          '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the compact tools are served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --set rw --profile full, those of the set ro with --profile full',
        low: 'the low set is gone from mcp-abap-adt / -http; use mcp-abap-adt-compact (or -compact-http)',
        compactLow:
          '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the low set is gone from mcp-abap-adt / -http, and this binary serves its analogue, the compact tools',
        other:
          '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; `mcp-abap-adt` (`@mcp-abap-adt/core`) serves readonly, high and debug with --set rw --profile full, the readonly tools, the runs and the debugger with --profile full',
        compactOther:
          '--exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) serves all compact tools with --set rw --profile full, those of the set ro with --profile full',
      },
    );
  });

  // Several words: the one asking for the most decides (writes before reads).
  for (const [value, word] of [
    ['readonly,high', 'high'],
    ['readonly,high,debug', 'high'],
    ['readonly,debug', 'debug'],
    ['ro,debug', 'debug'],
    ['rw,debug', 'rw'],
    ['readonly,low', 'low'],
    ['readonly,compact', 'compact'],
    ['readonly,search', 'readonly'],
    [' RO ', 'ro'],
  ]) {
    it(format('%j is answered as %s', value, word), () => {
      for (const family of ['core', 'compact'] as const) {
        assert.equal(
          expositionGoneWords(family, 'http', '--exposition', value),
          expected(family, 'http', '--exposition', word),
        );
      }
    });
  }

  // Each family refuses the flag, in both spellings, and the YAML key, before
  // anything is read — each with its family's words and its transport's
  // binaries.
  for (const [family, sets] of FAMILIES) {
    describe(format('%s', family), () => {
      for (const transport of TRANSPORTS) {
        it(
          format('%s: the flag, either spelling, and the YAML key', transport),
          () => {
            const table = {
              program: 'x',
              rows: [],
              removed: [sets.expositionRemoved(transport)],
            };
            const refusal = (
              argv: string[],
              yaml: YamlConfig | null = null,
            ) => {
              try {
                refuseRemovedParameters(table, argv, {}, yaml);
              } catch (error) {
                return error instanceof ParameterRefusal
                  ? error.words
                  : 'other';
              }
              return 'started';
            };
            for (const word of [
              'readonly',
              'high',
              'debug',
              'ro',
              'rw',
              'low',
            ]) {
              assert.equal(
                refusal([`--exposition=${word}`]),
                expected(family, transport, '--exposition', word),
              );
              assert.equal(
                refusal(['--exposition', word]),
                expected(family, transport, '--exposition', word),
              );
              assert.equal(
                refusal([], { exposition: word }),
                expected(family, transport, 'exposition (config file)', word),
              );
            }
            // A YAML list, a bare flag and an empty value stop the start too.
            assert.equal(
              refusal([], { exposition: ['readonly', 'high'] }),
              expected(family, transport, 'exposition (config file)', 'high'),
            );
            assert.equal(
              refusal(['--exposition']),
              expected(family, transport, '--exposition', undefined),
            );
            assert.equal(
              refusal(['--exposition=']),
              expected(family, transport, '--exposition', undefined),
            );
            assert.equal(
              refusal(['--exposition', '--mcp=X']),
              expected(family, transport, '--exposition', undefined),
            );
            assert.equal(refusal([]), 'started');
          },
        );
      }
    });
  }
});

describe('the TOOLS section of each set’s help', () => {
  for (const transport of TRANSPORTS) {
    it(
      format(
        '%s: names the binary, what it serves and the other binaries of its transport',
        transport,
      ),
      () => {
        const b = BINARIES[transport];
        for (const [family, sets] of FAMILIES) {
          const help = sets.toolsHelp(transport);
          const own = b[family];
          assert.ok(
            help.includes(
              `\nTOOLS:\n  ${own.bin} serves one set of tools, chosen by --set`,
            ),
          );
          // Every other binary it points at is of the same transport.
          for (const other of Object.values(b)) {
            if (other === own) continue;
            if (help.includes(`${other.pkg},`)) {
              assert.ok(
                help.includes(`npm i -g ${other.pkg}, then ${other.bin}\n`),
              );
            }
          }
          for (const t of TRANSPORTS) {
            if (t === transport) continue;
            for (const other of Object.values(BINARIES[t])) {
              assert.ok(!help.includes(`npm i -g ${other.pkg},`));
            }
          }
        }
      },
    );
  }

  it('each family’s help names its two sets and the other family’s binary', () => {
    const [core, compactFamily] = [coreToolSets, compactSets].map((sets) =>
      sets.toolsHelp('stdio'),
    );
    for (const help of [core, compactFamily]) {
      assert.ok(help?.includes('--set=ro (the default)'));
      assert.ok(help?.includes('--set=rw also creates'));
      assert.ok(help?.includes('--profile=tiny (the default)'));
    }
    assert.ok(
      core?.includes(
        'npm i -g @mcp-abap-adt/compact, then mcp-abap-adt-compact',
      ),
    );
    assert.ok(
      compactFamily?.includes('npm i -g @mcp-abap-adt/core, then mcp-abap-adt'),
    );
  });
});
