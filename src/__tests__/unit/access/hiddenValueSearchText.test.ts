/**
 * A value an access list hides leaves the tool's search texts (#483): on
 * every compact tool narrowed by value, the keywords grouped under that
 * value and its item of the semantic sentence leave the `_meta` the tool is
 * listed with, and every other word stays. With nothing hidden the texts
 * are the table's own for the members the variant offers.
 *
 * Beside it the mechanism: a fixed narrowing names the values left as its
 * members, `listedTool` on a stated variant falls back to the definition's
 * own members, and a value with no words of its own never leaves a list
 * sentence empty, but for the edges pinned here.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import { compactToolSet } from '../../../../compact/src/launcher';
import {
  type DeniedActions,
  parseDeniedEntry,
} from '../../../lib/access/deniedActions';
import { NARROWINGS } from '../../../lib/access/narrowing';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { readAccessRestrictions } from '../../../lib/config/accessRestrictions';
import type {
  IHandlerGroup,
  SapEnvironment,
  ToolDefinition,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { listedTool } from '../../../lib/listedTool';
import { TOOL_SEARCH_META_KEY, toolSearchText } from '../../../lib/toolSearch';
import { restrictedStart } from '../../../lib/toolSet';

const denied = (...entries: string[]): DeniedActions =>
  entries.map((entry) => parseDeniedEntry(entry, 'test'));

/** The compact groups on Streamable HTTP (HandlerSession is served there) with `entries` denied. */
const compact = (...entries: string[]): IHandlerGroup[] =>
  withoutDenied(
    compactToolSet.groups(noConnectionContext(), 'http', { dataTools: true }),
    denied(...entries),
  );

/** The compact groups under `--allow-actions=<allowed>`. */
const allowing = (allowed: string): IHandlerGroup[] =>
  restrictedStart(
    compactToolSet,
    'http',
    { dataTools: true },
    readAccessRestrictions([`--allow-actions=${allowed}`], {}),
  ).registry.getHandlerGroups();

function definitionOf(
  groups: readonly IHandlerGroup[],
  name: string,
): ToolDefinition {
  for (const group of groups) {
    for (const entry of group.getHandlers()) {
      if (entry.toolDefinition.name === name) return entry.toolDefinition;
    }
  }
  throw new Error(`no tool ${name}`);
}

type SearchText = { keywords: readonly string[]; semantic: string };

/** The search texts `definition` is listed with where `environment` is stated (or none). */
function searchOf(
  definition: ToolDefinition,
  environment: SapEnvironment | undefined,
): SearchText {
  const listed = listedTool(definition, environment);
  assert.ok(listed.listed, `${definition.name} is listed`);
  const text = listed.search._meta?.[TOOL_SEARCH_META_KEY];
  assert.ok(text, `${definition.name} carries search texts`);
  return text;
}

/** One tool: its texts with nothing hidden, and with `entries` hidden. */
interface HiddenCase {
  readonly tool: string;
  readonly environment: SapEnvironment;
  readonly whole: SearchText;
  /** The deny entries that hide the value(s); none: `groups` hides them. */
  readonly entries: readonly string[];
  /** The groups the value is hidden in, where a deny list does not say it. */
  readonly groups?: () => IHandlerGroup[];
  readonly label: string;
  /** The keywords that leave; every other keyword of `whole` stays. */
  readonly absent: readonly string[];
  /** The phrases of the hidden value(s) that leave the sentence. */
  readonly phrases: readonly string[];
  readonly semantic: string;
}

const CASES: readonly HiddenCase[] = [
  {
    tool: 'HandlerGetData',
    environment: 'onprem',
    whole: {
      keywords: [
        'table contents',
        'rows',
        'data',
        'data preview',
        'SQL',
        'SELECT',
        'query',
        'SE16',
        'CDS view data',
      ],
      semantic:
        'Read data: show the rows of a table or CDS view or run an ABAP SQL SELECT.',
    },
    entries: ['HandlerGetData.sql'],
    label: 'HandlerGetData.sql denied',
    absent: ['SQL', 'SELECT', 'query'],
    phrases: ['run an ABAP SQL SELECT'],
    semantic: 'Read data: show the rows of a table or CDS view.',
  },
  {
    tool: 'HandlerGetData',
    environment: 'onprem',
    whole: {
      keywords: [
        'table contents',
        'rows',
        'data',
        'data preview',
        'SQL',
        'SELECT',
        'query',
        'SE16',
        'CDS view data',
      ],
      semantic:
        'Read data: show the rows of a table or CDS view or run an ABAP SQL SELECT.',
    },
    entries: [],
    groups: () => allowing('HandlerGetData.sql'),
    label: 'only HandlerGetData.sql granted',
    absent: ['table contents', 'data preview', 'SE16', 'CDS view data'],
    phrases: ['show the rows of a table or CDS view'],
    semantic: 'Read data: run an ABAP SQL SELECT.',
  },
  {
    tool: 'HandlerAbapGit',
    environment: 'onprem',
    whole: {
      keywords: [
        'abapGit',
        'git',
        'repository',
        'repo',
        'list',
        'read',
        'staging',
        'file',
        'checks',
        'external repository',
        'branches',
        'status',
        'link',
        'unlink',
        'pull',
        'push',
        'commit',
        'switch branch',
        'import',
        'export',
      ],
      semantic:
        "Read and change abapGit repositories: the linked list, a remote's branches, staging, files, checks, link, unlink, pull from the remote, push to the remote, and switch branches.",
    },
    entries: ['HandlerAbapGit.push'],
    label: 'HandlerAbapGit.push denied',
    absent: ['push', 'commit', 'export'],
    phrases: ['push to the remote'],
    semantic:
      "Read and change abapGit repositories: the linked list, a remote's branches, staging, files, checks, link, unlink, pull from the remote, and switch branches.",
  },
  {
    tool: 'HandlerAbapGit',
    environment: 'cloud',
    whole: {
      keywords: [
        'abapGit',
        'git',
        'repository',
        'repo',
        'list',
        'read',
        'staging',
        'file',
        'checks',
        'external repository',
        'branches',
        'modified objects',
        'error log',
        'status',
        'link',
        'unlink',
        'pull',
        'push',
        'commit',
        'import',
        'export',
        'branch info',
      ],
      semantic:
        "Read and change abapGit repositories: the linked list, a remote's branches, staging, files, checks, run logs, the modified objects, the branch info, link, unlink, pull from the remote, and push to the remote.",
    },
    entries: ['HandlerAbapGit.error_log'],
    label: 'HandlerAbapGit.error_log denied',
    absent: ['error log'],
    phrases: ['run logs'],
    semantic:
      "Read and change abapGit repositories: the linked list, a remote's branches, staging, files, checks, the modified objects, the branch info, link, unlink, pull from the remote, and push to the remote.",
  },
  {
    tool: 'HandlerBatch',
    environment: 'onprem',
    whole: {
      keywords: [
        'batch mode',
        'start batch',
        'send batch',
        'batch answers',
        'record calls',
        'batch',
      ],
      semantic:
        "Batch mode: record several independent calls, send the recorded calls together, and read the batch's answers.",
    },
    entries: ['HandlerBatch.begin'],
    label: 'HandlerBatch.begin denied',
    absent: ['start batch', 'record calls'],
    phrases: ['record several independent calls'],
    semantic:
      "Batch mode: send the recorded calls together and read the batch's answers.",
  },
  {
    tool: 'HandlerDebugBatch',
    environment: 'onprem',
    whole: {
      keywords: [
        'debugger batch',
        'record debugger calls',
        'batch',
        'debugger',
      ],
      semantic:
        'Debugger batch at the stopped program: record debugger calls, send the recorded calls together and read their answers.',
    },
    entries: ['HandlerDebugBatch.begin'],
    label: 'HandlerDebugBatch.begin denied',
    absent: ['record debugger calls'],
    phrases: ['record debugger calls'],
    semantic:
      'Debugger batch at the stopped program: send the recorded calls together and read their answers.',
  },
  {
    tool: 'HandlerSession',
    environment: 'onprem',
    whole: {
      keywords: [
        'long session',
        'open session',
        'close session',
        'keep session',
        'state handle',
        'stateful',
      ],
      semantic:
        'Long session: open one to keep the server instance and its SAP connection for the calls that carry its state_handle and close one to log its SAP session off.',
    },
    entries: ['HandlerSession.close'],
    label: 'HandlerSession.close denied',
    absent: ['close session'],
    phrases: ['close one'],
    semantic:
      'Long session: open one to keep the server instance and its SAP connection for the calls that carry its state_handle.',
  },
  {
    tool: 'HandlerDebugSession',
    environment: 'onprem',
    whole: {
      keywords: [
        'debug session',
        'start debugging',
        'listen',
        'attach',
        'debugger',
        'stop debugging',
      ],
      semantic:
        'A debug session of an ABAP program or AMDP method: check whether another debugger holds it, start it, wait for its debuggee, set the debugger settings, cancel an AMDP debuggee, stop listening for a debuggee, or end it.',
    },
    entries: [
      'HandlerDebugSession.listen',
      'HandlerDebugSession.attach',
      'HandlerDebugSession.start',
    ],
    label: 'HandlerDebugSession listen, attach and start denied',
    absent: ['start debugging', 'listen', 'attach'],
    phrases: ['start it'],
    semantic:
      'A debug session of an ABAP program or AMDP method: check whether another debugger holds it, wait for its debuggee, set the debugger settings, cancel an AMDP debuggee, stop listening for a debuggee, or end it.',
  },
  {
    tool: 'HandlerDebugSession',
    environment: 'onprem',
    whole: {
      keywords: [
        'debug session',
        'start debugging',
        'listen',
        'attach',
        'debugger',
        'stop debugging',
      ],
      semantic:
        'A debug session of an ABAP program or AMDP method: check whether another debugger holds it, start it, wait for its debuggee, set the debugger settings, cancel an AMDP debuggee, stop listening for a debuggee, or end it.',
    },
    // `start debugging` is attach's and start's too: it stays.
    entries: ['HandlerDebugSession.listen'],
    label: 'HandlerDebugSession.listen alone denied',
    absent: ['listen'],
    phrases: [],
    semantic:
      'A debug session of an ABAP program or AMDP method: check whether another debugger holds it, start it, wait for its debuggee, set the debugger settings, cancel an AMDP debuggee, stop listening for a debuggee, or end it.',
  },
  {
    tool: 'HandlerDebugStep',
    environment: 'onprem',
    whole: {
      keywords: [
        'step',
        'step into',
        'step over',
        'continue',
        'run to line',
        'debugger',
      ],
      semantic:
        'In the program stopped in the debugger: step through it or select a stack frame.',
    },
    entries: ['HandlerDebugStep.stepOver'],
    label: 'HandlerDebugStep.stepOver denied',
    absent: ['step over'],
    phrases: [],
    semantic:
      'In the program stopped in the debugger: step through it or select a stack frame.',
  },
  {
    tool: 'HandlerDebugBreakpoints',
    environment: 'onprem',
    whole: {
      keywords: [
        'breakpoint',
        'set breakpoint',
        'watchpoint',
        'debugger',
        'debug',
      ],
      semantic:
        'In the debugger, set breakpoints, list the breakpoints, remove a breakpoint, create a watchpoint, list watchpoints or remove a watchpoint.',
    },
    entries: [
      'HandlerDebugBreakpoints.createWatchpoint',
      'HandlerDebugBreakpoints.listWatchpoints',
      'HandlerDebugBreakpoints.deleteWatchpoint',
    ],
    label: 'HandlerDebugBreakpoints watchpoint operations denied',
    absent: ['watchpoint'],
    phrases: ['create a watchpoint', 'list watchpoints', 'remove a watchpoint'],
    semantic:
      'In the debugger, set breakpoints, list the breakpoints or remove a breakpoint.',
  },
  {
    tool: 'HandlerDebugMaintain',
    environment: 'onprem',
    whole: {
      keywords: [
        'call stack',
        'variables',
        'change variable',
        'debugger',
        'inspect',
      ],
      semantic:
        "For the program stopped in the debugger: show the call stack, show its variables, show the memory sizes, take a memory snapshot, preview a variable's data or change a variable.",
    },
    entries: ['HandlerDebugMaintain.setVariableValue'],
    label: 'HandlerDebugMaintain.setVariableValue denied',
    absent: ['change variable'],
    phrases: ['change a variable'],
    semantic:
      "For the program stopped in the debugger: show the call stack, show its variables, show the memory sizes, take a memory snapshot or preview a variable's data.",
  },
  {
    tool: 'HandlerLock',
    environment: 'onprem',
    whole: {
      keywords: [
        'lock',
        'lock object',
        'lock handle',
        'enqueue',
        'edit lock',
        'unlock',
        'release lock',
        'dequeue',
      ],
      semantic:
        "An object's edit lock: lock the object before changing it and get its lock handle or release the lock by its handle after changing it.",
    },
    // A lock needs its unlock: denying unlock leaves no lock either, so the
    // tool is left out. Denying lock leaves the unlock alone.
    entries: ['HandlerLock.lock'],
    label: 'HandlerLock.lock denied',
    absent: ['lock', 'lock object', 'enqueue', 'edit lock'],
    phrases: ['lock the object before changing it'],
    semantic:
      "An object's edit lock: release the lock by its handle after changing it.",
  },
];

describe('a hidden value leaves the tool search texts', () => {
  for (const c of CASES) {
    it(`${c.tool} on ${c.environment}, nothing hidden: the table's texts (${c.label})`, () => {
      assert.deepEqual(
        searchOf(definitionOf(compact(), c.tool), c.environment),
        c.whole,
        `${c.tool} whole on ${c.environment}`,
      );
    });

    it(`${c.label}: its words leave, every other word stays`, () => {
      const groups = c.groups?.() ?? compact(...c.entries);
      const { keywords, semantic } = searchOf(
        definitionOf(groups, c.tool),
        c.environment,
      );
      assert.deepEqual(
        keywords,
        c.whole.keywords.filter((keyword) => !c.absent.includes(keyword)),
        `${c.label} keywords`,
      );
      for (const phrase of c.phrases) {
        assert.equal(semantic.includes(phrase), false, `${c.label}: ${phrase}`);
      }
      assert.equal(semantic, c.semantic, `${c.label} semantic`);
    });
  }

  it('HandlerLock with nothing denied keeps its lock and unlock words on both variants', () => {
    const definition = definitionOf(compact(), 'HandlerLock');
    for (const environment of ['onprem', 'cloud'] as const) {
      const { keywords, semantic } = searchOf(definition, environment);
      for (const word of ['lock', 'enqueue', 'unlock', 'dequeue']) {
        assert.ok(
          keywords.includes(word),
          `HandlerLock ${environment} ${word}`,
        );
      }
      assert.ok(
        semantic.includes('release the lock by its handle'),
        `HandlerLock ${environment} unlock phrase`,
      );
    }
  });
});

describe('the members a narrowing names', () => {
  it('a narrowed fixed tool names the values left as its members', () => {
    const definition = definitionOf(
      compact('HandlerBatch.end'),
      'HandlerBatch',
    );
    assert.deepEqual(definition.members, ['begin', 'answers']);
  });

  it('an un-narrowed fixed tool names no members', () => {
    assert.equal(definitionOf(compact(), 'HandlerBatch').members, undefined);
  });

  it('HandlerGetData names its modes left: table without sql, sql alone when only sql is granted', () => {
    assert.deepEqual(
      definitionOf(compact('HandlerGetData.sql'), 'HandlerGetData').members,
      ['table'],
    );
    assert.deepEqual(
      definitionOf(allowing('HandlerGetData.sql'), 'HandlerGetData').members,
      ['sql'],
    );
  });

  it('HandlerLock names the actions left beside its object types', () => {
    const definition = definitionOf(compact('HandlerLock.lock'), 'HandlerLock');
    const onprem = definition.variants?.onprem.members ?? [];
    assert.ok(onprem.includes('unlock'), 'HandlerLock.lock: unlock stays');
    assert.equal(
      onprem.includes('lock'),
      false,
      'HandlerLock.lock: lock leaves',
    );
    assert.ok(onprem.includes('CLASS'), 'HandlerLock.lock: CLASS stays');
  });
});

describe('listedTool on a stated variant', () => {
  it('falls back to the definition’s own members where its variant states none', () => {
    const definition: ToolDefinition = {
      name: 'HandlerSystem',
      description: 'A tool.',
      inputSchema: z.object({}),
      members: ['where_used'],
    };
    const { keywords } = searchOf(definition, 'onprem');
    assert.deepEqual(keywords, ['where used', 'used by', 'references']);
  });
});

/** The values each tool's search entry may group, per the narrowing: its actions where it has them. */
function valuesOf(tool: string): readonly string[] {
  const narrowing = NARROWINGS.get(tool);
  assert.ok(narrowing, `${tool} is narrowed`);
  if (narrowing.actions !== undefined) return narrowing.actions;
  const values = new Set([
    ...narrowing.values('onprem'),
    ...narrowing.values('cloud'),
  ]);
  if (tool === 'HandlerGetData') values.add('table');
  return [...values];
}

describe('a value with a phrase of its own', () => {
  it('names the four values once without words by their own phrases, leaving no sentence empty', () => {
    const empty: string[] = [];
    for (const tool of new Set(CASES.map((c) => c.tool))) {
      for (const value of valuesOf(tool)) {
        const text = toolSearchText(tool, [value]);
        assert.ok(text, tool);
        if (text.semantic.endsWith(': .')) empty.push(`${tool}.${value}`);
      }
    }
    assert.deepEqual(empty, []);
    const phrases: Record<string, string> = {
      'HandlerAbapGit.modified_objects': 'the modified objects',
      'HandlerDebugMaintain.getMemorySizes': 'show the memory sizes',
      'HandlerDebugMaintain.createMemorySnapshot': 'take a memory snapshot',
      'HandlerDebugMaintain.getDataPreview': "preview a variable's data",
    };
    for (const [entry, phrase] of Object.entries(phrases)) {
      const [tool, value] = entry.split('.');
      assert.ok(tool !== undefined && value !== undefined, entry);
      const text = toolSearchText(tool, [value]);
      assert.ok(text, entry);
      assert.ok(text.semantic.includes(phrase), `${entry}: ${phrase}`);
    }
  });
});

describe('a tool narrowed to one operation promises only that operation', () => {
  it('HandlerDebugStep with only setStackPosition offered does not promise stepping', () => {
    const text = toolSearchText('HandlerDebugStep', ['setStackPosition']);
    assert.ok(text);
    assert.equal(text.keywords.includes('step'), false);
    assert.equal(text.semantic.includes('step'), false);
    assert.equal(
      text.semantic,
      'In the program stopped in the debugger: select a stack frame.',
    );
  });

  it('HandlerDebugStep with a step operation offered keeps "step"', () => {
    const text = toolSearchText('HandlerDebugStep', ['stepReturn']);
    assert.ok(text);
    assert.ok(text.keywords.includes('step'));
    assert.equal(
      text.semantic,
      'In the program stopped in the debugger: step through it.',
    );
  });

  it('HandlerDebugSession with only deleteDebuggee offered cancels an AMDP debuggee and does not end the session', () => {
    const text = toolSearchText('HandlerDebugSession', ['deleteDebuggee']);
    assert.ok(text);
    assert.equal(text.semantic.includes('end it'), false);
    assert.equal(text.keywords.includes('stop debugging'), false);
    assert.equal(
      text.semantic,
      'A debug session of an ABAP program or AMDP method: cancel an AMDP debuggee.',
    );
  });

  it('HandlerDebugSession with a session-ending operation offered keeps "end it"', () => {
    const text = toolSearchText('HandlerDebugSession', ['end']);
    assert.ok(text);
    assert.ok(text.semantic.includes('end it'));
    assert.equal(text.semantic.includes('cancel an AMDP debuggee'), false);
  });

  it('HandlerUpdatePartial with CLASS hidden drops "large class" and keeps "large program"', () => {
    const text = toolSearchText('HandlerUpdatePartial', [
      'INTERFACE',
      'PROGRAM',
      'INCLUDE',
      'FUNCTION_GROUP',
      'FUNCTION_MODULE',
    ]);
    assert.ok(text);
    assert.equal(text.keywords.includes('large class'), false);
    assert.ok(text.keywords.includes('large program'));
    assert.equal(text.semantic.includes('class'), false);
  });

  it('HandlerUpdatePartial with CLASS offered keeps "large class"', () => {
    const text = toolSearchText('HandlerUpdatePartial', ['CLASS']);
    assert.ok(text);
    assert.ok(text.keywords.includes('large class'));
    assert.equal(text.keywords.includes('large program'), false);
  });
});

describe('HandlerAbapGit on ABAP cloud', () => {
  it('lists branch info and no switch branch: the words follow the cloud set', () => {
    const { keywords, semantic } = searchOf(
      definitionOf(compact(), 'HandlerAbapGit'),
      'cloud',
    );
    assert.equal(keywords.includes('switch branch'), false);
    assert.equal(semantic.includes('switch branches'), false);
    assert.equal(keywords.includes('import'), true);
    assert.equal(
      semantic,
      "Read and change abapGit repositories: the linked list, a remote's branches, staging, files, checks, run logs, the modified objects, the branch info, link, unlink, pull from the remote, and push to the remote.",
    );
  });

  it('with push denied too, push, commit, export and its phrase leave', () => {
    const { keywords, semantic } = searchOf(
      definitionOf(compact('HandlerAbapGit.push'), 'HandlerAbapGit'),
      'cloud',
    );
    for (const word of ['push', 'commit', 'export', 'switch branch']) {
      assert.equal(keywords.includes(word), false, word);
    }
    assert.equal(semantic.includes('push to the remote'), false);
  });
});

describe('HandlerDebugSession.stopListener', () => {
  it('alone offered stops listening and does not end the session', () => {
    const text = toolSearchText('HandlerDebugSession', ['stopListener']);
    assert.ok(text);
    assert.equal(text.semantic.includes('end it'), false);
    assert.equal(
      text.semantic,
      'A debug session of an ABAP program or AMDP method: stop listening for a debuggee.',
    );
    assert.ok(text.keywords.includes('stop debugging'));
  });
});
