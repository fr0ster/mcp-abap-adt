/**
 * Every served tool's description is purely functional (spec §3, "Wording"):
 * what the tool does, its parameters and its result — no negation of tool
 * behaviour, no pointer to replaced or migrated work, no other tool of its set named, a
 * read tool marked `[read-only]`, a first sentence no other tool of its set
 * shares, and no vague subject ("an ABAP object", "an object", "a given …")
 * in it: it names the function on what the parameters name.
 *
 * The descriptions are taken as a client receives them: every set, every
 * transport, every system type, served by a `BaseMcpServer` with a batch
 * owner, so the sentence appended at registration is checked too.
 *
 * Words are split with plain code, no regular expression: letters and
 * apostrophes are word characters, anything else a separator.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';
import {
  isSessionAction,
  sessionReadOnly,
} from '../../../lib/compact/session/handleHandlerSession';
import type { ToolSetKind } from '../../../lib/config/binaries';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  SETS,
  type ServedTool,
  SYSTEM_TYPES,
  servedCatalog,
  TRANSPORTS,
} from '../descriptions/catalog';
import { isNegation, wordsOf } from '../descriptions/descriptionRules';

/**
 * The tools that change a repository object (source, metadata, transports):
 * they create, update, delete, activate, lock or unlock, move, add, remove or
 * sort. They are named by that verb first, with no family prefix, or listed in
 * `CHANGING_BY_NAME`. A tool that changes the system otherwise is listed in
 * `CHANGES_THE_SYSTEM`. Every other tool changes nothing in the system — the
 * meaning of the `-ro` binaries — and carries `[read-only]`: a read, a check,
 * an ATC run and its readers (the owner's decision), a debug session's reads,
 * a batch's start, send and answers.
 */
const CHANGING_VERBS = [
  'Create',
  'Update',
  'Delete',
  'Activate',
  'Lock',
  'Unlock',
  'Move',
  'Add',
  'Remove',
  'Sort',
  'Write',
];

/** The compact tools that change a repository object, named by a prefix and a verb. */
const CHANGING_BY_NAME: ReadonlySet<string> = new Set([
  'HandlerWrite',
  'HandlerTransport',
]);

/**
 * The tools that change the system without changing a repository object:
 * they run code (an ABAP Unit run, a class or program run, a debugger step,
 * stepping or ending a debuggee), set what a debugger keeps (breakpoints,
 * watchpoints, settings, a stack position, a variable, a listener, a memory
 * snapshot), schedule a profiler trace, or log a SAP session off, releasing
 * its locks. None carries `[read-only]`, in either set: the sets `ro` run
 * code too (the owner, 2026-12-19), and being in one is not being a read. A
 * script run is among them: its program reaches the run tools of its set.
 * The tools that read a run's status or result keep the marker.
 */
const CHANGES_THE_SYSTEM: ReadonlySet<string> = new Set([
  // An ABAP Unit run.
  'RunUnitTest',
  'RunCdsUnitTest',
  'RunProgramUnitTest',
  'RunFunctionGroupUnitTest',
  'RunFunctionModuleUnitTest',
  'RunAbapUnit',
  // A run of a class or a program, and a profiler trace scheduled.
  'RuntimeRunClass',
  'RuntimeRunProgram',
  'RuntimeCreateProfilerTraceParameters',
  // Compact's runs, the unit-test and ATC runs among them (2026-12-27).
  'HandlerRun',
  // A leftover SAP session logged off.
  'LogoffLeftoverSession',
  // The debugger: a session opened, changed or ended, a debuggee moved.
  'AmdpDebugCancel',
  'AmdpDebugSetBreakpoints',
  'AmdpDebugStart',
  'AmdpDebugStep',
  'AmdpDebugStop',
  'DebugBatchEnd',
  'DebugCreateMemorySnapshot',
  'DebugCreateWatchpoint',
  'DebugDeleteBreakpoint',
  'DebugDeleteWatchpoint',
  'DebugSetBreakpoints',
  'DebugSetSettings',
  'DebugSetStackPosition',
  'DebugSetVariable',
  'DebugStartListener',
  'DebugStepToLine',
  'DebugStep',
  'DebugStop',
  'DebugTakeOverListener',
  'DebugTerminate',
  'HandlerDebug',
  // abapGit: a link, its removal, a pull, a push, a branch switch, and the
  // read of a branch SAP answers by linking and unlinking the repository.
  'LinkAbapGitRepo',
  'UnlinkAbapGitRepo',
  'PullAbapGitRepo',
  'PushAbapGitRepo',
  'SwitchAbapGitBranch',
  'GetAbapGitBranchInfo',
  'HandlerAbapGit',
  // A script run, in the sets that change the system: its program calls
  // their writes.
  'RunScript',
  'RunScripts',
  'HandlerScript',
]);

/** Whether `name` begins with the word `word`: the next letter, if any, starts a new word. */
function startsWithWord(name: string, word: string): boolean {
  if (!name.startsWith(word)) return false;
  const next = name.charAt(word.length);
  return next === '' || next === next.toUpperCase();
}

/**
 * The tools named by a changing verb that change nothing in the system: a
 * read envelope and a script resource live on the MCP host.
 */
const READ_ONLY_BY_NAME: ReadonlySet<string> = new Set([
  'CreateReadEnvelope',
  'WriteResource',
  'WriteScript',
]);

/** Whether the tool named `name` changes a repository object. */
function changesRepositoryObject(name: string): boolean {
  if (READ_ONLY_BY_NAME.has(name)) return false;
  return (
    CHANGING_BY_NAME.has(name) ||
    CHANGING_VERBS.some((verb) => startsWithWord(name, verb))
  );
}

/** Whether the tool named `name` must carry `[read-only]`: it changes nothing in the system. */
function readOnlyByName(name: string): boolean {
  return !changesRepositoryObject(name) && !CHANGES_THE_SYSTEM.has(name);
}

/**
 * The tools that serve their reads alone in a read-only set: there they
 * change nothing (compact's HandlerAbapGit, 2026-12-26; HandlerWrite's
 * read half, its delete_check, validate, binding_types and activation reads).
 */
const READS_ALONE_UNDER_RO: ReadonlySet<string> = new Set([
  'HandlerAbapGit',
  'HandlerWrite',
]);

/** The values of `tool`'s `action` enum as `tools/list` publishes it; none where it has no such enum. */
function servedActions(tool: ServedTool): string[] {
  const schema = tool.inputSchema;
  if (typeof schema !== 'object' || schema === null) return [];
  const properties: unknown = Reflect.get(schema, 'properties');
  if (typeof properties !== 'object' || properties === null) return [];
  const action: unknown = Reflect.get(properties, 'action');
  if (typeof action !== 'object' || action === null) return [];
  const values: unknown = Reflect.get(action, 'enum');
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : [];
}

/**
 * Compact's `HandlerSession` is marked by the actions it serves: stdio's
 * `leftover_logoff` ends a SAP session, which frees its locks, so a
 * definition serving it is unmarked; the long session's is marked.
 */
const sessionMarked = (tool: ServedTool): boolean =>
  sessionReadOnly(servedActions(tool).filter(isSessionAction));

/** Whether `tool` logs a SAP session off: compact's `HandlerSession` serving `leftover_logoff`. */
const logsSessionsOff = (tool: ServedTool): boolean =>
  tool.name === 'HandlerSession' &&
  servedActions(tool).includes('leftover_logoff');

/** Whether `tool`, served in `kind`, changes nothing in the system, and so must carry `[read-only]` (beside its `[runtime]`, `[debug]` or `[session]` marker). */
function mustBeMarkedReadOnly(tool: ServedTool, kind: ToolSetKind): boolean {
  if (tool.name === 'HandlerSession') return sessionMarked(tool);
  return (
    readOnlyByName(tool.name) ||
    (kind.endsWith('-ro') && READS_ALONE_UNDER_RO.has(tool.name))
  );
}

/** The identifiers of `text`: runs of letters, digits and underscores. */
function identifiersOf(text: string): string[] {
  const identifiers: string[] = [];
  let current = '';
  for (const character of text) {
    const word =
      character === '_' ||
      (character >= '0' && character <= '9') ||
      character.toLowerCase() !== character.toUpperCase();
    if (word) {
      current += character;
      continue;
    }
    if (current !== '') identifiers.push(current);
    current = '';
  }
  if (current !== '') identifiers.push(current);
  return identifiers;
}

/**
 * The first sentence of `text`: up to the first `.`, `!` or `?` followed by
 * white space or the end — "e.g." and "i.e." do not end it.
 */
function firstSentence(text: string): string {
  const characters = [...text];
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index] as string;
    if (character !== '.' && character !== '!' && character !== '?') continue;
    const next = characters[index + 1];
    if (next !== undefined && next !== ' ' && next !== '\n') continue;
    const sentence = characters.slice(0, index + 1).join('');
    if (sentence.endsWith('e.g.') || sentence.endsWith('i.e.')) continue;
    return sentence;
  }
  return text;
}

/** The vague subjects a first sentence must not be built around. */
const VAGUE_SUBJECTS = ['an abap object', 'an object', 'a given'];

/** Every tool `kind`'s set serves, on every transport and system type, each once. */
async function everyServed(kind: ToolSetKind): Promise<ServedTool[]> {
  const set = SETS.find(([each]) => each === kind)?.[1];
  if (set === undefined) throw new Error(`no set ${kind}`);
  const tools = new Map<string, ServedTool>();
  for (const transport of TRANSPORTS) {
    for (const systemType of SYSTEM_TYPES) {
      for (const tool of await servedCatalog(set, transport, systemType)) {
        const key = `${tool.name}\u0000${tool.description}`;
        if (!tools.has(key)) tools.set(key, tool);
      }
    }
  }
  return [...tools.values()];
}

describe('tool descriptions are purely functional', () => {
  it('splits words with letters and apostrophes, everything else a separator', () => {
    assert.deepEqual(wordsOf("Doesn't lock; (not)-given, can’t x2y"), [
      "doesn't",
      'lock',
      'not',
      'given',
      "can't",
      'x',
      'y',
    ]);
  });

  it('reads every contracted negation, straight or curly, in any case', () => {
    assert.deepEqual(
      wordsOf("wouldn’t SHOULDN'T Aren’t WASN'T hasn't Doesn’t").map(
        isNegation,
      ),
      [true, true, true, true, true, true],
    );
    assert.deepEqual(wordsOf("NOT Never NOTHING tool's runs").map(isNegation), [
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('reads identifiers, first sentences and read tools with plain code', () => {
    assert.deepEqual(identifiersOf('names GetClass_x, (DebugBatchEnd)-done'), [
      'names',
      'GetClass_x',
      'DebugBatchEnd',
      'done',
    ]);
    assert.equal(
      firstSentence('Reads X (e.g. Y). Then Z.'),
      'Reads X (e.g. Y).',
    );
    assert.equal(firstSentence('No end'), 'No end');
    const tool = (name: string, description: string): ServedTool => ({
      name,
      description,
      parameters: [],
      search: undefined,
      inputSchema: {},
      outputSchema: undefined,
    });
    const marked = (name: string) =>
      mustBeMarkedReadOnly(tool(name, 'x'), 'core');
    for (const name of [
      'GetClass',
      'GetBackgroundRun',
      'DebugGetStack',
      'MemorySnapshotList',
      'DebugWait',
      'DebugBatchBegin',
      'RunATC',
      'GetATCRunStatus',
      'GetATCFindings',
      'ListATCResults',
      'GetATCResult',
      'GetUnitTestStatus',
      'DiscardBackgroundRun',
      'ListLeftoverSessions',
      'DebugBatchAnswers',
      'HandlerBatch',
      'HandlerFeed',
      // Every action a read since the runs went to HandlerRun (2026-12-27).
      'HandlerTest',
      'Getaway',
    ]) {
      assert.deepEqual([name, marked(name)], [name, true]);
    }
    for (const name of [
      'UpdateClass',
      'CreateClass',
      'DeleteClass',
      'ActivateClass',
      'MoveTransportObjects',
      'RemoveTransportObject',
      'HandlerWrite',
      'HandlerTransport',
      'RunUnitTest',
      'RunAbapUnit',
      'RuntimeRunClass',
      'RuntimeRunProgram',
      'RuntimeCreateProfilerTraceParameters',
      'HandlerRun',
      'LogoffLeftoverSession',
      'DebugStep',
      'DebugSetBreakpoints',
      'DebugCreateWatchpoint',
      'DebugDeleteBreakpoint',
      'DebugBatchEnd',
      'HandlerDebug',
    ]) {
      assert.deepEqual([name, marked(name)], [name, false]);
    }
  });

  for (const [kind] of SETS) {
    it(`every served tool of ${kind} states only what it does, its parameters and its result`, async () => {
      const tools = await everyServed(kind);
      const names = new Set(tools.map((tool) => tool.name));
      const negations: string[] = [];
      const otherTools: string[] = [];
      const unmarked: string[] = [];
      const vague: string[] = [];
      const firstSentences = new Map<string, string[]>();
      const add = (list: string[], finding: string) => {
        if (!list.includes(finding)) list.push(finding);
      };
      for (const tool of tools) {
        const first = firstSentence(tool.description);
        // Ignore the glossary's type tags when matching the SearchSource
        // purpose sentence, which describes what the caller knows.
        const searchSourcePurpose =
          tool.name === 'SearchSource' &&
          wordsOf(first)
            .filter((word) => word !== 'devc' && word !== 'prog')
            .join(' ') ===
            'read only searches the abap source of packages for a text for when it is not known in which object include or unit the text is';
        const functionalText = searchSourcePurpose
          ? tool.description.slice(first.length)
          : tool.description;
        for (const word of new Set(wordsOf(functionalText))) {
          if (isNegation(word)) add(negations, `${tool.name}: "${word}"`);
        }
        for (const identifier of new Set(identifiersOf(tool.description))) {
          // A run tool names the tool that lists the ready scripts (owner,
          // 2026-12-20): a list in its description is cut by a client.
          if (identifier === 'FindScript' && isRunTool(tool.name)) continue;
          if (identifier !== tool.name && names.has(identifier)) {
            add(otherTools, `${tool.name}: ${identifier}`);
          }
        }
        if (
          mustBeMarkedReadOnly(tool, kind) !==
          tool.description.startsWith('[read-only]')
        ) {
          add(unmarked, tool.name);
        }
        const lower = ` ${first.toLowerCase()}`;
        for (const subject of VAGUE_SUBJECTS) {
          if (
            lower.includes(` ${subject} `) ||
            lower.includes(` ${subject}:`)
          ) {
            add(vague, `${tool.name}: "${subject}"`);
          }
        }
        const sharing = firstSentences.get(first.toLowerCase()) ?? [];
        if (!sharing.includes(tool.name)) sharing.push(tool.name);
        firstSentences.set(first.toLowerCase(), sharing);
      }
      const shared = [...firstSentences.entries()]
        .filter(([, sharing]) => sharing.length > 1)
        .map(([sentence, sharing]) => `${sharing.join(', ')}: "${sentence}"`);
      assert.ok(tools.length > 10);
      assert.deepEqual(
        {
          set: kind,
          negations,
          otherTools,
          unmarked,
          vague,
          shared,
        },
        {
          set: kind,
          negations: [],
          otherTools: [],
          unmarked: [],
          vague: [],
          shared: [],
        },
      );
    });
  }
});

/** Whether `name` starts a script run by its URI. */
function isRunTool(name: string): boolean {
  return ['RunScript', 'RunScripts', 'HandlerScript'].includes(name);
}

/**
 * The handler sources that declare a tool, a set serving it or not (the low
 * ones aside): walked in the repository's `src/handlers`, so a handler the
 * test build did not compile is required, and fails, rather than skipped.
 * The build compiles every one (`tsconfig.node-test.json`, `include`).
 */
function handlerFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    // The low handlers are internals of compact and high, listed by no set.
    if (entry.isDirectory()) {
      if (entry.name !== 'low') files.push(...handlerFiles(path));
    } else if (entry.name.startsWith('handle') && entry.name.endsWith('.ts')) {
      files.push(path);
    }
  }
  return files;
}

describe('every declared tool carries [read-only] when it changes nothing in the system', () => {
  it('holds for each TOOL_DEFINITION under src/handlers, the unserved ones too', () => {
    const wrong: string[] = [];
    let seen = 0;
    const sources = join(repositoryRoot(__dirname), 'src', 'handlers');
    const compiled = join(__dirname, '../../../handlers');
    for (const file of handlerFiles(sources)) {
      const source = relative(sources, file);
      const module = require(
        join(compiled, `${source.slice(0, -'.ts'.length)}.js`),
      ) as {
        TOOL_DEFINITION?: { name?: unknown; description?: unknown };
      };
      const definition = module.TOOL_DEFINITION;
      if (
        typeof definition?.name !== 'string' ||
        typeof definition.description !== 'string'
      ) {
        continue;
      }
      seen += 1;
      const marked = readOnlyByName(definition.name);
      if (marked !== definition.description.startsWith('[read-only]')) {
        wrong.push(definition.name);
      }
    }
    assert.ok(seen > 100);
    assert.deepEqual(wrong, []);
  });
});

/** The read-only sets. */
const READ_ONLY_SETS: readonly ToolSetKind[] = ['core-ro', 'compact-ro'];

/** The tools of a check run the owner keeps read-only. */
const READ_ONLY_CHECK_RUN = [
  'RunATC',
  'GetATCRunStatus',
  'GetATCFindings',
  'ListATCResults',
  'GetATCResult',
];

/**
 * What both `ro` sets serve and is no read: the tools that debug or run code
 * (owner, 2026-12-19: writing code is `rw`, running it is `ro`), and the
 * abapGit branch info, which links and unlinks to answer and changes no
 * development object (spec §12.8, as compact's `branch_info`).
 */
const RUNS_CODE: ReadonlySet<string> = new Set([
  'RuntimeRunClass',
  'RuntimeRunProgram',
  'RuntimeCreateProfilerTraceParameters',
  'RunUnitTest',
  'RunCdsUnitTest',
  'RunProgramUnitTest',
  'RunFunctionGroupUnitTest',
  'RunFunctionModuleUnitTest',
  'RunAbapUnit',
  'RunScript',
  'RunScripts',
  'HandlerRun',
  'HandlerScript',
  // A session ended at SAP, which frees its locks.
  'LogoffLeftoverSession',
  // A branch read by linking the repository and removing the link.
  'GetAbapGitBranchInfo',
]);
const debugsOrRuns = (name: string): boolean =>
  RUNS_CODE.has(name) ||
  ['Debug', 'AmdpDebug', 'HandlerDebug'].some((prefix) =>
    name.startsWith(prefix),
  );

describe('a ro set serves the reads, and what debugs or runs code', () => {
  for (const kind of READ_ONLY_SETS) {
    it(`every tool ${kind} serves but what debugs or runs code is a read, tagged [read-only]`, async () => {
      const tools = await everyServed(kind);
      assert.ok(tools.length > 10);
      const changing = tools
        .filter(
          (tool) =>
            !debugsOrRuns(tool.name) &&
            !logsSessionsOff(tool) &&
            (!mustBeMarkedReadOnly(tool, kind) ||
              !tool.description.startsWith('[read-only]')),
        )
        .map((tool) => tool.name);
      assert.deepEqual({ set: kind, changing }, { set: kind, changing: [] });
    });
  }

  it('the ATC run and its readers stay read-only: core-ro serves them, marked', async () => {
    const tools = await everyServed('core-ro');
    assert.deepEqual(
      READ_ONLY_CHECK_RUN.map((name) => {
        const named = tools.filter((tool) => tool.name === name);
        return [
          name,
          named.length > 0 &&
            named.every((tool) => tool.description.startsWith('[read-only]')),
        ];
      }),
      READ_ONLY_CHECK_RUN.map((name) => [name, true]),
    );
  });
});
