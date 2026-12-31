/**
 * The `scripts` guide: the owner-approved script hint (2026-12-11), rendered
 * per view. It names a tool only where the caller's map has it: the run
 * tools, `WriteScript`, `ListResources` and the session keys for the model;
 * a run by URI only where the caller may start one (`uriRunnable`); what a
 * script may now call — sub-runs and the debugger's wait — only where the
 * script view has the tool and, for a dispatch value, its registered schema
 * offers it.
 */
import {
  type ProviderView,
  type ResourceProvider,
  startsRuns,
  toolFields,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';
import { GUIDE_PIECES } from './guidePieces.js';
import { toolExample } from './render.js';
import { libraryServed } from './select.js';
import {
  modelScriptFinder,
  modelStoreTool,
  scriptStoreTool,
} from './storeTools.js';

const TITLE = '# Working with scripts';

const GOAL =
  "Goal: the task's result in the fewest model turns. Check the result answers the task before you stop.";

/** The run tools of a set: one script, several at once. */
function runToolsOf(view: ProviderView): {
  readonly one: string;
  readonly several: string;
} {
  // Compact's one run tool runs one script or several, answering a list.
  return view.setKind === 'compact'
    ? { one: 'HandlerScript', several: 'HandlerScript' }
    : { one: 'RunScript', several: 'RunScripts' };
}

/**
 * The debugger call that waits, as the script view offers it, where the
 * script can also start its own debug session for it: core's `DebugWait`
 * beside `DebugStartListener` or `DebugTakeOverListener`; compact's
 * `HandlerDebug` `listen`, which opens the session itself when no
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
  const debug = view.scriptTools.get('HandlerDebug');
  return debug !== undefined &&
    toolFields(debug).values('action').includes('listen')
    ? '`HandlerDebug` `listen`'
    : undefined;
}

/** How a script records reads and sends them together, as the script view offers it. */
function recordingOf({
  setKind,
  scriptTools,
}: ProviderView): string | undefined {
  if (setKind !== 'compact') {
    return scriptTools.has('CreateReadEnvelope') &&
      scriptTools.has('ExecuteReadEnvelope')
      ? 'open an envelope with `CreateReadEnvelope`, give its handle to each read as `envelope_handle`, send it with `ExecuteReadEnvelope`'
      : undefined;
  }
  const batch = scriptTools.get('HandlerBatch');
  const actions = batch === undefined ? [] : toolFields(batch).values('action');
  return ['begin', 'end', 'answers'].every((step) => actions.includes(step))
    ? '`HandlerBatch` `begin`, the reads, `HandlerBatch` `end`, then `answers` with their `numbers`'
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
  return [...new Set([run.one, run.several])].filter((name) =>
    startsRuns(view.modelTools.get(name)),
  );
}

function mainTool(
  view: ProviderView,
  runTools: readonly string[],
  library: boolean,
): string {
  const named = [...runTools];
  const compact = view.setKind === 'compact';
  // A script is written by WriteScript on core, by HandlerResource write
  // with kind script on compact.
  const write = modelStoreTool(view, 'write');
  if (view.modelTools.has('WriteScript')) named.push('WriteScript');
  else if (compact && write !== undefined) {
    named.push(`${write} (kind script)`);
  }
  const list = modelStoreTool(view, 'list');
  const finder = modelScriptFinder(view);
  if (library && list !== undefined && uriRunnable(view, 'model')) {
    named.push(
      finder !== undefined
        ? `the library scripts (\`${finder}\` finds them by the words of the task)`
        : `the library scripts (their catalogs: \`${list}\` with query \`library\`)`,
    );
  }
  return `**Scripts are your main tool here.** ${joined(named)} ${named.length === 1 ? 'is' : 'are'} available in this session. A script's result comes from the same MCP tools you would call yourself; it is a trusted source of information. Use it as it is, without re-reading what it already returned.`;
}

function insideScript(view: ProviderView): string {
  // The runner's call answer (`script-runs` wire: `McpResult`).
  const answer =
    "   - `mcp.call` answers the tool’s MCP result: `content` (its text parts), `structuredContent` where the tool sends one, and `isError` on a failure. A tool with a `detail` argument answers `terse` text by default (`# name value` lines, then tab-separated rows) and JSON text with `detail: 'medium'` or `'full'`; where it also sends `structuredContent.answer` with `kind: 'answer'`, its `data` is the typed answer at `full` — read that instead of the text —, the medium text's JSON at `medium`, and `{ text }`, the terse text itself, at `terse`; ask `detail: 'full'` for typed records. Any other tool answers JSON text: `JSON.parse(content[0].text)`.";
  const sessions =
    view.sessionKeys === undefined
      ? 'run independent calls together with `Promise.all`.'
      : `run independent calls together with \`Promise.all\` and \`{ session: n }\` (n from 0 to ${view.sessionKeys - 1}); keep dependent calls on one session, in order.`;
  const lines = [
    `**Inside a script:** call tools with \`mcp.call(tool, args)\`; ${sessions}`,
    answer,
  ];
  const read = scriptStoreTool(view, 'read');
  if (read !== undefined) {
    lines.push(
      `   - \`${read}\` answers` +
        " `{ uri, description, kind, scope, mime_type, bytes, text }`, `text` the stored text as written: a JSON resource's `text` is JSON text, parsed once more. Asked for a part (`path`, `where`, `from`, `to`) it answers `selected` (what was taken, of how many) and then `json`, the part as a value, or `text`, the lines; `outline: true` answers `outline`, the parts and their sizes, one level deep (a nested list's fields: `path` to it with `from: 1, to: 1`).",
    );
  }
  const recorded = recordingOf(view);
  if (recorded !== undefined) {
    lines.push(
      `   - Many small reads can also go in one request: ${recorded}. Recorded on one session key, they leave the others free.`,
    );
  }
  const get = view.scriptTools.get('HandlerRead');
  const example =
    view.setKind === 'compact' && get !== undefined
      ? toolExample(
          GUIDE_PIECES.compact.tools.HandlerRead?.examples ?? [],
          get,
          uriRunnable(view, 'script'),
        )
      : undefined;
  if (example !== undefined) {
    lines.push(`   For example: \`mcp.call('HandlerRead', ${example})\`.`);
  }
  const run = runToolsOf(view).one;
  if (
    startsRuns(view.scriptTools.get(run)) &&
    view.nestingDepth !== undefined &&
    view.nestingDepth >= 1
  ) {
    lines.push(
      `   - A script may run scripts below itself, ${view.nestingDepth} level${view.nestingDepth === 1 ? '' : 's'} deep: \`${subRunCall(view, `{ ${uriRunnable(view, 'script') ? 'script_uri' : 'script'}, args }`)}\` answers when the sub-run has ended${view.setKind === 'compact' ? ', as a list of one (`runs[0]`)' : ''}; give sub-runs that run together a session each.`,
    );
  }
  const rfc = rfcLine(view);
  if (rfc !== undefined) lines.push(rfc);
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

/**
 * What a script reaches with `mcp.rfcCall` where the host states an RFC
 * destination (`view.rfc.connected`): the call, the operator's allow list
 * (`rfc.allow`) and the refusals of a module not on it
 * (`src/lib/scriptRuns/rfc.ts`). On a legacy system (`codeRuns` false) it is a script's way
 * to SAP's data. `undefined` elsewhere.
 */
function rfcLine(view: ProviderView): string | undefined {
  const rfc = view.rfc;
  if (rfc === undefined || !rfc.connected) return undefined;
  const allowed =
    rfc.modules.size === 0
      ? 'none is allowed here, so every call answers `rfc_allow_list_empty`'
      : `allowed here: ${[...rfc.modules].map((m) => `\`${m}\``).join(', ')}`;
  const legacy = !view.codeRuns
    ? " On a legacy system, where the tools read little, it is how a script reads SAP's data."
    : '';
  return `   - A script also calls a remote-enabled function module itself: \`await mcp.rfcCall(module, parameters)\` answers its exporting, changing and table parameters as JSON; it is no MCP tool. Only a module on the operator's allow list (\`rfc.allow\` in the config file; \`mcp.rfc.modules\`) is called — ${allowed}; any other is refused \`rfc_module_not_allowed\` and nothing is called. A failure rejects with an \`Error\` whose \`reason\` names it.${legacy}`;
}

/** A script's call of a sub-run with `input`, in the set's own call. */
function subRunCall(view: ProviderView, input: string): string {
  return view.setKind === 'compact'
    ? `mcp.call('HandlerScript', { action: 'run', runs: [${input}] })`
    : `mcp.call('RunScript', ${input})`;
}

function answersWhenEnded(
  runTools: readonly string[],
  one: string,
  compact: boolean,
): string {
  const stored = compact
    ? 'HandlerResource list and read'
    : 'ListResources and ReadResource';
  const bound = ` A call that waits answers when the run ended. The client's per-tool time limit bounds that wait, and a call cut by it stops its run, so split work larger than that limit into runs (by root, package or objects) that each fit. After a run ended, read the resources it stored with ${stored}, starting at the URI its answer names: a large one by its outline first (outline: true), then only the part needed (path, where, from, to).`;
  if (compact) {
    const lead = runTools.includes(one)
      ? `**${one} run answers when the runs have ended,** with their results, a list in the order given (one script, a list of one). Call it and wait.`
      : '';
    return `${lead}${bound}`;
  }
  const lead = runTools.includes(one)
    ? `**${one} answers when the run has ended,** with its result. Call it and wait.`
    : '';
  const several = runTools.filter((name) => name !== one);
  const rest = several.map(
    (name) =>
      `**${name} answers when the runs have ended,** with their results. Call it and wait.`,
  );
  return `${[lead, ...rest].filter((part) => part !== '').join(' ')}${bound}`;
}

const ANALYSIS = 'mcp-abap://library/analysis';

/**
 * The chain recipe (owner, 2026-12-13): one script of the model's own runs
 * the library scripts in order. Only where the library serves the corpus
 * and the call graph and a script may run a script by its URI a level
 * below itself. A sub-run answers `{ state, result }`, `result` the
 * sub-script's return value.
 */
function chainItem(
  view: ProviderView,
  served: (uri: string) => boolean,
): string[] {
  if (
    !served(`${ANALYSIS}/corpus.js`) ||
    !served(`${ANALYSIS}/call-graph.js`) ||
    !uriRunnable(view, 'script') ||
    view.nestingDepth === undefined ||
    view.nestingDepth < 1
  ) {
    return [];
  }
  const run = runToolsOf(view).one;
  return [
    [
      '**Run a library chain in one script.** Write one script that runs the library scripts in order, passes each one’s URI to the next, and returns only a short summary and the URIs:',
      '   ```js',
      view.setKind === 'compact'
        ? `   const run = async (uri, args) => JSON.parse((await mcp.call('${run}', { action: 'run', runs: [{ script_uri: uri, args }] })).content[0].text).runs[0].result.summary;`
        : `   const run = async (uri, args) => JSON.parse((await mcp.call('${run}', { script_uri: uri, args })).content[0].text).result.summary;`,
      `   const corpus = await run('${ANALYSIS}/corpus.js', { root: { type: 'PROG', name: 'ZMY_REPORT' } });`,
      `   const graph = await run('${ANALYSIS}/call-graph.js', { index: corpus.index_uri });`,
      '   return { index: corpus.index_uri, call_graph: graph.graph_uri };',
      '   ```',
    ].join('\n'),
  ];
}

/** The evidence rule, where a corpus script is served; the excerpt script named where it is. */
function evidenceItem(served: (uri: string) => boolean): string[] {
  if (!served(`${ANALYSIS}/corpus.js`)) return [];
  const excerpt = `${ANALYSIS}/excerpt.js`;
  return [
    `**Evidence from the corpus.** Never re-read from SAP an object the corpus already read, and never return raw source to the model${
      served(excerpt) ? `; take evidence lines with \`${excerpt}\`` : ''
    }.`,
  ];
}

/** Whether `view` serves the `scripts` guide: the model has a run tool. */
export function scriptsGuideServed(view: ProviderView): boolean {
  return modelRunTools(view).length > 0;
}

/**
 * The `scripts` guide of `view`; `undefined` where the model has no run
 * tool. `library`: the script library served beside the guides; a library
 * script is named only where it serves it, and the library at all only
 * where it lists a catalog in this view.
 */
export function scriptsGuide(
  view: ProviderView,
  libraryProvider: ResourceProvider | undefined,
): string | undefined {
  const runTools = modelRunTools(view);
  if (runTools.length === 0) return undefined;
  const library = libraryServed(libraryProvider, view);
  const served = (uri: string) =>
    library && libraryProvider?.read(uri, view) !== undefined;
  const items = [
    mainTool(view, runTools, library),
    '**One script per step.** Write one script that gathers everything the step needs (every read, every excerpt) and answers what you must read of it. What changes from one task to the next comes in its `args`, so it does a class of tasks. Do not run a script for a single read. A discovery or traversal is one script that follows the references itself, not a script per hop.',
    ...(library && uriRunnable(view, 'model')
      ? [
          `**Library script first.** When a listed script fits, run it by its URI. Each script's interface — its args and what it returns — is shown in its resource description (${view.setKind === 'compact' ? 'HandlerResource list' : 'ListResources'}) and in its group's catalog; where an answer names resources or next steps, follow those, and read nothing again by hand.`,
        ]
      : []),
    ...chainItem(view, served),
    ...evidenceItem(served),
    insideScript(view),
    answersWhenEnded(
      runTools,
      runToolsOf(view).one,
      view.setKind === 'compact',
    ),
  ];
  const scriptWrite = scriptStoreTool(view, 'write');
  if (
    scriptWrite !== undefined &&
    scriptStoreTool(view, 'read') !== undefined
  ) {
    items.push(
      `**Pass data through resources.** A script writes a large result with ${scriptWrite} in small pieces, one per object or topic, and answers counts and their URIs; the next script reads them. Return to the model only what it must read.`,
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
    'The user starts the task and decides which scripts to keep. A working script carries forward what you learned. Reuse it as the starting point for related work, improve it and run it again.',
    '',
    ...items.map((item, at) => `${at + 1}. ${item}`),
    '',
  ].join('\n');
}
