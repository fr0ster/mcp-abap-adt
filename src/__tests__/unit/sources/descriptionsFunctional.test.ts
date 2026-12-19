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
import type { ToolSetKind } from '../../../lib/config/binaries';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  SETS,
  type ServedTool,
  SYSTEM_TYPES,
  servedCatalog,
  TRANSPORTS,
} from '../descriptions/catalog';

const FORBIDDEN: ReadonlySet<string> = new Set([
  'not',
  'no',
  'never',
  'nothing',
  'none',
  'neither',
  'nor',
  'without',
  'cannot',
  "can't",
  "doesn't",
  "don't",
  "isn't",
  "won't",
  'instead',
  'formerly',
  'deprecated',
  'removed',
  'replaces',
  'migrate',
]);

/** A letter of any script, or an apostrophe (straight or typographic). */
function isWordCharacter(character: string): boolean {
  if (character === "'" || character === '’') return true;
  return character.toLowerCase() !== character.toUpperCase();
}

/** The description's word tokens, lower-cased, typographic apostrophes straightened. */
function wordsOf(text: string): string[] {
  const words: string[] = [];
  let current = '';
  for (const character of text) {
    if (isWordCharacter(character)) {
      current += character === '’' ? "'" : character;
      continue;
    }
    if (current !== '') words.push(current.toLowerCase());
    current = '';
  }
  if (current !== '') words.push(current.toLowerCase());
  return words;
}

/** A listed word, or any contracted negation (a token ending in n't). */
function isNegation(word: string): boolean {
  return FORBIDDEN.has(word) || word.endsWith("n't");
}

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
  'HandlerCreate',
  'HandlerUpdate',
  'HandlerUpdatePartial',
  'HandlerDelete',
  'HandlerActivate',
  'HandlerLock',
  'HandlerTransportCreate',
  'HandlerTransportSortAndCompress',
  'HandlerTransportMoveObjects',
  'HandlerTransportObject',
]);

/**
 * The tools that change the system without changing a repository object:
 * they run code (an ABAP Unit run, a class or program run, a debugger step,
 * stepping or ending a debuggee), set what a debugger keeps (breakpoints,
 * watchpoints, settings, a stack position, a variable, a listener, a memory
 * snapshot), schedule a profiler trace, or log a SAP session off, releasing
 * its locks. A read-only set guarantees that nothing in the system changes
 * (the owner's decision), so none carries `[read-only]` and no read-only set
 * serves one — but a script run's tools, which change the system only
 * through their set's tools and so change nothing in a read-only set
 * (`READ_ONLY_IN_READ_ONLY_SETS`). The tools that read a run's status or
 * result keep the marker.
 */
const CHANGES_THE_SYSTEM: ReadonlySet<string> = new Set([
  // An ABAP Unit run.
  'RunUnitTest',
  'RunCdsUnitTest',
  'RunProgramUnitTest',
  'RunFunctionGroupUnitTest',
  'RunFunctionModuleUnitTest',
  'RunAbapUnit',
  'HandlerUnitTestRun',
  // A run of a class or a program, and a profiler trace scheduled.
  'RuntimeRunClass',
  'RuntimeRunProgram',
  'RuntimeCreateProfilerTraceParameters',
  'HandlerProfileRun',
  'HandlerProfileSchedule',
  // A leftover SAP session logged off.
  'LogoffLeftoverSession',
  'HandlerLeftoverSessionLogoff',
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
  'HandlerDebugBatch',
  'HandlerDebugBreakpoints',
  'HandlerDebugMaintain',
  'HandlerDebugSession',
  'HandlerDebugStep',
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
  'HandlerScriptRun',
  'HandlerScriptRuns',
]);

/**
 * The tools that change the system only through the tools of their set (a
 * script run): in a read-only set, whose tools change nothing, they change
 * nothing either and carry `[read-only]`.
 */
const READ_ONLY_IN_READ_ONLY_SETS: ReadonlySet<string> = new Set([
  'RunScript',
  'RunScripts',
  'HandlerScriptRun',
  'HandlerScriptRuns',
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

/** Whether `tool` changes nothing in the system, and so must carry `[read-only]` (beside its `[runtime]`, `[debug]` or `[session]` marker). */
function mustBeMarkedReadOnly(
  tool: ServedTool,
  kind: ToolSetKind = 'core',
): boolean {
  return (
    readOnlyByName(tool.name) ||
    (kind.endsWith('-ro') && READ_ONLY_IN_READ_ONLY_SETS.has(tool.name))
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
    const marked = (name: string) => mustBeMarkedReadOnly(tool(name, 'x'));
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
      'HandlerDumpList',
      'HandlerProfileList',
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
      'HandlerUpdate',
      'HandlerLock',
      'HandlerTransportCreate',
      'RunUnitTest',
      'RunAbapUnit',
      'HandlerUnitTestRun',
      'RuntimeRunClass',
      'RuntimeRunProgram',
      'RuntimeCreateProfilerTraceParameters',
      'HandlerProfileRun',
      'HandlerProfileSchedule',
      'LogoffLeftoverSession',
      'HandlerLeftoverSessionLogoff',
      'DebugStep',
      'DebugSetBreakpoints',
      'DebugCreateWatchpoint',
      'DebugDeleteBreakpoint',
      'DebugBatchEnd',
      'HandlerDebugStep',
      'HandlerDebugBatch',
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

/**
 * The tools that a read-only set served until the owner decided that a
 * read-only set guarantees that nothing in the system changes: each runs
 * code, schedules a trace or logs a SAP session off. The full sets serve
 * them; no read-only set does.
 */
const LEFT_THE_READ_ONLY_SETS: Readonly<Record<string, ToolSetKind>> = {
  RuntimeRunClass: 'core',
  RuntimeRunProgram: 'core',
  RuntimeCreateProfilerTraceParameters: 'core',
  LogoffLeftoverSession: 'core',
  HandlerLeftoverSessionLogoff: 'compact',
};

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

describe('a read-only set serves only tools that change nothing in the system', () => {
  for (const kind of READ_ONLY_SETS) {
    it(`every tool ${kind} serves carries [read-only] and changes nothing in the system`, async () => {
      const tools = await everyServed(kind);
      assert.ok(tools.length > 10);
      const changing = tools
        .filter(
          (tool) =>
            !mustBeMarkedReadOnly(tool, kind) ||
            !tool.description.startsWith('[read-only]'),
        )
        .map((tool) => tool.name);
      assert.deepEqual({ set: kind, changing }, { set: kind, changing: [] });
    });
  }

  it('the tools that left the read-only sets carry no [read-only], are served by the full set and by no read-only set', async () => {
    const served = new Map<ToolSetKind, ServedTool[]>();
    for (const [kind] of SETS) served.set(kind, await everyServed(kind));
    const found = Object.entries(LEFT_THE_READ_ONLY_SETS).map(
      ([name, full]) => {
        const named = (kind: ToolSetKind) =>
          (served.get(kind) ?? []).filter((tool) => tool.name === name);
        return {
          name,
          inFull: named(full).length > 0,
          marked: named(full).some((tool) =>
            tool.description.startsWith('[read-only]'),
          ),
          inCoreRo: named('core-ro').length > 0,
          inCompactRo: named('compact-ro').length > 0,
        };
      },
    );
    assert.deepEqual(
      found,
      Object.keys(LEFT_THE_READ_ONLY_SETS).map((name) => ({
        name,
        inFull: true,
        marked: false,
        inCoreRo: false,
        inCompactRo: false,
      })),
    );
  });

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
