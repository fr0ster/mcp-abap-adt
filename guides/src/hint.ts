/**
 * The `scripts` guide: the owner-approved script hint (2026-12-11), rendered
 * per view. It names a tool only where the caller's map has it: the run
 * tools, `WriteScript`, `ListResources` and the session keys for the model;
 * a run by URI only where the caller may start one (`uriRunnable`); what a
 * script may now call — sub-runs and the debugger's wait — only where the
 * script view has the tool and, for a dispatch value, its registered schema
 * offers it.
 */
import { type ProviderView, uriRunnable } from '@mcp-abap-adt/lib/embeddable';
import { enumOf, toolExample } from './render.js';

const TITLE = '# Working with scripts';

const GOAL =
  "Goal: the task's result in the fewest model turns. Check the result answers the task before you stop.";

/** The run tools of a set: one script, several at once. */
function runToolsOf(view: ProviderView): {
  readonly one: string;
  readonly several: string;
} {
  return view.setKind === 'compact'
    ? { one: 'HandlerScriptRun', several: 'HandlerScriptRuns' }
    : { one: 'RunScript', several: 'RunScripts' };
}

/**
 * The debugger call that waits, as the script view offers it, where the
 * script can also start its own debug session for it: core's `DebugWait`
 * beside `DebugStartListener` or `DebugTakeOverListener`; compact's
 * `HandlerDebugSession` `listen`, which opens the session itself when no
 * handle is given. `undefined` where the script view offers neither.
 */
function debuggerWaitOf(view: ProviderView): string | undefined {
  if (view.setKind !== 'compact') {
    const starts =
      view.scriptTools.has('DebugStartListener') ||
      view.scriptTools.has('DebugTakeOverListener');
    return starts && view.scriptTools.has('DebugWait')
      ? '`DebugWait`'
      : undefined;
  }
  const session = view.scriptTools.get('HandlerDebugSession');
  return enumOf(session?.inputSchema, 'operation').includes('listen')
    ? '`HandlerDebugSession` `listen`'
    : undefined;
}

/** `a`, `a and b`, `a, b and c`. */
function joined(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
}

/** The run tools the model has, in their order. */
function modelRunTools(view: ProviderView): string[] {
  const run = runToolsOf(view);
  return [run.one, run.several].filter((name) => view.modelTools.has(name));
}

function mainTool(
  view: ProviderView,
  runTools: readonly string[],
  library: boolean,
): string {
  const named = [...runTools];
  if (view.modelTools.has('WriteScript')) named.push('WriteScript');
  if (
    library &&
    view.modelTools.has('ListResources') &&
    uriRunnable(view, 'model')
  ) {
    named.push(
      'the library scripts (their catalogs: `ListResources` with query `library`)',
    );
  }
  return `**Scripts are your main tool here.** ${joined(named)} ${named.length === 1 ? 'is' : 'are'} available in this session. A script's result comes from the same MCP tools you would call yourself; it is a trusted source of information. Use it as it is, without re-reading what it already returned.`;
}

function insideScript(view: ProviderView): string {
  const sessions =
    view.sessionKeys === undefined
      ? 'run independent calls together with `Promise.all`.'
      : `run independent calls together with \`Promise.all\` and \`{ session: n }\` (n from 0 to ${view.sessionKeys - 1}); keep dependent calls on one session, in order.`;
  const lines = [
    `**Inside a script:** call tools with \`mcp.call(tool, args)\`; ${sessions}`,
  ];
  const get = view.scriptTools.get('HandlerGet');
  const example =
    view.setKind === 'compact' && get !== undefined
      ? toolExample('HandlerGet', get, uriRunnable(view, 'script'))
      : undefined;
  if (example !== undefined) {
    lines.push(`   For example: \`mcp.call('HandlerGet', ${example})\`.`);
  }
  const run = runToolsOf(view).one;
  if (
    view.scriptTools.has(run) &&
    view.nestingDepth !== undefined &&
    view.nestingDepth >= 1
  ) {
    lines.push(
      `   - A script may run scripts below itself, ${view.nestingDepth} level${view.nestingDepth === 1 ? '' : 's'} deep: \`mcp.call('${run}', { ${uriRunnable(view, 'script') ? 'script_uri' : 'script'}, args })\` answers when the sub-run has ended; give sub-runs that run together a session each.`,
    );
  }
  const wait = debuggerWaitOf(view);
  if (wait !== undefined) {
    lines.push(
      view.sessionKeys !== undefined && view.sessionKeys >= 2
        ? `   - The debugger works in a script too: ${wait} holds its session, so start the code under debug on another session, without awaiting it first.`
        : `   - The debugger works in a script too, but ${wait} holds the script's one session: start the code under debug by a separate call or run.`,
    );
  }
  return lines.join('\n');
}

function answersWhenEnded(runTools: readonly string[]): string {
  return runTools.length === 1
    ? `**${runTools[0] ?? ''} answers when the run has ended,** with its result. Call it and wait.`
    : `**${joined(runTools)} answer when the runs have ended,** with their results. Call them and wait.`;
}

/**
 * The `scripts` guide of `view`; `undefined` where the model has no run
 * tool. `library`: whether a script library is served beside the guides
 * (a catalog listed in this view); without one, no library is named.
 */
export function scriptsGuide(
  view: ProviderView,
  library: boolean,
): string | undefined {
  const runTools = modelRunTools(view);
  if (runTools.length === 0) return undefined;
  const items = [
    mainTool(view, runTools, library),
    '**One script per step.** Write one script that gathers everything the step needs (every read, every excerpt) and returns it in one answer. Do not run a script for a single read. A discovery or traversal is one script that follows the references itself, not a script per hop.',
    ...(library && uriRunnable(view, 'model')
      ? [
          '**Library script first.** When a listed script fits, run it by its URI.',
        ]
      : []),
    insideScript(view),
    answersWhenEnded(runTools),
  ];
  if (
    view.scriptTools.has('WriteResource') &&
    view.scriptTools.has('ReadResource')
  ) {
    items.push(
      '**Pass data through resources.** A script writes a large result with WriteResource and returns its URI; the next script reads it. Return to the model only what it must read.',
    );
  }
  items.push(
    '**Direct tool calls are the last resort,** for a gap no script can fill.',
  );
  return [
    TITLE,
    '',
    GOAL,
    '',
    ...items.map((item, at) => `${at + 1}. ${item}`),
    '',
  ].join('\n');
}
