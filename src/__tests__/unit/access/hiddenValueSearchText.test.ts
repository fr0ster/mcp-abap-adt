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

/** HandlerWrite's search keywords with nothing hidden (`tools/tool-search.json`). */
const HANDLER_WRITE_KEYWORDS = [
  'activate',
  'activation',
  'mass activation',
  'inactive objects',
  'several objects',
  'class',
  'interface',
  'program',
  'report',
  'table',
  'structure',
  'CDS view',
  'DDL',
  'domain',
  'data element',
  'function module',
  'function group',
  'BAPI',
  'behavior definition',
  'metadata extension',
  'service definition',
  'service binding',
  'package',
  'create',
  'new',
  'add',
  'generate',
  'message class',
  'MSAG',
  'T100',
  'message text',
  'message number',
  'update',
  'change',
  'modify',
  'edit',
  'write',
  'fix',
  'save',
  'source code',
  'patch',
  'unified diff',
  'change one method',
  'edit part of the source',
  'source part',
  'partial update',
  'large class',
  'large program',
  'delete',
  'drop',
  'erase',
  'deletion check',
  'can it be deleted',
  'before delete',
  'deletable',
  'dependencies',
  'lock',
  'lock object',
  'lock handle',
  'enqueue',
  'edit lock',
  'unlock',
  'release lock',
  'dequeue',
  'validate',
  'check name',
  'before create',
  'name check',
  'service binding types',
  'binding types',
  'OData V2',
  'OData V4',
  'validate service binding',
  'check before create',
  'activation run status',
  'activation results',
];

const HANDLER_WRITE_SEMANTIC =
  "Change ABAP objects by action: create a new object, write an object's source or one part of it by a diff, under its lock, delete an object, ask whether an object can be deleted, lock an object before changing it, release its lock by the handle after changing it, activate one object or several together, check a new object's name before creating it, list the service binding types, and read an activation run's status and results.";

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

/** HandlerDebug's whole search texts, every action offered. */
const DEBUG_KEYWORDS = [
  'debugger',
  'debug',
  'debug session',
  'start debugging',
  'stop debugging',
  'listen',
  'attach',
  'breakpoint',
  'set breakpoint',
  'watchpoint',
  'step',
  'step into',
  'step over',
  'continue',
  'run to line',
  'call stack',
  'variables',
  'change variable',
  'inspect',
  'debugger batch',
  'record debugger calls',
];
const DEBUG_SEMANTIC =
  "The debugger of an ABAP program or AMDP method: check whether another debugger holds it, start it, wait for its debuggee, set the debugger settings, set breakpoints, list the breakpoints, remove a breakpoint, create a watchpoint, list watchpoints, remove a watchpoint, step through the stopped program, select a stack frame, show the call stack, show its variables, show the memory sizes, take a memory snapshot, preview a variable's data, change a variable, cancel an AMDP debuggee, stop listening for a debuggee, record debugger calls and send them together, or end it.";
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
        'Sessions of this server: open a long session to keep the server instance and its SAP connection for the calls that carry its state_handle and close a long session to log its SAP session off.',
    },
    entries: ['HandlerSession.close'],
    label: 'HandlerSession.close denied',
    absent: ['close session'],
    phrases: ['close a long session'],
    semantic:
      'Sessions of this server: open a long session to keep the server instance and its SAP connection for the calls that carry its state_handle.',
  },
  {
    tool: 'HandlerDebug',
    environment: 'onprem',
    whole: {
      keywords: DEBUG_KEYWORDS,
      semantic: DEBUG_SEMANTIC,
    },
    entries: [
      'HandlerDebug.listen',
      'HandlerDebug.attach',
      'HandlerDebug.start',
    ],
    label: 'HandlerDebug listen, attach and start denied',
    absent: ['start debugging', 'listen', 'attach'],
    phrases: ['start it'],
    semantic:
      "The debugger of an ABAP program or AMDP method: check whether another debugger holds it, wait for its debuggee, set the debugger settings, set breakpoints, list the breakpoints, remove a breakpoint, create a watchpoint, list watchpoints, remove a watchpoint, step through the stopped program, select a stack frame, show the call stack, show its variables, show the memory sizes, take a memory snapshot, preview a variable's data, change a variable, cancel an AMDP debuggee, stop listening for a debuggee, record debugger calls and send them together, or end it.",
  },
  {
    tool: 'HandlerDebug',
    environment: 'onprem',
    whole: {
      keywords: DEBUG_KEYWORDS,
      semantic: DEBUG_SEMANTIC,
    },
    entries: [
      'HandlerDebug.create_watchpoint',
      'HandlerDebug.list_watchpoints',
      'HandlerDebug.delete_watchpoint',
    ],
    label: 'HandlerDebug watchpoint actions denied',
    absent: ['watchpoint'],
    phrases: ['create a watchpoint', 'list watchpoints', 'remove a watchpoint'],
    semantic:
      "The debugger of an ABAP program or AMDP method: check whether another debugger holds it, start it, wait for its debuggee, set the debugger settings, set breakpoints, list the breakpoints, remove a breakpoint, step through the stopped program, select a stack frame, show the call stack, show its variables, show the memory sizes, take a memory snapshot, preview a variable's data, change a variable, cancel an AMDP debuggee, stop listening for a debuggee, record debugger calls and send them together, or end it.",
  },
  {
    tool: 'HandlerDebug',
    environment: 'onprem',
    whole: {
      keywords: DEBUG_KEYWORDS,
      semantic: DEBUG_SEMANTIC,
    },
    entries: ['HandlerDebug.set_variable_value'],
    label: 'HandlerDebug.set_variable_value denied',
    absent: ['change variable'],
    phrases: ['change a variable'],
    semantic:
      "The debugger of an ABAP program or AMDP method: check whether another debugger holds it, start it, wait for its debuggee, set the debugger settings, set breakpoints, list the breakpoints, remove a breakpoint, create a watchpoint, list watchpoints, remove a watchpoint, step through the stopped program, select a stack frame, show the call stack, show its variables, show the memory sizes, take a memory snapshot, preview a variable's data, cancel an AMDP debuggee, stop listening for a debuggee, record debugger calls and send them together, or end it.",
  },
  {
    tool: 'HandlerDebug',
    environment: 'onprem',
    whole: {
      keywords: DEBUG_KEYWORDS,
      semantic: DEBUG_SEMANTIC,
    },
    entries: [
      'HandlerDebug.batch_begin',
      'HandlerDebug.batch_end',
      'HandlerDebug.batch_answers',
    ],
    label: 'HandlerDebug batch actions denied',
    absent: ['record debugger calls'],
    phrases: ['record debugger calls and send them together'],
    semantic:
      "The debugger of an ABAP program or AMDP method: check whether another debugger holds it, start it, wait for its debuggee, set the debugger settings, set breakpoints, list the breakpoints, remove a breakpoint, create a watchpoint, list watchpoints, remove a watchpoint, step through the stopped program, select a stack frame, show the call stack, show its variables, show the memory sizes, take a memory snapshot, preview a variable's data, change a variable, cancel an AMDP debuggee, stop listening for a debuggee, or end it.",
  },
  {
    tool: 'HandlerWrite',
    environment: 'onprem',
    whole: {
      keywords: HANDLER_WRITE_KEYWORDS,
      semantic: HANDLER_WRITE_SEMANTIC,
    },
    // A lock needs its unlock: denying unlock leaves no lock either. Denying
    // lock leaves the unlock alone.
    entries: ['HandlerWrite.lock'],
    label: 'HandlerWrite.lock denied',
    absent: ['lock', 'lock object', 'enqueue', 'edit lock'],
    phrases: ['lock an object before changing it'],
    semantic:
      "Change ABAP objects by action: create a new object, write an object's source or one part of it by a diff, under its lock, delete an object, ask whether an object can be deleted, release its lock by the handle after changing it, activate one object or several together, check a new object's name before creating it, list the service binding types, and read an activation run's status and results.",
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

  it('HandlerWrite with nothing denied keeps its lock and unlock words on both variants', () => {
    const definition = definitionOf(compact(), 'HandlerWrite');
    for (const environment of ['onprem', 'cloud'] as const) {
      const { keywords, semantic } = searchOf(definition, environment);
      for (const word of ['lock', 'enqueue', 'unlock', 'dequeue']) {
        assert.ok(
          keywords.includes(word),
          `HandlerWrite ${environment} ${word}`,
        );
      }
      assert.ok(
        semantic.includes('release its lock by the handle'),
        `HandlerWrite ${environment} unlock phrase`,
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

  it('HandlerWrite names the actions left beside its object types', () => {
    const definition = definitionOf(
      compact('HandlerWrite.lock'),
      'HandlerWrite',
    );
    const onprem = definition.variants?.onprem.members ?? [];
    assert.ok(onprem.includes('unlock'), 'HandlerWrite.lock: unlock stays');
    assert.equal(
      onprem.includes('lock'),
      false,
      'HandlerWrite.lock: lock leaves',
    );
    assert.ok(onprem.includes('CLASS'), 'HandlerWrite.lock: CLASS stays');
  });
});

describe('listedTool on a stated variant', () => {
  it('falls back to the definition’s own members where its variant states none', () => {
    const definition: ToolDefinition = {
      name: 'HandlerSearch',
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
      'HandlerDebug.get_memory_sizes': 'show the memory sizes',
      'HandlerDebug.create_memory_snapshot': 'take a memory snapshot',
      'HandlerDebug.get_data_preview': "preview a variable's data",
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

describe('a tool narrowed to one action promises only that action', () => {
  const lead = 'The debugger of an ABAP program or AMDP method: ';
  it('HandlerDebug with only set_stack_position offered does not promise stepping', () => {
    const text = toolSearchText('HandlerDebug', ['set_stack_position']);
    assert.ok(text);
    assert.equal(text.keywords.includes('step'), false);
    assert.equal(text.semantic.includes('step'), false);
    assert.equal(text.semantic, `${lead}select a stack frame.`);
  });

  it('HandlerDebug with a step action offered keeps "step"', () => {
    const text = toolSearchText('HandlerDebug', ['step_return']);
    assert.ok(text);
    assert.ok(text.keywords.includes('step'));
    assert.equal(text.semantic, `${lead}step through the stopped program.`);
  });

  it('HandlerDebug with only delete_debuggee offered cancels an AMDP debuggee and does not end the session', () => {
    const text = toolSearchText('HandlerDebug', ['delete_debuggee']);
    assert.ok(text);
    assert.equal(text.semantic.includes('end it'), false);
    assert.equal(text.keywords.includes('stop debugging'), false);
    assert.equal(text.semantic, `${lead}cancel an AMDP debuggee.`);
  });

  it('HandlerDebug with a session-ending action offered keeps "end it"', () => {
    const text = toolSearchText('HandlerDebug', ['end']);
    assert.ok(text);
    assert.ok(text.semantic.includes('end it'));
    assert.equal(text.semantic.includes('cancel an AMDP debuggee'), false);
  });

  it('HandlerUpdatePartial with CLASS hidden drops "large class" and keeps "large program"', () => {
    const text = toolSearchText('HandlerWrite', [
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
    const text = toolSearchText('HandlerWrite', ['CLASS']);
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

describe('HandlerDebug.stop_listener', () => {
  it('alone offered stops listening and does not end the session', () => {
    const text = toolSearchText('HandlerDebug', ['stop_listener']);
    assert.ok(text);
    assert.equal(text.semantic.includes('end it'), false);
    assert.equal(
      text.semantic,
      'The debugger of an ABAP program or AMDP method: stop listening for a debuggee.',
    );
    assert.ok(text.keywords.includes('stop debugging'));
  });
});
