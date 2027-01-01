/**
 * `--set` and `--profile` (set and profile design, 2026-12-19): two
 * independent filters. Each pair the parameters give is compared with the
 * record of the binary it replaces (`tests/fixtures/sets/former-sets.json`,
 * taken before the change): the tools, the tools a script reaches, the
 * prompts and the instructions, on both transports and every system kind.
 * Then the set as a bound: under `ro`, with every profile and after every
 * switch, no tool that changes a development object is reached — by the model, a script, a
 * nested script, several scripts at once, a batch or a background run —,
 * no parameter or tool changes the set, and every shipped profile starts
 * and is offered, without its writing tools.
 *
 * Runs in the unit suite: the launchers in-process (stdio over an in-memory
 * transport, Streamable HTTP on 127.0.0.1:0) beside the ADT stand-in;
 * nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as z from 'zod';
import { scriptRunsSupported } from '../../../../script-runs/src/launch';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { launch as launchHttp } from '../../../../server-runtime/src/http/launcher';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { ParameterRefusal } from '../../../lib/config/authParameters';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { TOGETHER_LINE } from '../../../lib/instructions';
import {
  compactToolSetsOf,
  coreToolSets,
  profileTools,
  type ToolSet,
  type ToolSets,
  tinyProfileOptions,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { clientTransport } from '../../helpers/clientTransport';
import { fixedProfiles } from '../../helpers/fixedProfiles';
import {
  type LaunchedSurface,
  surfaceOf,
  watchViews,
} from '../../helpers/launchedSurface';
import { askedOf } from '../../helpers/promptTools';
import { repositoryRoot } from '../../helpers/repoRoot';
import { promptsOf } from '../../helpers/servedTools';

const compactToolSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});
const FAMILIES = { core: coreToolSets, compact: compactToolSets } as const;
const TRANSPORTS = ['stdio', 'http'] as const;
const SYSTEMS = ['onprem', 'cloud', 'legacy'] as const;
type Transport = (typeof TRANSPORTS)[number];
type System = (typeof SYSTEMS)[number];

/** The shipped profiles: each starts on either set. */
const SHIPPED = [
  'read-code',
  'model',
  'changes',
  'quality',
  'support',
  'debug',
  'development',
];

// ------------------------------------------------------------- the record --

const Former = z.object({
  launches: z.record(
    z.string(),
    z.object({
      tools: z.string(),
      scriptTools: z.string(),
      prompts: z.string(),
      instructions: z.string(),
    }),
  ),
  lists: z.record(z.string(), z.array(z.string())),
  texts: z.record(z.string(), z.string()),
});
const FORMER = Former.parse(
  JSON.parse(
    fs.readFileSync(
      path.join(
        repositoryRoot(__dirname),
        'tests/fixtures/sets/former-sets.json',
      ),
      'utf8',
    ),
  ),
);

interface Names {
  readonly tools: readonly string[];
  readonly scriptTools: readonly string[];
  readonly prompts: readonly string[];
  readonly instructions: string;
}

/**
 * The tools renamed on purpose since the record, each by its former name:
 * compact's transport writes are the actions of one tool, HandlerTransport
 * (owner, 2026-12-19), and the dumps list and view of one, HandlerFeed
 * (2026-12-22), and the script runs and background runs of one,
 * HandlerScript (2026-12-26), and the debugger of one, HandlerDebug
 * (2026-12-25), the runs of one, HandlerRun (2026-12-27: the profiler's
 * runs, the unit-test and ATC runs), the profiler traces read through
 * HandlerRead (2026-12-27), the checks and test results of one,
 * HandlerTest (2026-12-25), the searches
 * and repository reads of one, HandlerSearch (2026-12-25), the reads of
 * one, HandlerRead (2026-12-27), and every object write and its reads of
 * one, HandlerWrite (2026-12-25). The record keeps the old code's names; the
 * comparison reads each as the tool that does its work now.
 */
/** Compact's guide tools and its switch, now `HandlerHelp`'s actions (spec §7, T12). */
const COMPACT_HELP_FORMER = [
  'FindGuide',
  'ReadGuide',
  'FindTool',
  'UseProfile',
];

/** Compact's resource tools, HandlerResource's actions since 2026-12-27. */
const COMPACT_RESOURCE_FORMER = [
  'ReadResource',
  'WriteResource',
  'ListResources',
  'DiscardResource',
  'WriteScript',
];

/** A former tool of `kind` by its name now. */
const nameNow = (kind: string, name: string): string =>
  kind.startsWith('compact') && COMPACT_HELP_FORMER.includes(name)
    ? 'HandlerHelp'
    : kind.startsWith('compact') && COMPACT_RESOURCE_FORMER.includes(name)
      ? 'HandlerResource'
      : (RENAMED.get(name) ?? name);

const RENAMED: ReadonlyMap<string, string> = new Map([
  ['HandlerGet', 'HandlerRead'],
  ['HandlerGetPartial', 'HandlerRead'],
  ['HandlerVersionHistory', 'HandlerRead'],
  ['HandlerTransportCreate', 'HandlerTransport'],
  ['HandlerTransportMoveObjects', 'HandlerTransport'],
  ['HandlerTransportSortAndCompress', 'HandlerTransport'],
  ['HandlerDumpList', 'HandlerFeed'],
  ['HandlerDumpView', 'HandlerFeed'],
  ['HandlerScriptRun', 'HandlerScript'],
  ['HandlerScriptRuns', 'HandlerScript'],
  ['HandlerScriptGet', 'HandlerScript'],
  ['HandlerScriptStop', 'HandlerScript'],
  ['HandlerBackgroundRunGet', 'HandlerScript'],
  ['HandlerBackgroundRunList', 'HandlerScript'],
  ['HandlerBackgroundRunDiscard', 'HandlerScript'],
  ['HandlerAbapGitGet', 'HandlerAbapGit'],
  ['HandlerProfileList', 'HandlerRead'],
  ['HandlerProfileView', 'HandlerRead'],
  ['HandlerProfileRun', 'HandlerRun'],
  ['HandlerProfileSchedule', 'HandlerRun'],
  ['HandlerDebugSession', 'HandlerDebug'],
  ['HandlerDebugStep', 'HandlerDebug'],
  ['HandlerDebugBreakpoints', 'HandlerDebug'],
  ['HandlerDebugMaintain', 'HandlerDebug'],
  ['HandlerDebugBatch', 'HandlerDebug'],
  ['HandlerLeftoverSessionList', 'HandlerSession'],
  ['HandlerLeftoverSessionLogoff', 'HandlerSession'],
  ['HandlerCheckRun', 'HandlerTest'],
  ['HandlerUnitTestRun', 'HandlerRun'],
  ['HandlerUnitTestStatus', 'HandlerTest'],
  ['HandlerUnitTestResult', 'HandlerTest'],
  ['HandlerCdsUnitTestStatus', 'HandlerTest'],
  ['HandlerCdsUnitTestResult', 'HandlerTest'],
  ['HandlerSystem', 'HandlerSearch'],
  ['HandlerRepository', 'HandlerSearch'],
  ['HandlerActivate', 'HandlerWrite'],
  ['HandlerCreate', 'HandlerWrite'],
  ['HandlerDelete', 'HandlerWrite'],
  ['HandlerDeletionCheck', 'HandlerWrite'],
  ['HandlerLock', 'HandlerWrite'],
  ['HandlerServiceBindingListTypes', 'HandlerWrite'],
  ['HandlerServiceBindingValidate', 'HandlerWrite'],
  ['HandlerUpdate', 'HandlerWrite'],
  ['HandlerUpdatePartial', 'HandlerWrite'],
  ['HandlerValidate', 'HandlerWrite'],
]);

/**
 * The actions that were tools of their own in the record, by the access
 * entry naming them now (compact's HandlerSession, 2026-12-25, and
 * HandlerRun, 2026-12-27): a deny entry
 * of one action is the former tool.
 */
const FORMER_TOOL_OF: ReadonlyMap<string, string> = new Map([
  ['HandlerSession.leftover_list', 'HandlerLeftoverSessionList'],
  ['HandlerSession.leftover_logoff', 'HandlerLeftoverSessionLogoff'],
  ['HandlerRun.run', 'HandlerProfileRun'],
  ['HandlerRun.schedule', 'HandlerProfileSchedule'],
  ['HandlerRun.unit_run', 'HandlerUnitTestRun'],
]);

/** The names the record holds for the binary of `kind` on stdio onprem, as recorded. */
function recorded(kind: string): readonly string[] {
  const launch = FORMER.launches[`${kind} stdio onprem`];
  assert.ok(launch !== undefined, kind);
  return FORMER.lists[launch.tools] ?? [];
}

/**
 * The tools removed on purpose since the record: GetIncludesList (owner,
 * 2026-12-25; a program's includes are its outline's `PROG/I` elements),
 * GetAbapGitBranchInfo (owner, 2026-12-28; SAP answers it only through a
 * temporary link: the workaround script abapgit-branch-info).
 */
const REMOVED_TOOLS: ReadonlySet<string> = new Set([
  'GetIncludesList',
  'GetAbapGitBranchInfo',
]);

/**
 * The group of the library's scripts renamed on purpose since the record,
 * with two of its scripts (2026-12-20): what the record names by it, as it is
 * named now.
 */
const scriptNameNow = (text: string): string =>
  text
    .replaceAll(
      'analytics-understand-development',
      'analysis-explain-development',
    )
    .replaceAll('analytics-change-impact', 'analysis-examine-change')
    // The script is named by what it gives: its prompt follows.
    .replaceAll('analytics-impact', 'analysis-where-used')
    .replaceAll('the analytics scripts', 'the analysis scripts')
    .replaceAll('library/analytics', 'library/analysis')
    .replaceAll('analytics-', 'analysis-');

/**
 * The compact tools added on purpose since the record: the repository reads
 * (HandlerSearch's now, the name the record's HandlerSystem maps to) and the
 * version history, which read only, so both sets serve them, and the ATC
 * run (HandlerSearch's when it came, HandlerRun's since 2026-12-27), which
 * runs a check and changes no development object, so `ro` serves it too.
 * The comparison expects them wherever the record lists compact's reads.
 */
const ADDED_READS = ['HandlerSearch', 'HandlerRead', 'HandlerRun'];

/**
 * The core reads added on purpose since the record: `GetLongText`, the
 * SAPscript texts, `GetApplicationLog`, the application logs, and
 * `GetProgramVariant`, the program variants — no data
 * tools (owner, 2026-12-24) —, and a CDS unit test run's state and result
 * by its run id (owner, 2026-12-26), and the ATC setup: its customizing,
 * its check variants and its checks (2026-12-30), so every set serves them
 * beside core's reads. The comparison expects it wherever the record lists them
 * (`GetInclude` among them).
 */
const ADDED_CORE_READS = [
  'GetLongText',
  'GetApplicationLog',
  'GetProgramVariant',
  'GetCdsUnitTest',
  'GetCdsUnitTestStatus',
  'GetCdsUnitTestResult',
  'GetATCCustomizing',
  'ListCheckVariants',
  'GetATCChecks',
];

/**
 * The core reads added on purpose since the record on premise only:
 * `GetAdobeForm`, the Adobe forms (2026-12-25), which the cloud's type table
 * does not list and a legacy system serves no read of; and
 * `GetCheckVariant`, an ATC check variant (2026-12-30), measured on premise
 * only.
 */
const ADDED_ONPREM_CORE_READS = ['GetAdobeForm', 'GetCheckVariant'];

/**
 * The core writes added on purpose since the record on premise only: the
 * Adobe form writes (2026-12-25) and the check variant's (2026-12-30), wherever the record lists core's type
 * group writes (`CreateTypeGroup` among them).
 */
const ADDED_ONPREM_CORE_WRITES = [
  'CreateAdobeForm',
  'UpdateAdobeForm',
  'DeleteAdobeForm',
  'ActivateAdobeForm',
  'CreateCheckVariant',
  'UpdateCheckVariant',
  'DeleteCheckVariant',
];

/**
 * The tools opened to scripts on purpose since the record (owner,
 * 2026-12-20): the read envelopes and compact's batch, which a run holds as
 * its own. The comparison expects the envelopes wherever a script reaches
 * core's reads, the batch wherever the binary served it.
 */
const ENVELOPE_TOOLS = [
  'CreateReadEnvelope',
  'DiscardReadEnvelope',
  'ExecuteReadEnvelope',
  'ListReadEnvelopes',
];

/**
 * The prompts of the task pages that went on purpose since the record (owner,
 * 2026-12-20): each use case has its own prompt instead.
 */
const GONE_PROMPTS = [
  'analytics-understand-development',
  'analytics-change-impact',
  'analytics-data-and-customizing',
  'analytics-authorization-analysis',
  'analytics-quality-and-readiness',
  'development-change-activate',
  'development-create-rap',
  'development-run-code',
  'development-prepare-transport',
  'support-debug',
  'support-diagnose-incident',
  'support-trace-profile',
  // A script none of whose routes runs on the start is not listed, nor its
  // prompt offered (owner, 2026-12-23): these starts give no SQL read, no
  // RFC module and no temporary class.
  'workaround-class-enhancement-script',
  'workaround-field-catalog-script',
  'workaround-logs-script',
  'workaround-texts-script',
  'workaround-transport-keys-script',
  'workaround-version-history-script',
];

/**
 * The prompts of the use cases, listed under every profile and without one:
 * by what a start without the data tools serves (`model-check-data` needs
 * them). A legacy system serves none of their tools but abapGit's.
 */
const READING_USE_CASES = [
  'read-code-explain-development',
  'changes-examine-change',
  'read-code-write-specification',
  'read-code-find-business-rule',
  'read-code-find-enhancements',
  'model-trace-field',
  'model-find-reusable-api',
  'model-package-overview',
  'read-code-find-authorization-checks',
  'quality-check-quality',
  'development-test-code',
  'support-analyze-dump',
  'support-analyze-execution',
  'support-analyze-failing-request',
  'support-find-message-origin',
  'support-find-missing-authorization',
  'debug-debug-program',
];
const CHANGING_USE_CASES = [
  'development-write-code',
  'development-implement-badi',
  'development-build-data-model',
  'development-build-service',
  'development-fix-findings',
  'development-prepare-transport',
  'development-restore-version',
  'development-delete-objects',
  'development-use-abapgit',
];
/**
 * The development use cases split from write-code (owner, 2026-12-24) whose
 * changes are programs and includes: listed on premise alone.
 */
const ON_PREMISE_CHANGING_USE_CASES = [
  'development-build-alv-report',
  'development-modify-standard',
  'development-build-pdf-form',
  'development-change-sapscript-form',
  'development-user-exit',
];
/** Those of the user's own work, which need no tool of the system. */
const OWN_WORK = [
  'tiny-write-script',
  'tiny-write-prompt',
  'tiny-write-guide',
  'tiny-write-profile',
];
function useCasePrompts(kind: string, system: System): readonly string[] {
  const changes = !kind.endsWith('-ro');
  if (system === 'legacy') {
    return [...(changes ? ['development-use-abapgit'] : []), ...OWN_WORK];
  }
  return [
    ...READING_USE_CASES,
    ...(changes ? CHANGING_USE_CASES : []),
    ...(changes && system === 'onprem' ? ON_PREMISE_CHANGING_USE_CASES : []),
    ...OWN_WORK,
  ];
}

/**
 * The instructions' lines that changed on purpose since the record (owner,
 * 2026-12-20), each by how the former one starts: they named the task pages,
 * and the run tool's description as the list of scripts. `RunScript` stands
 * for the family's run tool.
 */
const CHANGED_LINES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'Start here, before any other tool call: ',
    [
      'See first whether a ready script does the task: FindScript, where served, finds them by the words of the task, else mcp-abap://library/<group>. Where one does it, run it and answer from its result: no guide is needed for it.',
      "Know an object's structure before you read it; read whole what you must understand, a single unit where the question is about that unit.",
    ],
  ],
  [
    'Guides: ',
    [
      'Guides: mcp-abap://guide/index lists them by layer — tool hints by object class, workarounds for what no tool does.',
    ],
  ],
  [
    'To find guidance: ',
    [
      'To find guidance, ask FindGuide with words of the task, where served, else ListResources with query: a tool hint says how one object class is built, read and changed; find a tool by action, object or words of the task with FindTool, where served, or with mcp-abap://guide/tool-search.',
    ],
  ],
  [
    'Read mcp-abap://guide/scripts next: ',
    [
      'Before you write a script of your own, read mcp-abap://guide/scripts: it names the way to work here, scripts (RunScript) before direct tool calls.',
    ],
  ],
  [
    'The ready scripts of the library and their interfaces ',
    [
      "FindScript, where served, finds the ready scripts of the library by the words of the task, best first — what each does and its args with their types and modes, a script's name alone answering it whole —, else `ListResources` with query `library`: run one with RunScript by its script_uri with those args.",
    ],
  ],
  [
    'An analysis starts with the analytics scripts, ',
    [
      'An analysis starts with the analysis scripts, which read the code once into resources: mcp-abap://library/analysis/corpus.js from the object as its `root`, then call-graph.js and dependency-graph.js on the corpus index, then excerpt.js for the lines that prove each claim; FindScript gives their arguments. Read what their answers name instead of reading the same code again.',
    ],
  ],
];
/** The line after the opening one and the line on running together under the profile `tiny`. */
const TINY_LINE =
  'The server starts with the tool profile "tiny". Scripts, guides and resources: the model works through scripts, which reach the tools of this server its access lists leave them. UseProfile switches the tools to another kind of work, and its answer names the profile that holds from then on.';

/** The per-script prompts of the library scripts added since the record. */
const ADDED_SCRIPT_PROMPTS = ['analysis-code-facts'];

/** The per-script prompts added since the record whose script runs on premise alone (2026-12-24). */
const ADDED_ON_PREMISE_SCRIPT_PROMPTS = ['analysis-read-sapscript-form'];

/**
 * The composing scripts' prompts added since the record (2026-12-21): listed
 * where the record lists the composing ones, at the default nesting depth.
 */
const ADDED_COMPOSING_PROMPTS = ['analysis-write-specification-script'];

/** The recorded instructions `text` of a binary of `kind` as they read now. */
function instructionsNow(kind: string, text: string): string {
  const lines = text.split('\n').flatMap((line) => {
    const changed = CHANGED_LINES.find(([start]) => line.startsWith(start));
    if (changed === undefined) {
      // Compact's run tool is HandlerScript's run (2026-12-26).
      const now = scriptNameNow(line);
      return [
        kind.startsWith('compact')
          ? now
              .replaceAll('HandlerScriptRuns', 'HandlerScript run')
              .replaceAll('HandlerScriptRun', 'HandlerScript run')
              // Compact's resources are HandlerResource's (2026-12-27).
              .replace(
                'Resources: ListResources lists them',
                'Resources: HandlerResource list lists them',
              )
              .replace(
                ', ReadResource reads one',
                ', HandlerResource read reads one',
              )
              // FindScript is HandlerScript's find (2026-12-27).
              .replace(
                'each claim; FindScript gives their arguments.',
                'each claim; HandlerScript find, where served, gives their arguments.',
              )
          : now,
      ];
    }
    return kind.startsWith('compact')
      ? changed[1].map((now) =>
          now
            .replaceAll('RunScript', 'HandlerScript run')
            // Compact's guide tools are HandlerHelp's actions (spec §7).
            .replace('ask FindGuide', 'ask HandlerHelp find_guide')
            .replace(
              'by action, object or words of the task with FindTool',
              'by task, object or words of the task with HandlerHelp find_tool',
            )
            // A guide page is HandlerHelp read_guide's alone, and the
            // library's listing HandlerResource's (2026-12-27).
            .replace(
              'where served, else ListResources with query:',
              'where served, and read a page with HandlerHelp read_guide:',
            )
            .replace(
              'else `ListResources` with query `library`',
              'else `HandlerResource` `list` with query `library`',
            )
            // FindScript is HandlerScript's find (2026-12-27).
            .replace(
              'the task: FindScript, where served,',
              'the task: HandlerScript find, where served,',
            )
            .replace(
              'FindScript, where served, finds the ready scripts of the library',
              'HandlerScript find, where served, finds the ready scripts of the library',
            )
            .replace(
              'each claim; FindScript gives their arguments.',
              'each claim; HandlerScript find, where served, gives their arguments.',
            ),
        )
      : [...changed[1]];
  });
  // The line on running independent calls together, added after the
  // opening one (owner, 2026-12-21); it names the scripts only where the
  // opening line names a run.
  lines.splice(
    1,
    0,
    (lines[0] ?? '').includes('runs a script by its URI')
      ? TOGETHER_LINE.scripts(
          kind.startsWith('compact') ? 'HandlerScript run' : 'RunScripts',
        )
      : TOGETHER_LINE.tools,
  );
  if (kind.startsWith('tiny')) lines.splice(2, 0, TINY_LINE);
  return lines.join('\n');
}

/** What the former binary of `kind` served, a renamed tool by its name now, with the reads added since. */
function former(kind: string, transport: Transport, system: System): Names {
  const launch = FORMER.launches[`${kind} ${transport} ${system}`];
  assert.ok(launch !== undefined, `${kind} ${transport} ${system}`);
  const list = (id: string): readonly string[] => {
    const names = FORMER.lists[id];
    assert.ok(names !== undefined, id);
    return joined(
      names
        .filter((name) => !REMOVED_TOOLS.has(name))
        .map((name) => nameNow(kind, name)),
      [
        ...(names.includes('HandlerSystem') ? ADDED_READS : []),
        ...(names.includes('GetInclude') ? ADDED_CORE_READS : []),
        ...(names.includes('GetInclude') && system === 'onprem'
          ? ADDED_ONPREM_CORE_READS
          : []),
        ...(names.includes('CreateTypeGroup') && system === 'onprem'
          ? ADDED_ONPREM_CORE_WRITES
          : []),
      ],
    );
  };
  const runs = list(launch.tools).some(
    (name) => name === 'RunScript' || name === 'HandlerScript',
  );
  const instructions = FORMER.texts[launch.instructions];
  assert.ok(instructions !== undefined);
  const prompts = without(list(launch.prompts), GONE_PROMPTS).map(
    scriptNameNow,
  );
  return {
    // Compact's FindScript is HandlerScript's find (2026-12-27).
    tools: joined(
      list(launch.tools),
      runs && !kind.startsWith('compact') ? ['FindScript'] : [],
    ),
    scriptTools: joined(
      list(launch.scriptTools),
      list(launch.scriptTools).includes('GetClass') ? ENVELOPE_TOOLS : [],
      list(launch.tools).filter((name) => name === 'HandlerBatch'),
    ),
    prompts: joined(
      prompts,
      prompts.includes('analysis-corpus') ? ADDED_SCRIPT_PROMPTS : [],
      prompts.includes('analysis-corpus') && system === 'onprem'
        ? ADDED_ON_PREMISE_SCRIPT_PROMPTS
        : [],
      prompts.includes('analysis-explain-development-script')
        ? ADDED_COMPOSING_PROMPTS
        : [],
      useCasePrompts(kind, system),
    ),
    instructions: instructionsNow(kind, instructions),
  };
}

const namesOf = (surface: LaunchedSurface): Names => ({
  tools: surface.tools.map((tool) => tool.name).sort(),
  scriptTools: surface.scriptTools,
  prompts: surface.prompts,
  instructions: surface.instructions,
});

/** The tools that run code and change no development object. */
const RUN_TOOLS = [
  'RuntimeRunClass',
  'RuntimeRunProgram',
  'RuntimeCreateProfilerTraceParameters',
  'RunUnitTest',
  'RunCdsUnitTest',
  'RunProgramUnitTest',
  'RunFunctionGroupUnitTest',
  'RunFunctionModuleUnitTest',
  'RunAbapUnit',
  'HandlerTest',
  'HandlerRun',
];
/** A session ended at SAP, which frees its locks: no object changes. */
const LOGOFFS = ['LogoffLeftoverSession', 'HandlerSession'];
const DEBUGGER_PREFIXES = ['Debug', 'AmdpDebug', 'HandlerDebug'];
/** What `ro` serves beside the former read-only set: the debugger, the runs and the session logoff. */
const runtimeOf = (names: readonly string[]): string[] =>
  names.filter(
    (name) =>
      RUN_TOOLS.includes(name) ||
      LOGOFFS.includes(name) ||
      DEBUGGER_PREFIXES.some((prefix) => name.startsWith(prefix)),
  );
const without = (names: readonly string[], gone: readonly string[]) =>
  names.filter((name) => !gone.includes(name));
const joined = (...lists: ReadonlyArray<readonly string[]>): string[] =>
  [...new Set(lists.flat())].sort();

// ---------------------------------------------------------------- starting --

let standIn: AdtStandIn;
let root: string;
let envFile: string;
let unwatch: () => void;
const savedEnv = { ...process.env };

before(async () => {
  standIn = await adtStandIn();
  unwatch = watchViews();
});
after(async () => {
  unwatch();
  await standIn.close();
});
beforeEach(() => {
  resetProcessLatchForTests();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'set-')));
  envFile = path.join(root, 'stand.env');
  fs.writeFileSync(
    envFile,
    [
      `SAP_URL=${standIn.url}`,
      'SAP_CLIENT=100',
      'SAP_AUTH_TYPE=basic',
      'SAP_CONNECTION_TYPE=http',
      'SAP_USERNAME=SET_USER',
      'SAP_PASSWORD=set-password',
      '',
    ].join('\n'),
  );
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  process.env = { ...savedEnv };
});

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

/** A started server's client, or the start that stopped; its stderr. */
interface Started {
  readonly client: Client | undefined;
  readonly exits: readonly number[];
  readonly stderr: readonly string[];
  stop(): Promise<void>;
}

async function startStdio(
  tools: ToolSets,
  argv: readonly string[],
  yaml: YamlConfig | null,
): Promise<Started> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const exits: number[] = [];
  const stderr: string[] = [];
  let ended: () => void = () => undefined;
  const end = new Promise<void>((resolve) => {
    ended = resolve;
  });
  const edges = processLike();
  await launchStdio(
    readCoreConfig(argv, process.env, yaml, tools),
    { toolSet: tools, program: 'p', version: '0.0.0', packageName: 'p' },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: (line) => stderr.push(line),
      exit: (code) => {
        exits.push(code);
        ended();
      },
      processLike: edges,
      platform: 'linux',
      transport: serverSide,
    },
  );
  if (exits.length > 0) {
    return { client: undefined, exits, stderr, stop: async () => undefined };
  }
  const client = new Client({ name: 'set', version: '1' });
  await client.connect(clientSide);
  return {
    client,
    exits,
    stderr,
    stop: async () => {
      await client.close();
      edges.stdin.emit('end');
      await end;
    },
  };
}

async function startHttp(
  tools: ToolSets,
  argv: readonly string[],
  yaml: YamlConfig | null,
): Promise<Started> {
  const exits: number[] = [];
  const stderr: string[] = [];
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...argv],
      process.env,
      yaml,
      tools,
    ),
    { toolSet: tools, program: 'p', version: '0.0.0', packageName: 'p' },
    {
      stderr: (line) => stderr.push(line),
      exit: (code) => exits.push(code),
      processLike: processLike(),
    },
  );
  if (server === undefined) {
    return { client: undefined, exits, stderr, stop: async () => undefined };
  }
  const client = new Client({ name: 'set', version: '1' });
  await client.connect(
    clientTransport(
      new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${server.listeningPort()}/mcp/stream/http`),
        {
          requestInit: {
            headers: {
              'x-sap-url': standIn.url,
              'x-sap-client': '100',
              'x-sap-login': 'SET_USER',
              'x-sap-password': 'set-password',
            },
          },
        },
      ),
    ),
  );
  return {
    client,
    exits,
    stderr,
    stop: async () => {
      await client.close();
      await server.stop();
    },
  };
}

const start = (
  transport: Transport,
  tools: ToolSets,
  argv: readonly string[],
  yaml: YamlConfig | null = null,
): Promise<Started> => {
  resetProcessLatchForTests();
  return transport === 'stdio'
    ? startStdio(tools, argv, yaml)
    : startHttp(tools, argv, yaml);
};

/** The client of a start that served. */
function served(started: Started): Client {
  assert.ok(started.client !== undefined, started.stderr.join('\n'));
  return started.client;
}

/** What a start serves, its server stopped. */
async function surface(
  transport: Transport,
  system: System,
  tools: ToolSets,
  argv: readonly string[] = [],
): Promise<Names> {
  const started = await start(transport, tools, [
    `--system-type=${system}`,
    ...argv,
  ]);
  try {
    return namesOf(await surfaceOf(served(started)));
  } finally {
    await started.stop();
  }
}

// ------------------------------------------------------------------- pairs --

describe('each pair against the binary it replaces', () => {
  for (const transport of TRANSPORTS) {
    for (const system of SYSTEMS) {
      const where = `${transport}, ${system}`;
      for (const family of ['core', 'compact'] as const) {
        const tools = FAMILIES[family];

        it(`${family} --set rw --profile full is the former ${family} (${where}), without the switch`, async () => {
          const was = former(family, transport, system);
          assert.deepEqual(
            await surface(transport, system, tools, [
              '--set=rw',
              '--profile=full',
            ]),
            {
              ...was,
              tools: without(was.tools, ['UseProfile']),
              prompts: without(was.prompts, ['choose-profile']),
            },
          );
        });

        it(`${family} --set ro --profile full is the former ${family}-ro with the debugger and the runs (${where}), without the switch`, async () => {
          const was = former(`${family}-ro`, transport, system);
          const all = former(family, transport, system);
          const now = await surface(transport, system, tools, [
            '--profile=full',
          ]);
          assert.deepEqual(
            now.tools,
            joined(without(was.tools, ['UseProfile']), runtimeOf(all.tools)),
          );
          assert.deepEqual(
            now.scriptTools,
            joined(was.scriptTools, runtimeOf(all.scriptTools)),
          );
          assert.deepEqual(
            now.prompts,
            without(was.prompts, ['choose-profile']),
          );
          assert.equal(now.instructions, was.instructions);
        });

        it(`${family} with no parameter is --set ro --profile tiny (${where})`, async () => {
          assert.deepEqual(
            await surface(transport, system, tools),
            await surface(transport, system, tools, [
              '--set=ro',
              '--profile=tiny',
            ]),
          );
        });
      }

      it(`core --set rw --profile tiny is the former tiny (${where})`, async () => {
        assert.deepEqual(
          await surface(transport, system, coreToolSets, ['--set=rw']),
          former('tiny', transport, system),
        );
      });

      it(`core with no parameter is the former tiny-ro, its scripts with the debugger and the runs (${where})`, async () => {
        const was = former('tiny-ro', transport, system);
        const all = former('core', transport, system);
        assert.deepEqual(await surface(transport, system, coreToolSets), {
          ...was,
          scriptTools: joined(was.scriptTools, runtimeOf(all.scriptTools)),
        });
      });

      it(`compact tiny: the model sees scripts, guides and resources, its scripts the whole set (${where})`, async () => {
        for (const set of ['ro', 'rw'] as const) {
          const tiny = await surface(transport, system, compactToolSets, [
            `--set=${set}`,
          ]);
          const full = await surface(transport, system, compactToolSets, [
            `--set=${set}`,
            '--profile=full',
          ]);
          assert.deepEqual(tiny.scriptTools, full.scriptTools);
          assert.deepEqual(
            tiny.tools,
            [
              'HandlerHelp',
              'HandlerResource',
              'HandlerScript',
              ...(transport === 'http' ? ['HandlerSession'] : []),
            ].sort(),
          );
        }
      });
    }
  }
});

// --------------------------------------------- the former -ro, by deny list --

/**
 * The deny list `docs/MIGRATION-26.6.md` prints for who used `command`'s
 * `-ro` twin, read from the page: the quoted `--deny-actions` of the one
 * command line that starts with `command --set ro --profile full`.
 */
function documentedDenyList(command: string): string {
  const start = `${command} --set ro --profile full --deny-actions='`;
  const lines = fs
    .readFileSync(
      path.join(repositoryRoot(__dirname), 'docs/MIGRATION-26.6.md'),
      'utf8',
    )
    .split('\n')
    .filter((line) => line.startsWith(start));
  assert.equal(lines.length, 1, `${command}: one line with its deny list`);
  const list = lines[0]?.slice(start.length) ?? '';
  assert.ok(list.endsWith("'"), list);
  return list.slice(0, -1);
}

describe('the deny list of the migration guide gives the former -ro', () => {
  for (const [family, command] of [
    ['core', 'mcp-abap-adt'],
    ['compact', 'mcp-abap-adt-compact'],
  ] as const) {
    for (const transport of TRANSPORTS) {
      for (const system of SYSTEMS) {
        it(`${family} (${transport}, ${system}): its tools, its scripts' tools and its prompts`, async () => {
          const was = former(`${family}-ro`, transport, system);
          const now = await surface(transport, system, FAMILIES[family], [
            '--set=ro',
            '--profile=full',
            `--deny-actions=${documentedDenyList(command)}`,
          ]);
          assert.deepEqual(now.tools, without(was.tools, ['UseProfile']));
          assert.deepEqual(now.scriptTools, was.scriptTools);
          assert.deepEqual(
            now.prompts,
            // No test is written or run there, and nothing is debugged: these goals are out of reach.
            without(was.prompts, [
              'choose-profile',
              'debug-debug-program',
              'development-test-code',
            ]),
          );
        });
      }
    }

    it(`${family}: every entry names a tool ro added, and nothing the former -ro served`, () => {
      const added = runtimeOf(former(family, 'stdio', 'onprem').tools);
      const was = former(`${family}-ro`, 'stdio', 'onprem').tools;
      for (const entry of documentedDenyList(command).split(',')) {
        const formerTool = FORMER_TOOL_OF.get(entry);
        if (formerTool !== undefined) {
          assert.ok(recorded(family).includes(formerTool), entry);
          assert.ok(!recorded(`${family}-ro`).includes(formerTool), entry);
          continue;
        }
        const names = (name: string) =>
          entry.endsWith('*')
            ? name.startsWith(entry.slice(0, -1))
            : name === entry;
        assert.ok(added.some(names), entry);
        assert.deepEqual(was.filter(names), [], entry);
      }
    });
  }
});

// -------------------------------------------------------------- parameters --

/** The profiles `UseProfile` takes that are fixed at the start. */
async function offered(client: Client): Promise<readonly string[]> {
  // Compact's switch is HandlerHelp's use_profile (spec §7).
  const tools = (await client.listTools()).tools;
  const tool =
    tools.find((each) => each.name === 'UseProfile') ??
    tools.find((each) => each.name === 'HandlerHelp');
  assert.ok(tool !== undefined, 'neither UseProfile nor HandlerHelp is listed');
  return fixedProfiles(tool.description);
}

for (const transport of TRANSPORTS) {
  describe(`the parameters at the start (${transport})`, () => {
    const at = (
      argv: readonly string[],
      yaml: YamlConfig | null = null,
      tools: ToolSets = coreToolSets,
    ) => start(transport, tools, ['--system-type=onprem', ...argv], yaml);
    const inForce = (started: Started) =>
      started.stderr.filter((line) => line.startsWith('[MCP] Tool set: '));

    it('CLI, environment and YAML each name both', async () => {
      const forms: ReadonlyArray<
        readonly [readonly string[], NodeJS.ProcessEnv, YamlConfig | null]
      > = [
        [['--set=rw', '--profile=support'], {}, null],
        [['--set', 'rw', '--profile', 'support'], {}, null],
        [[], { MCP_SET: 'rw', MCP_PROFILE: 'support' }, null],
        [[], {}, { set: 'rw', profile: 'support' }],
        [
          ['--set=rw'],
          { MCP_SET: 'ro', MCP_PROFILE: 'support' },
          { set: 'ro', profile: 'tiny' },
        ],
      ];
      for (const [argv, env, yaml] of forms) {
        Object.assign(process.env, env);
        const started = await at(argv, yaml);
        try {
          served(started);
          assert.deepEqual(inForce(started), [
            '[MCP] Tool set: rw; tool profile: support',
          ]);
        } finally {
          await started.stop();
          delete process.env.MCP_SET;
          delete process.env.MCP_PROFILE;
        }
      }
    });

    it('neither given: the log names ro and tiny and the way to every former tool', async () => {
      const started = await at([]);
      try {
        assert.deepEqual(inForce(started), [
          '[MCP] Tool set: ro; tool profile: tiny (the defaults, neither being given; every tool as before 26.6: --set rw --profile full)',
        ]);
      } finally {
        await started.stop();
      }
    });

    it('one given: the log names both, without the way back', async () => {
      for (const [argv, line] of [
        [['--set=ro'], '[MCP] Tool set: ro; tool profile: tiny'],
        [['--profile=full'], '[MCP] Tool set: ro; tool profile: full'],
      ] as const) {
        const started = await at(argv);
        try {
          assert.deepEqual(inForce(started), [line]);
        } finally {
          await started.stop();
        }
      }
    });

    it('another set stops the start', () => {
      for (const word of ['xx', 'read', 'ro,rw']) {
        assert.throws(
          () =>
            transport === 'stdio'
              ? readCoreConfig([`--set=${word}`], {}, null, coreToolSets)
              : readHttpConfig([`--set=${word}`], {}, null, coreToolSets),
          (error: unknown) =>
            error instanceof ParameterRefusal && error.words.includes('--set'),
        );
      }
    });

    it('a tool that is gone stops the start in every list and in a custom profile, under tiny too', async () => {
      const now = 'names nothing among the';
      for (const profile of [[], ['--profile=tiny'], ['--profile=full']]) {
        for (const set of [[], ['--set=rw']]) {
          for (const list of [
            '--allow-actions',
            '--deny-actions',
            '--script-only-actions',
          ]) {
            for (const old of [
              'HandlerTransportCreate',
              'HandlerDumpList',
              'GetIncludesList',
              // Removed: SAP answers it only through a temporary link (owner, 2026-12-28).
              'GetAbapGitBranchInfo',
              'HandlerAbapGit.branch_info',
              // Joined into HandlerScript (compact regroup).
              'HandlerScriptRun',
              'HandlerBackgroundRunGet',
              // Joined into HandlerSession (compact regroup).
              'HandlerLeftoverSessionList',
              'HandlerLeftoverSessionLogoff',
              // Joined into HandlerTest (compact regroup).
              'HandlerCheckRun',
              'HandlerUnitTestRun',
            ]) {
              const argv = [...profile, ...set, `${list}=${old}`];
              assert.throws(
                () =>
                  transport === 'stdio'
                    ? readCoreConfig(argv, {}, null, compactToolSets)
                    : readHttpConfig(argv, {}, null, compactToolSets),
                (error: unknown) =>
                  error instanceof ParameterRefusal &&
                  error.words.includes(list) &&
                  error.words.includes(now) &&
                  error.words.includes(`"${old}"`),
                argv.join(' '),
              );
            }
          }
        }
      }
      const yaml = {
        profiles: { mine: { 'allow-actions': ['HandlerTransportCreate'] } },
      };
      assert.throws(
        () =>
          transport === 'stdio'
            ? readCoreConfig(['--profile=mine'], {}, yaml, compactToolSets)
            : readHttpConfig(['--profile=mine'], {}, yaml, compactToolSets),
        (error: unknown) =>
          error instanceof ParameterRefusal && error.words.includes(now),
      );
    });

    it('compact: a core name compact replaced by a group action stops the start in every list and form; core takes it', () => {
      const now = 'names nothing among the core or compact tools';
      const read = (
        argv: readonly string[],
        env: NodeJS.ProcessEnv,
        yaml: YamlConfig | null,
        tools: ToolSets,
      ) =>
        transport === 'stdio'
          ? readCoreConfig(argv, env, yaml, tools)
          : readHttpConfig(argv, env, yaml, tools);
      const lists = [
        ['--allow-actions', 'MCP_ALLOW_ACTIONS', 'allow-actions'],
        ['--deny-actions', 'MCP_DENY_ACTIONS', 'deny-actions'],
        [
          '--script-only-actions',
          'MCP_SCRIPT_ONLY_ACTIONS',
          'script-only-actions',
        ],
      ] as const;
      for (const old of [
        ...COMPACT_HELP_FORMER,
        ...COMPACT_RESOURCE_FORMER,
        'FindScript',
        // A pattern that names only such names names nothing on compact
        // (an allow list takes exact names alone).
        'FindT*',
        'UseP*',
        'ListRes*',
      ]) {
        for (const [cli, env, key] of lists.filter(
          ([cli]) => !old.endsWith('*') || cli !== '--allow-actions',
        )) {
          const forms: readonly (readonly [
            string,
            readonly string[],
            NodeJS.ProcessEnv,
            YamlConfig | null,
          ])[] = [
            [cli, [`${cli}=${old}`], {}, null],
            [env, [], { [env]: old }, null],
            [key, [], {}, { restrictions: { [key]: [old] } }],
          ];
          for (const [form, argv, environment, yaml] of forms) {
            assert.throws(
              () => read(argv, environment, yaml, compactToolSets),
              (error: unknown) =>
                error instanceof ParameterRefusal &&
                error.words.includes(now) &&
                error.words.includes(`"${old}"`),
              `compact ${form} ${old}`,
            );
            assert.doesNotThrow(
              () => read(argv, environment, yaml, coreToolSets),
              `core ${form} ${old}`,
            );
          }
        }
      }
    });

    it('an unknown profile stops the start, naming it', async () => {
      const started = await at(['--profile=nothing']);
      assert.deepEqual(started.exits, [1]);
      assert.ok(
        started.stderr.some((line) =>
          line.includes('Tool profile "nothing": no such profile'),
        ),
      );
    });

    it('a custom profile takes none of the shipped names', async () => {
      for (const name of ['tiny', 'full', 'support']) {
        await assert.rejects(
          at([], { profiles: { [name]: { 'allow-actions': ['GetClass'] } } }),
          (error: unknown) =>
            error instanceof ParameterRefusal &&
            error.words.startsWith(`Tool profile "${name}": the config file`),
        );
      }
    });

    for (const family of ['core', 'compact'] as const) {
      it(`${family}: development starts under ro without its writing tools, and with them under rw`, async () => {
        // Compact's HandlerWrite is served under ro with its reads alone:
        // its write is its action create.
        const [write, kept] =
          family === 'core'
            ? ['CreateClass', ['RuntimeRunClass', 'RuntimeRunProgram']]
            : ['HandlerWrite.create', ['HandlerRun']];
        for (const set of ['ro', 'rw']) {
          const started = await at(
            [`--set=${set}`, '--profile=development'],
            null,
            FAMILIES[family],
          );
          try {
            const tools = (await served(started).listTools()).tools;
            const listed = tools.flatMap((tool) => [
              tool.name,
              ...(
                Listed.parse(tool.inputSchema).properties.action?.enum ?? []
              ).map((action) => `${tool.name}.${action}`),
            ]);
            for (const tool of kept) {
              assert.ok(listed.includes(tool), `${set}: ${tool}`);
            }
            assert.equal(listed.includes(write), set === 'rw', set);
            assert.deepEqual(inForce(started), [
              `[MCP] Tool set: ${set}; tool profile: development`,
            ]);
          } finally {
            await started.stop();
          }
        }
      });

      it(`${family}: UseProfile and choose-profile offer tiny and the kinds of work on either set`, async () => {
        for (const set of ['ro', 'rw']) {
          const started = await at([`--set=${set}`], null, FAMILIES[family]);
          try {
            const client = served(started);
            assert.deepEqual(await offered(client), [...SHIPPED, 'tiny']);
            const { messages } = await client.getPrompt({
              name: 'choose-profile',
            });
            const text = JSON.stringify(messages);
            for (const name of [...SHIPPED, 'tiny']) {
              assert.ok(text.includes(`- \`${name}\` — `), name);
            }
            // No profile here is the configuration's own.
            assert.equal(text.includes('configuration:'), false, text);
            assert.equal(text.includes('`full`'), false);
          } finally {
            await started.stop();
          }
        }
      });
    }
  });
}

// --------------------------------------------------------- the definitions --

const DEFINITIONS_FILE = 'tests/fixtures/sets/rw-definitions.json';

/** `value` with every object's keys in order, so a digest reads content alone. */
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, each]) => [key, ordered(each)]),
  );
}

/** A digest of `value` by its content. */
const digestOf = (value: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify(ordered(value)))
    .digest('hex')
    .slice(0, 16);

const Digests = z.record(z.string(), z.string());

/**
 * `former`: each definition of rw + full as the binaries before `--set`
 * listed it, never rewritten. `since`: the tools whose definition was
 * changed, added (no `former`) or removed (`null`) on purpose afterwards,
 * with today's digest. `pairs`: every pair's definitions today, with the data
 * tools and the output schemas, which are off by default. `prompts`: the
 * texts each pair's prompts answer, for every value of their closed argument.
 */
const Definitions = z.object({
  former: Digests,
  since: z.record(z.string(), z.string().nullable()),
  pairs: Digests,
  prompts: Digests,
});
const DEFINITIONS = path.join(repositoryRoot(__dirname), DEFINITIONS_FILE);
const recordedDefinitions = () =>
  Definitions.parse(JSON.parse(fs.readFileSync(DEFINITIONS, 'utf8')));

/** The recorded part `name` against `now`; with `WRITE_RW_DEFINITIONS=1` it is written. */
function againstRecord(
  name: 'since' | 'pairs' | 'prompts',
  now: Readonly<Record<string, string | null>>,
): void {
  const recorded = recordedDefinitions();
  if (process.env.WRITE_RW_DEFINITIONS === '1') {
    assert.equal(process.env.CI, undefined, 'refused under CI');
    fs.writeFileSync(
      DEFINITIONS,
      `${JSON.stringify({ ...recorded, [name]: ordered(now) }, undefined, 2)}\n`,
    );
    return;
  }
  const was = recorded[name];
  assert.deepEqual(
    joined(Object.keys(now), Object.keys(was)).filter(
      (each) => now[each] !== was[each],
    ),
    [],
    `${name}: changed, came or went`,
  );
}

/** What `read` takes of each start of a pair, by name and start. */
async function eachStart(
  family: 'core' | 'compact',
  argv: readonly string[],
  transports: readonly Transport[],
  read: (client: Client) => Promise<ReadonlyMap<string, unknown>>,
): Promise<ReadonlyMap<string, Record<string, unknown>>> {
  const found = new Map<string, Record<string, unknown>>();
  for (const transport of transports) {
    for (const system of SYSTEMS) {
      const started = await start(transport, FAMILIES[family], [
        `--system-type=${system}`,
        ...argv,
      ]);
      try {
        for (const [name, value] of await read(served(started))) {
          const each = found.get(name) ?? {};
          each[`${transport} ${system}`] = value;
          found.set(name, each);
        }
      } finally {
        await started.stop();
      }
    }
  }
  return found;
}

const toolsOf = async (client: Client): Promise<ReadonlyMap<string, unknown>> =>
  new Map((await client.listTools()).tools.map((tool) => [tool.name, tool]));

/** Every text a client can be answered, by prompt and value. */
async function textsOf(client: Client): Promise<ReadonlyMap<string, unknown>> {
  const texts = new Map<string, unknown>();
  if (client.getServerCapabilities()?.prompts === undefined) return texts;
  for (const listed of await promptsOf(client)) {
    const { name } = listed.prompt;
    const answers: unknown[] = [listed.prompt];
    for (const { args } of askedOf(listed)) {
      answers.push(
        (await client.getPrompt({ name, arguments: args })).messages,
      );
    }
    texts.set(name, answers);
  }
  return texts;
}

describe('the definitions and prompts of every pair (WRITE_RW_DEFINITIONS=1 rewrites the fixture, but its former)', () => {
  it('rw + full: each tool is listed as before --set, or as changed on purpose since', async () => {
    const { former: was } = recordedDefinitions();
    const now: Record<string, string> = {};
    for (const family of ['core', 'compact'] as const) {
      const listed = await eachStart(
        family,
        ['--set=rw', '--profile=full'],
        TRANSPORTS,
        toolsOf,
      );
      for (const [name, each] of listed) {
        now[`${family} ${name}`] = digestOf(each);
      }
    }
    const since: Record<string, string | null> = {};
    for (const name of joined(Object.keys(now), Object.keys(was))) {
      if (now[name] !== was[name]) since[name] = now[name] ?? null;
    }
    againstRecord('since', since);
  });

  it('every pair, with the data tools and the output schemas', async () => {
    const now: Record<string, string> = {};
    for (const family of ['core', 'compact'] as const) {
      const pairs = new Map<string, Record<string, unknown>>();
      for (const set of ['ro', 'rw']) {
        for (const profile of ['tiny', 'full']) {
          const listed = await eachStart(
            family,
            [
              `--set=${set}`,
              `--profile=${profile}`,
              '--enable-data-tools',
              '--structured-content',
            ],
            TRANSPORTS,
            toolsOf,
          );
          for (const [name, each] of listed) {
            const of = pairs.get(name) ?? {};
            of[`${set} ${profile}`] = each;
            pairs.set(name, of);
          }
        }
      }
      for (const [name, each] of pairs) {
        now[`${family} ${name}`] = digestOf(each);
      }
    }
    assert.ok('core GetSqlQuery' in now && 'compact HandlerGetData' in now);
    againstRecord('pairs', now);
  });

  it('every pair’s prompts, their lists and their texts', async () => {
    const now: Record<string, string> = {};
    for (const family of ['core', 'compact'] as const) {
      for (const set of ['ro', 'rw']) {
        for (const profile of ['tiny', 'full']) {
          const texts = await eachStart(
            family,
            [`--set=${set}`, `--profile=${profile}`, '--tool-prompts=on'],
            ['stdio'],
            textsOf,
          );
          for (const [name, each] of texts) {
            now[`${family} ${set} ${profile} ${name}`] = digestOf(each);
          }
        }
      }
    }
    assert.ok(Object.keys(now).length > 100);
    againstRecord('prompts', now);
  });
});

// --------------------------------------------------------------- the lists --

/** The start log's line on the tools `tiny` keeps; `undefined`: none. */
const keptLine = (started: Started): string | undefined =>
  started.stderr.find((line) => line.includes('keeps its own tools'));

describe('under tiny the model’s list is fixed and the lists decide what scripts may call', () => {
  for (const family of ['core', 'compact'] as const) {
    const [run, runs, session, read, other] =
      family === 'core'
        ? ['RunScript', 'RunScripts', 'SessionOpen', 'GetClass', 'GetProgram']
        : [
            // Compact has no plural: HandlerScript's run takes `runs`.
            'HandlerScript',
            'HandlerScript',
            'HandlerSession',
            'HandlerRead',
            // Another read tool (HandlerGetPartial is HandlerRead's since
            // 26.6.0): a list naming HandlerRead closes it.
            'HandlerSearch',
          ];
    // Compact's guide tools and switch are HandlerHelp's actions (spec §7).
    const [findGuide, findTool, switcher] =
      family === 'core'
        ? ['FindGuide', 'FindTool', 'UseProfile']
        : ['HandlerHelp.find_guide', 'HandlerHelp.find_tool', 'HandlerHelp'];
    const switchArgs = (args: Record<string, unknown>) =>
      family === 'core' ? args : { action: 'use_profile', ...args };
    // Compact's resources are HandlerResource's actions (2026-12-27): its
    // one write is named by its action, core's writes by a prefix.
    const [writeResource, readResource, writes] =
      family === 'core'
        ? ['WriteResource', 'ReadResource', 'Write*']
        : [
            'HandlerResource.write',
            'HandlerResource.read',
            'HandlerResource.write',
          ];
    /** Lists; the fixed tools they name and would close, or every one. */
    const LISTS: ReadonlyArray<
      readonly [readonly string[], readonly string[] | 'every one']
    > = [
      [[`--allow-actions=${read}`], []],
      [['--default-action=deny'], []],
      [['--default-action=deny', `--allow-actions=${read}`], []],
      [['--deny-actions=*'], 'every one'],
      [['--deny-actions=*', `--allow-actions=${read}`], 'every one'],
      [
        [`--deny-actions=${run},${writeResource},${findGuide}`],
        joined([findGuide, run, runs, writeResource]),
      ],
      [
        [`--deny-actions=${run}*,${writes}`],
        family === 'core'
          ? joined([run, runs, 'WriteResource', 'WriteScript'])
          : joined([run, runs, writeResource]),
      ],
      [
        [`--script-only-actions=${readResource},${findTool},${read}`],
        [findTool, readResource],
      ],
      [[`--deny-actions=${read}`], []],
    ];
    for (const transport of TRANSPORTS) {
      it(`${family}, ${transport}: every list leaves tiny’s tools; scripts, and a task switched to, follow it`, async () => {
        const of = (argv: readonly string[]) =>
          start(transport, FAMILIES[family], [
            '--system-type=onprem',
            ...(transport === 'stdio' ? [`--env-path=${envFile}`] : []),
            ...argv,
          ]);
        /** A start's surface and its line on the kept tools, the start ended. */
        const seen = async (argv: readonly string[]) => {
          const started = await of(argv);
          try {
            return {
              names: namesOf(await surfaceOf(served(started))),
              line: keptLine(started),
            };
          } finally {
            await started.stop();
          }
        };
        const plain = await seen([]);
        const fixed = plain.names.tools;
        assert.equal(plain.line, undefined);
        for (const [argv, named] of LISTS) {
          const label = argv.join(' ');
          const { names: full, line: fullLine } = await seen([
            ...argv,
            '--profile=full',
          ]);
          assert.equal(fullLine, undefined, label);
          const started = await of(argv);
          try {
            const client = served(started);
            const tiny = namesOf(await surfaceOf(client));
            assert.deepEqual(tiny.tools, fixed, label);
            // A script: the set and the lists, never the profile.
            assert.deepEqual(tiny.scriptTools, full.scriptTools, label);
            const names =
              named === 'every one'
                ? // Core's switch is no entry's; compact's HandlerHelp is,
                  // by its guide actions.
                  family === 'core'
                  ? without(fixed, [switcher])
                  : fixed
                : named;
            const line = keptLine(started);
            if (names.length === 0) assert.equal(line, undefined, label);
            else {
              assert.ok(line !== undefined, label);
              assert.ok(
                line.includes(` naming ${[...names].sort().join(', ')} hold `),
                line,
              );
              assert.ok(line.includes('--profile full'));
              // What full then closes to the model.
              assert.deepEqual(
                full.tools.filter((name) => names.includes(name)),
                [],
                label,
              );
            }
            const opened =
              transport === 'stdio'
                ? {}
                : z
                    .object({ state_handle: z.string() })
                    .parse(
                      JSON.parse(
                        (
                          await callOf(
                            client,
                            session,
                            family === 'core' ? {} : { action: 'open' },
                          )
                        ).text,
                      ),
                    );
            const offers = await offered(client);
            assert.ok(offers.includes('tiny'), label);
            for (const name of [
              ...offers.filter((each) => each !== 'tiny'),
              'tiny',
            ]) {
              const answer = await callOf(
                client,
                switcher,
                switchArgs({ name, ...opened }),
              );
              assert.equal(answer.isError, false, answer.text);
              const { tools } = z
                .object({ tools: z.array(z.string()) })
                .parse(JSON.parse(answer.text));
              assert.ok(tools.includes(switcher), `${label}: ${name}`);
              if (name === 'tiny') {
                assert.deepEqual([...tools].sort(), fixed, label);
              } else {
                assert.deepEqual(
                  without(tools, [...full.tools, switcher]),
                  [],
                  `${label}: ${name} follows the lists`,
                );
              }
            }
          } finally {
            await started.stop();
          }
        }
      });
    }

    it(`${family}: --allow-actions=${read} alone starts, and a script calls that tool and no other`, {
      skip: scriptRunsSupported()
        ? false
        : 'the running Node cannot launch the runner',
    }, async () => {
      for (const argv of [
        [`--allow-actions=${read}`],
        ['--deny-actions=*', `--allow-actions=${read}`],
        ['--default-action=deny', `--allow-actions=${read}`],
      ]) {
        const started = await start('stdio', FAMILIES[family], [
          '--system-type=onprem',
          `--env-path=${envFile}`,
          ...argv,
        ]);
        try {
          const client = served(started);
          const before = standIn.requests.length;
          // Compact's run takes a list of one and answers one.
          const one = (script: string): Record<string, unknown> =>
            family === 'core'
              ? { script }
              : { action: 'run', runs: [{ script }] };
          const script = await callOf(
            client,
            run,
            one(
              probe([
                [
                  read,
                  family === 'core'
                    ? { class_name: 'ZCL_LIST_OPEN' }
                    : { object_type: 'CLASS', object_name: 'ZCL_LIST_OPEN' },
                ],
                [
                  other,
                  family === 'core'
                    ? { program_name: 'ZLIST_CLOSED' }
                    : { object_type: 'PROGRAM', object_name: 'ZLIST_CLOSED' },
                ],
                [run, one('return 1')],
              ]),
            ),
          );
          assert.equal(script.isError, false, script.text);
          const ran: unknown = JSON.parse(script.text);
          const { result } = z
            .object({ result: Outcome })
            .parse(
              family === 'core'
                ? ran
                : z.object({ runs: z.array(z.unknown()) }).parse(ran).runs[0],
            );
          const outcome = new Map(result);
          const sent = (name: string) =>
            standIn.requests
              .slice(before)
              .some((request) => request.url.toUpperCase().includes(name));
          assert.ok(sent('ZCL_LIST_OPEN'), script.text);
          assert.equal(sent('ZLIST_CLOSED'), false, script.text);
          assert.ok(outcome.get(other)?.includes('not found'), script.text);
          assert.ok(outcome.get(run)?.includes('not found'), script.text);
        } finally {
          await started.stop();
        }
      }
    });
  }

  it('a guide tool alone keeps a task or a custom profile on offer, and tiny always', async () => {
    const started = await start(
      'stdio',
      coreToolSets,
      [
        '--system-type=onprem',
        '--profile=support',
        '--allow-actions=RuntimeListFeeds,ReadGuide',
      ],
      { profiles: { guides: { 'allow-actions': ['ReadGuide'] } } },
    );
    try {
      const names = await offered(served(started));
      for (const name of ['tiny', 'guides', 'support']) {
        assert.ok(names.includes(name), name);
      }
    } finally {
      await started.stop();
    }
  });

  it('a prompt is listed by what its own profile serves after the switch, the lists applied', async () => {
    for (const [tools, allow, listed, absent] of [
      [
        coreToolSets,
        'GetClass',
        'read-code-explain-development',
        'support-analyze-dump',
      ],
      [
        coreToolSets,
        'RuntimeGetDumpById',
        'support-analyze-dump',
        'support-analyze-execution',
      ],
      [
        compactToolSets,
        'HandlerRead.CLASS',
        'read-code-explain-development',
        'support-analyze-dump',
      ],
      [
        compactToolSets,
        'HandlerSearch.search_object',
        'model-find-reusable-api',
        'support-find-message-origin',
      ],
      [
        compactToolSets,
        'HandlerFeed.view',
        'support-analyze-dump',
        'support-analyze-execution',
      ],
    ] as const) {
      for (const transport of ['stdio', 'http'] as const) {
        const started = await start(transport, tools, [
          '--system-type=onprem',
          '--profile=tiny',
          `--allow-actions=${allow}`,
        ]);
        try {
          const names = (await served(started).listPrompts()).prompts.map(
            ({ name }) => name,
          );
          assert.ok(names.includes(listed), `${allow} ${transport}: ${listed}`);
          assert.ok(
            !names.includes(absent),
            `${allow} ${transport}: ${absent}`,
          );
        } finally {
          await started.stop();
        }
      }
    }
    // No profile in use: the script run its goal needs is not served.
    const full = await start('stdio', coreToolSets, [
      '--system-type=onprem',
      '--set=rw',
      '--profile=full',
      '--allow-actions=PullAbapGitRepo',
    ]);
    try {
      const client = served(full);
      const names = client.getServerCapabilities()?.prompts
        ? (await client.listPrompts()).prompts.map(({ name }) => name)
        : [];
      assert.ok(!names.includes('development-use-abapgit'));
    } finally {
      await full.stop();
    }
  });

  it('Streamable HTTP: a deny of SessionOpen leaves tiny its long session, so a switch still works', async () => {
    const started = await start('http', coreToolSets, [
      '--system-type=onprem',
      '--deny-actions=Session*',
    ]);
    try {
      const client = served(started);
      const opened = await callOf(client, 'SessionOpen', {});
      const { state_handle } = z
        .object({ state_handle: z.string() })
        .parse(JSON.parse(opened.text));
      const answer = await callOf(client, 'UseProfile', {
        name: 'support',
        state_handle,
      });
      assert.equal(answer.isError, false, answer.text);
    } finally {
      await started.stop();
    }
  });

  it('under full, which has no switch, the start line counts a guide tool as served and UseProfile as nothing', async () => {
    const started = await start('stdio', coreToolSets, [
      '--system-type=onprem',
      '--profile=full',
      '--deny-actions=FindGuide,UseProfile,GetSqlQuery',
    ]);
    await started.stop();
    assert.ok(
      started.stderr.some((line) =>
        line.includes('(matching nothing here: UseProfile, GetSqlQuery)'),
      ),
      started.stderr.join('\n'),
    );
  });

  it('where UseProfile is served, the start line names no entry that names it, in any list', async () => {
    for (const transport of TRANSPORTS) {
      for (const family of ['core', 'compact'] as const) {
        for (const profile of ['tiny', 'support']) {
          // Compact's switch is HandlerHelp's use_profile (spec §7).
          const entries =
            family === 'core'
              ? ([
                  ['deny-actions', 'UseProfile', false],
                  ['deny-actions', 'Use*', false],
                  ['script-only-actions', 'UseProfile', false],
                  ['script-only-actions', 'Use*', false],
                  ['allow-actions', 'UseProfile', true],
                ] as const)
              : ([
                  ['deny-actions', 'HandlerHelp.use_profile', false],
                  ['deny-actions', 'HandlerHelp', false],
                  ['script-only-actions', 'HandlerHelp.use_profile', false],
                  ['allow-actions', 'HandlerHelp.use_profile', true],
                ] as const);
          for (const [list, entry, switches] of entries) {
            const where = `${family} ${transport} ${profile} ${list} ${entry}`;
            const started = await start(transport, FAMILIES[family], [
              '--system-type=onprem',
              `--profile=${profile}`,
              // The data tool: one entry that does match nothing here.
              `--${list}=${entry},GetSqlQuery`,
            ]);
            try {
              const { tools } = await served(started).listTools();
              assert.equal(
                tools.some((tool) =>
                  family === 'core'
                    ? tool.name === 'UseProfile'
                    : tool.name === 'HandlerHelp' &&
                      JSON.stringify(tool.inputSchema).includes(
                        '"use_profile"',
                      ),
                ),
                switches,
                where,
              );
              assert.ok(
                started.stderr.some((line) =>
                  line.includes(
                    `${list} 2 (matching nothing here: GetSqlQuery)`,
                  ),
                ),
                `${where}: ${started.stderr.join('\n')}`,
              );
            } finally {
              await started.stop();
            }
          }
        }
      }
    }
  });

  it('tiny is empty by itself where neither scripts nor guides are served', () => {
    const toolsOf = (scriptRuns: boolean, guideTools: boolean) =>
      profileTools(
        coreToolSets.ro,
        'stdio',
        { dataTools: false },
        { resourceTools: false, guideTools, scriptRuns },
        tinyProfileOptions('stdio'),
      ).size;
    assert.equal(toolsOf(false, false), 0);
    assert.ok(toolsOf(true, false) > 0);
    assert.ok(toolsOf(false, true) > 0);
  });
});

// ---------------------------------------------------------------- FindTool --

const Card = z.object({
  name: z.string(),
  call: z.string().optional(),
  route: z
    .object({
      field: z.string(),
      value: z.string(),
      script_only: z.boolean().optional(),
    })
    .optional(),
});
const Listed = z.object({
  properties: z.record(
    z.string(),
    z.object({ enum: z.array(z.string()).optional() }),
  ),
});
/** Modes of compact tools, and words of reads and of writes. */
const QUERIES = [
  'FORM_BODY',
  'METHODS',
  'node_structure',
  'enhancements',
  'where_used',
  'create class',
  'delete',
  'activate',
];

describe('FindTool names what the set and the profile serve now', () => {
  for (const family of ['core', 'compact'] as const) {
    const writes = writesOf(family);
    /** A read and a tool of every `ro` start, its mode on compact. */
    const [read, query] =
      family === 'core'
        ? ['GetSourcePart', 'GetSourcePart']
        : ['HandlerRead', 'FORM_BODY'];
    // Compact's FindTool and UseProfile are HandlerHelp's find_tool and
    // use_profile; FindTool's `action` is its `task` (spec §7, SC13).
    const [finder, facet, switcher] =
      family === 'core'
        ? (['FindTool', 'action', 'UseProfile'] as const)
        : (['HandlerHelp', 'task', 'HandlerHelp'] as const);
    const findArgs = (args: Record<string, unknown>) =>
      family === 'core' ? args : { action: 'find_tool', ...args };
    const switchArgs = (args: Record<string, unknown>) =>
      family === 'core' ? args : { action: 'use_profile', ...args };
    for (const transport of TRANSPORTS) {
      for (const set of ['ro', 'rw'] as const) {
        it(`${family}, ${transport}, ${set}: at the default profile and after each switch`, async () => {
          const started = await start(transport, FAMILIES[family], [
            '--system-type=onprem',
            ...(transport === 'stdio' ? [`--env-path=${envFile}`] : []),
            `--set=${set}`,
          ]);
          try {
            const client = served(started);
            const { scriptTools } = await surfaceOf(client);
            const listed = (await client.listTools()).tools;
            const find = listed.find((tool) => tool.name === finder);
            assert.ok(find !== undefined);
            const actions =
              z
                .object({
                  properties: z.record(
                    z.string(),
                    z.object({ enum: z.array(z.string()).optional() }),
                  ),
                })
                .parse(find.inputSchema).properties[facet]?.enum ?? [];
            assert.ok(actions.length > 3, actions.join());
            const handle =
              transport === 'stdio'
                ? {}
                : z
                    .object({ state_handle: z.string() })
                    .parse(
                      JSON.parse(
                        (
                          await callOf(
                            client,
                            family === 'core'
                              ? 'SessionOpen'
                              : 'HandlerSession',
                            family === 'core' ? {} : { action: 'open' },
                          )
                        ).text,
                      ),
                    );
            /** Every card found, checked against the `model`'s tools now. */
            const cardsOf = async (
              model: ReadonlySet<string>,
              label: string,
            ) => {
              const found = new Map<string, z.infer<typeof Card>>();
              for (const args of [
                ...actions.map((action) => ({ [facet]: action })),
                ...QUERIES.map((each) => ({ query: each })),
              ]) {
                const answer = await callOf(
                  client,
                  finder,
                  findArgs({ ...args, ...handle }),
                );
                assert.equal(answer.isError, false, answer.text);
                const { matches } = z
                  .object({ matches: z.array(Card) })
                  .parse(JSON.parse(answer.text));
                for (const card of matches) {
                  const at = `${label}: ${card.name} ${JSON.stringify(args)}`;
                  assert.ok(
                    model.has(card.name) || scriptTools.includes(card.name),
                    `${at} is served to no one`,
                  );
                  // A script's alone: marked by its call, its mode too.
                  assert.equal(
                    card.call === undefined,
                    model.has(card.name),
                    at,
                  );
                  if (card.route !== undefined && !model.has(card.name)) {
                    assert.equal(card.route.script_only, true, at);
                  }
                  found.set(card.name, card);
                }
              }
              if (set === 'ro') {
                assert.deepEqual(
                  writes.filter((name) => found.has(name)),
                  [],
                  label,
                );
              } else {
                assert.ok(
                  writes.some((name) => found.has(name)),
                  label,
                );
              }
              return found;
            };
            const one = async () => {
              const answer = await callOf(
                client,
                finder,
                findArgs({ query, ...handle }),
              );
              return z
                .object({ matches: z.array(Card) })
                .parse(JSON.parse(answer.text))
                .matches.find((card) => card.name === read);
            };
            // tiny: few tools for the model, the whole set behind scripts.
            const first = new Set(listed.map((tool) => tool.name));
            const cards = await cardsOf(first, 'the default start');
            assert.ok(cards.size > first.size, `${cards.size} found`);
            assert.ok((await one())?.call !== undefined);
            for (const name of ['read-code', 'support', 'tiny']) {
              const answer = await callOf(
                client,
                switcher,
                switchArgs({ name, ...handle }),
              );
              assert.equal(answer.isError, false, answer.text);
              const { tools } = z
                .object({ tools: z.array(z.string()) })
                .parse(JSON.parse(answer.text));
              await cardsOf(new Set(tools), name);
              if (name === 'read-code') {
                assert.ok(tools.includes(read), read);
                assert.equal((await one())?.call, undefined);
              }
            }
            assert.ok((await one())?.call !== undefined);
          } finally {
            await started.stop();
          }
        });

        it(`${family}, ${transport}, ${set}: under full nothing is a script’s alone`, async () => {
          const started = await start(transport, FAMILIES[family], [
            '--system-type=onprem',
            `--set=${set}`,
            '--profile=full',
          ]);
          try {
            const client = served(started);
            const model = (await client.listTools()).tools.map((t) => t.name);
            for (const each of QUERIES) {
              const answer = await callOf(
                client,
                finder,
                findArgs({ query: each }),
              );
              const { matches } = z
                .object({ matches: z.array(Card) })
                .parse(JSON.parse(answer.text));
              for (const card of matches) {
                assert.ok(model.includes(card.name), `${each}: ${card.name}`);
                assert.equal(card.call, undefined, card.name);
                assert.equal(card.route?.script_only, undefined, card.name);
              }
            }
          } finally {
            await started.stop();
          }
        });
      }
    }
  }
});

// --------------------------------------------------------------- the bound --

/** A tool's answer: whether it failed, and its text. */
async function callOf(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<{ readonly isError: boolean; readonly text: string }> {
  const answer = z
    .object({
      isError: z.boolean().optional(),
      content: z.array(z.object({ type: z.string(), text: z.string() })),
    })
    .parse(await client.callTool({ name, arguments: args }));
  return {
    isError: answer.isError === true,
    text: answer.content.map((each) => each.text).join('\n'),
  };
}

/**
 * A program that calls each of `calls` and returns, per call, `reached` for
 * an answer that is no error, else the refusal's words.
 */
const probe = (
  calls: ReadonlyArray<readonly [string, Record<string, unknown>]>,
): string => `
const out = [];
for (const [name, args] of ${JSON.stringify(calls)}) {
  try {
    const answer = await mcp.call(name, args);
    out.push([name, answer.isError ? 'error: ' + answer.content[0].text : 'reached']);
  } catch (error) {
    out.push([name, 'thrown: ' + error.message]);
  }
}
return out;
`;

const Outcome = z.array(z.tuple([z.string(), z.string()]));

const SETS = {
  core: {
    sets: coreToolSets,
    run: 'RunScript',
    runs: 'RunScripts',
  },
  compact: {
    sets: compactToolSets,
    // One tool, its run taking `runs`.
    run: 'HandlerScript',
    runs: 'HandlerScript',
  },
} as const;

/** The tools of `rw` a start of `ro` must never reach, for a script and for the model. */
function writesOf(family: 'core' | 'compact'): readonly string[] {
  const all = former(family, 'stdio', 'onprem');
  const ro = former(`${family}-ro`, 'stdio', 'onprem');
  return without(
    joined(all.tools, all.scriptTools),
    joined(ro.tools, ro.scriptTools, runtimeOf(all.tools)),
  );
}

describe('ro bounds the model, its scripts and its background runs', {
  skip: scriptRunsSupported()
    ? false
    : 'the running Node cannot launch the runner',
}, () => {
  for (const family of ['core', 'compact'] as const) {
    const { sets, run, runs } = SETS[family];
    const writes = writesOf(family);
    // Compact's switch is HandlerHelp's use_profile (spec §7).
    const switcher = family === 'core' ? 'UseProfile' : 'HandlerHelp';
    const switchArgs = (name: string) =>
      family === 'core' ? { name } : { action: 'use_profile', name };
    /** Every tool of `rw` alone, each with the arguments of a change, a background one too. */
    const tries: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
      ...writes.map((name): readonly [string, Record<string, unknown>] => [
        name,
        {
          object_type: 'CLASS',
          object_name: 'ZCL_SET_PROBE',
          class_name: 'ZCL_SET_PROBE',
          program_name: 'ZCL_SET_PROBE',
          package_name: 'ZSET_PROBE',
          background: true,
        },
      ]),
      [switcher, switchArgs('full')],
      // Compact's HandlerAbapGit is served under ro with its reads alone
      // (2026-12-26), and so is HandlerWrite (2026-12-25): their writes are
      // tried by action.
      ...(family === 'compact'
        ? ([
            [
              'HandlerAbapGit',
              {
                action: 'pull',
                repository_key: 'ZSET_PROBE',
                background: true,
              },
            ],
            ...(
              ['create', 'update', 'delete', 'lock', 'activate'] as const
            ).map(
              (action) =>
                [
                  'HandlerWrite',
                  {
                    action,
                    object_type: 'CLASS',
                    object_name: 'ZCL_SET_PROBE',
                    package_name: 'ZSET_PROBE',
                    description: 'Probe',
                    source_code: 'CLASS zcl_set_probe DEFINITION.',
                    lock_handle: 'SET_PROBE_HANDLE',
                  },
                ] as const,
            ),
          ] as const)
        : []),
    ];

    /** No way in is open under what `client` is served now. */
    async function holds(client: Client, label: string): Promise<void> {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      const before = standIn.requests.length;
      const sent = () =>
        standIn.requests
          .slice(before)
          .filter((request) => request.url.includes('SET_PROBE'));
      const refusedAll = (text: string, how: string) => {
        // Compact's run answers a list: the one run's document.
        const answer: unknown = JSON.parse(text);
        const document = z
          .object({ result: Outcome })
          .parse(
            family === 'core'
              ? answer
              : z.object({ runs: z.tuple([z.unknown()]) }).parse(answer)
                  .runs[0],
          );
        assert.equal(document.result.length, tries.length, `${label}, ${how}`);
        for (const [name, outcome] of document.result) {
          assert.notEqual(outcome, 'reached', `${label}, ${how}: ${name}`);
        }
      };
      // The model itself.
      assert.deepEqual(
        names.filter((name) => writes.includes(name)),
        [],
        label,
      );
      for (const [name, args] of tries) {
        if (name === switcher && !names.includes(name)) continue;
        assert.equal(
          (await callOf(client, name, args)).isError,
          true,
          `${label}, the model: ${name}`,
        );
      }
      /** One run of `script` by the family's run tool; compact's answers a list. */
      const oneRun = (script: string): Record<string, unknown> =>
        family === 'core' ? { script } : { action: 'run', runs: [{ script }] };
      const resultRead = family === 'core' ? '.result' : '.runs[0].result';
      if (names.includes(run)) {
        // A script, and a script it starts.
        const script = await callOf(client, run, oneRun(probe(tries)));
        assert.equal(script.isError, false, script.text);
        refusedAll(script.text, 'a script');
        const nested = await callOf(
          client,
          run,
          oneRun(`const answer = await mcp.call(${JSON.stringify(run)}, ${JSON.stringify(oneRun(probe(tries)))});
return JSON.parse(answer.content[0].text)${resultRead};`),
        );
        assert.equal(nested.isError, false, nested.text);
        refusedAll(nested.text, 'a nested script');
      }
      if (names.includes(runs)) {
        const several = await callOf(client, runs, {
          ...(family === 'compact' ? { action: 'run' } : {}),
          runs: [{ script: probe(tries) }, { script: probe(tries) }],
        });
        assert.equal(several.text.includes('"reached"'), false, several.text);
      }
      assert.deepEqual(sent(), [], `${label}: nothing of a write was sent`);
    }

    it(`${family}: the writes tried are real tools of rw`, () => {
      // Compact's three transport tools of the record are one (RENAMED);
      // HandlerAbapGit and HandlerWrite are served under ro too, their
      // writes tried by action.
      assert.ok(writes.length >= (family === 'core' ? 8 : 1), writes.join());
      for (const name of family === 'core'
        ? [
            'CreateClass',
            'UpdateSourcePart',
            'ActivateObjects',
            'DeleteProgram',
            'CreateTransport',
            'MoveTransportObjects',
            'PullAbapGitRepo',
            'PushAbapGitRepo',
          ]
        : ['HandlerTransport']) {
        assert.ok(writes.includes(name), name);
      }
      assert.deepEqual(
        writes.filter((name) => [...RUN_TOOLS, ...LOGOFFS].includes(name)),
        [],
      );
    });

    it(`${family}: under every profile given at the start`, async () => {
      for (const profile of ['tiny', 'full', ...SHIPPED]) {
        const started = await start('stdio', sets, [
          `--env-path=${envFile}`,
          '--system-type=onprem',
          `--profile=${profile}`,
        ]);
        try {
          await holds(served(started), profile);
        } finally {
          await started.stop();
        }
      }
    });

    it(`${family}: after a switch to every profile offered`, async () => {
      const started = await start('stdio', sets, [
        `--env-path=${envFile}`,
        '--system-type=onprem',
      ]);
      try {
        const client = served(started);
        for (const name of [...(await offered(client)), 'tiny']) {
          const answer = await callOf(client, switcher, switchArgs(name));
          assert.equal(answer.isError, false, answer.text);
          await holds(client, `switched to ${name}`);
        }
        for (const name of ['full', 'rw']) {
          const answer = await callOf(client, switcher, switchArgs(name));
          assert.equal(answer.isError, true, name);
        }
      } finally {
        await started.stop();
      }
    });

    it(`${family}: no list and no custom profile naming a write opens it`, async () => {
      const named = writes.join(',');
      const profiles = {
        mine: { 'allow-actions': [...writes, run] },
      };
      const CASES: ReadonlyArray<
        readonly [string, readonly string[], YamlConfig | null]
      > = [
        ['an exact allow', [`--allow-actions=${named},${run}`], null],
        [
          'an exact allow beside an open default, full',
          [
            `--allow-actions=${named}`,
            '--default-action=allow',
            '--profile=full',
          ],
          null,
        ],
        ['a script-only list', [`--script-only-actions=${named}`], null],
        [
          'a script-only list, full',
          ['--script-only-actions=*', '--profile=full'],
          null,
        ],
        ['a custom profile', ['--profile=mine'], { profiles }],
        [
          'a custom profile and an exact allow',
          ['--profile=mine', `--allow-actions=${named},${run}`],
          { profiles },
        ],
      ];
      for (const [label, argv, yaml] of CASES) {
        const started = await start(
          'stdio',
          sets,
          [`--env-path=${envFile}`, '--system-type=onprem', ...argv],
          yaml,
        );
        try {
          await holds(served(started), label);
        } finally {
          await started.stop();
        }
      }
      const only = await start(
        'stdio',
        sets,
        ['--system-type=onprem', '--profile=mine'],
        { profiles: { mine: { 'allow-actions': [...writes] } } },
      );
      assert.deepEqual(only.exits, [1]);
    });

    it(`${family}: a switch under rw does not lose the writes of a script (the set holds both ways)`, async () => {
      const started = await start('stdio', sets, [
        `--env-path=${envFile}`,
        '--system-type=onprem',
        '--set=rw',
      ]);
      try {
        const client = served(started);
        await callOf(client, switcher, switchArgs('support'));
        const surfaced = await surfaceOf(client);
        assert.deepEqual(
          without(writes, surfaced.scriptTools).filter((name) =>
            former(family, 'stdio', 'onprem').scriptTools.includes(name),
          ),
          [],
        );
      } finally {
        await started.stop();
      }
    });
  }

  it('compact: a batch records no write', async () => {
    const started = await start('stdio', compactToolSets, [
      `--env-path=${envFile}`,
      '--system-type=onprem',
      '--profile=full',
    ]);
    try {
      const client = served(started);
      const before = standIn.requests.length;
      const begun = await callOf(client, 'HandlerBatch', { action: 'begin' });
      assert.equal(begun.isError, false, begun.text);
      for (const [name, args] of [
        [
          'HandlerCreate',
          { object_type: 'CLASS', object_name: 'ZCL_SET_PROBE' },
        ],
        [
          'HandlerDelete',
          { object_type: 'CLASS', object_name: 'ZCL_SET_PROBE' },
        ],
      ] as const) {
        assert.equal((await callOf(client, name, args)).isError, true, name);
      }
      await callOf(client, 'HandlerBatch', { action: 'end' });
      assert.deepEqual(
        standIn.requests
          .slice(before)
          .filter((request) => request.url.includes('SET_PROBE')),
        [],
      );
    } finally {
      await started.stop();
    }
  });

  it('Streamable HTTP: a switch in a long session, and a script after it', async () => {
    const started = await start('http', coreToolSets, ['--system-type=onprem']);
    try {
      const client = served(started);
      const opened = await callOf(client, 'SessionOpen', {});
      const { state_handle } = z
        .object({ state_handle: z.string() })
        .parse(JSON.parse(opened.text));
      const writes = writesOf('core');
      const before = standIn.requests.length;
      for (const name of ['support', 'development', 'tiny']) {
        const answer = await callOf(client, 'UseProfile', {
          name,
          state_handle,
        });
        assert.equal(answer.isError, false, answer.text);
        const script = await callOf(client, 'RunScript', {
          state_handle,
          script: probe([
            ...writes.map(
              (each): readonly [string, Record<string, unknown>] => [
                each,
                { class_name: 'ZCL_SET_PROBE' },
              ],
            ),
          ]),
        });
        assert.equal(script.isError, false, script.text);
        assert.equal(script.text.includes('"reached"'), false, script.text);
      }
      const full = await callOf(client, 'UseProfile', {
        name: 'full',
        state_handle,
      });
      assert.equal(full.isError, true, full.text);
      assert.deepEqual(
        standIn.requests
          .slice(before)
          .filter((request) => request.url.includes('SET_PROBE')),
        [],
      );
      await callOf(client, 'SessionClose', { state_handle });
    } finally {
      await started.stop();
    }
  });
});
