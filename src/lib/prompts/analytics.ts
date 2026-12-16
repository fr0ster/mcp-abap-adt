/**
 * The launch words of a prompt that runs a library script (the prompt
 * catalog's scripts prompts, which the guides provider renders): the
 * `client` argument — the MCP client that runs the prompt —, the one
 * paragraph a prompt's texts for two clients differ in (how the long run
 * is launched), and the paragraphs every such text ends with (read what the
 * run stored; say why each step is taken). The guides reach them through
 * the prompt kit (`promptKitOf`), never by a copy.
 */
import { closedRequiredArgument } from './completion.js';
import { promptRefusal } from './refusals.js';
import { lowercaseKeyed, matchServed, requiredArgument } from './served.js';
import type { PromptArgumentsSchema } from './types.js';

/** The MCP clients a prompt names a launch for, and `other` for any else. */
export const ANALYTICS_CLIENTS = [
  'claude',
  'codex',
  'antigravity',
  'other',
] as const;

/** One of {@link ANALYTICS_CLIENTS}. */
export type AnalyticsClient = (typeof ANALYTICS_CLIENTS)[number];

const CLIENT_WORDS =
  'The MCP client that runs the prompt, which decides how the long run is launched';

/**
 * How the run is launched, one paragraph per client: the only paragraph in
 * which a prompt's texts for two clients differ.
 */
export const LAUNCH_PARAGRAPHS: { readonly [C in AnalyticsClient]: string } = {
  claude:
    'Launch: make the call of step 1 once, with wait absent. Where Claude Code asks for background tasks, the call comes back as an MCP task, and the client follows the task until the run ends: do not call the tool again and do not poll the run; end your turn, and when the task completes, read what the run stored as below and report.',
  codex:
    "Launch: hand the call of step 1 to a subagent and go on; the subagent makes that one call, which waits until the run ends, does whatever reading of the stored resources it was asked to do, and returns the run's answer as it came — stored_in with the index URI, resources with each URI and its one-line description, and next — so whoever needs them knows them. Codex needs subagents enabled (`[agents] enabled = true` in config.toml) and this server's `tool_timeout_sec` above the run's time: a call cut by the limit stops its run.",
  antigravity:
    "Launch: hand the call of step 1 to a subagent (`invoke_subagent`); the subagent makes that one call, which waits until the run ends, does whatever reading of the stored resources it was asked to do, and returns the run's answer as it came — stored_in with the index URI, resources with each URI and its one-line description, and next — so whoever needs them knows them. Antigravity needs this server's `timeoutSeconds` in mcp_config.json above the run's time: a call cut by the limit stops its run.",
  other:
    "Launch: make the call of step 1 once; it waits until the run ends and answers with the result. Your client's per-tool time limit bounds that wait, and a call cut by it stops its run: where the work may take longer than the limit, split it into smaller runs that each fit, one call per run.",
};

/**
 * How the runs of a script the model writes itself fit the client, one
 * paragraph per client (the support use case script-generation, owner
 * 2026-12-16): a client that follows a run as an MCP task takes one long
 * run; one whose per-tool time limit bounds a call has the work split into
 * stages that each fit.
 */
export const SCRIPT_RUN_PARAGRAPHS: {
  readonly [C in AnalyticsClient]: string;
} = {
  claude:
    'Runs: start each run of your script once, with wait absent. Where Claude Code asks for background tasks, the call comes back as an MCP task, and the client follows the task until the run ends, so one long run fits: do not call the tool again and do not poll the run; end your turn, and when the task completes, read what the run stored and go on.',
  codex:
    "Runs: each run of your script ends within this server's `tool_timeout_sec` in Codex's config.toml, and a call cut by the limit stops its run. Split work that may take longer into stages, one run each, that each fit, every stage storing in resources what the next one reads.",
  antigravity:
    "Runs: each run of your script ends within this server's `timeoutSeconds` in Antigravity's mcp_config.json, and a call cut by the limit stops its run. Split work that may take longer into stages, one run each, that each fit, every stage storing in resources what the next one reads.",
  other:
    "Runs: your client's per-tool time limit bounds each run of your script, and a call cut by it stops its run. Split work that may take longer into stages, one run each, that each fit, every stage storing in resources what the next one reads.",
};

/** How the runs of a script the model writes fit `client` (`SCRIPT_RUN_PARAGRAPHS`). */
export function scriptRunParagraph(client: AnalyticsClient): string {
  return SCRIPT_RUN_PARAGRAPHS[client];
}

/**
 * What every text asks after the run, of whoever needs the stored
 * resources (the main agent, or a subagent the reading was handed to):
 * the stored resources read from the run's index.
 */
export const READ_PARAGRAPH =
  "Read: whoever needs what the run stored reads it instead of reading the code again. The run's answer — stored_in, resources and next — names the resources it wrote; list them with ListResources and read each one needed with ReadResource, the index or overview first, then the resources it points to.";

/**
 * Where the subagent of codex and antigravity calls from, so the run and
 * the resources it stores are in the main agent's session: on stdio the
 * same server connection; where the transport has long sessions (every
 * listed tool declares `state_handle`), that long session's handle.
 */
export const SUBAGENT_SESSION = {
  connection:
    'The subagent calls through this same server connection, so the run and the resources it stores are in your session.',
  longSession:
    "Hand the subagent this long session's state_handle and have it send it on the call (the state_handle argument, or the x-mcp-state-handle header), so the run and the resources it stores live in your long session.",
} as const;

/** The launch paragraph of `client`, and for a subagent where it calls from: the one paragraph a prompt's four texts differ in. */
export function launchParagraph(
  client: AnalyticsClient,
  stateHandle: boolean,
): string {
  const launch = LAUNCH_PARAGRAPHS[client];
  if (client !== 'codex' && client !== 'antigravity') return launch;
  return `${launch} ${stateHandle ? SUBAGENT_SESSION.longSession : SUBAGENT_SESSION.connection}`;
}

const READING_CLIENT_WORDS =
  'The MCP client that runs the prompt, which decides whether the reading is handed to subagents';

/**
 * How each client that hands work to subagents names them, as the launch
 * paragraphs name them: Codex's subagents, Antigravity's `invoke_subagent`.
 */
const SUBAGENT_MECHANISM = {
  codex:
    'subagents (Codex needs subagents enabled: `[agents] enabled = true` in config.toml)',
  antigravity: 'subagents (`invoke_subagent`)',
} as const;

/**
 * Where the reading subagents call from, so they work in the main agent's
 * session: on stdio the same server connection; where the transport has
 * long sessions (every listed tool declares `state_handle`), that long
 * session's handle.
 */
export const READING_SUBAGENT_SESSION = {
  connection:
    'The subagents call through this same server connection, so they all read in your session.',
  longSession:
    "Hand each subagent this long session's state_handle and have it send it on every call (the state_handle argument, or the x-mcp-state-handle header), so they all read in your long session.",
} as const;

/**
 * The subagent route of a prompt whose model reads a corpus with the
 * set's tools (the analytics use cases' tools prompts), for `client`: for
 * codex and antigravity the main agent determines the corpus, hands the
 * reading of its object groups to subagents in the same session, and
 * composes the report from their findings and evidence lines; `undefined`
 * for claude and other, whose text has none (owner, 2026-12-16).
 */
export function subagentRouteParagraph(
  client: AnalyticsClient,
  stateHandle: boolean,
): string | undefined {
  if (client !== 'codex' && client !== 'antigravity') return undefined;
  const session = stateHandle
    ? READING_SUBAGENT_SESSION.longSession
    : READING_SUBAGENT_SESSION.connection;
  return `Subagents: first determine the corpus yourself — which objects the work reads. Then hand the reading of those objects, a group of objects to each, to ${SUBAGENT_MECHANISM[client]}. ${session} Each subagent returns its findings with the exact evidence for each — the object, the line and a short excerpt of that line —, never a retelling of the code. Compose the report from what they returned, and read more yourself only where a gap is left.`;
}

/** The required `client` argument of a prompt with a subagent route: its words, the clients, their completion. */
export function readingClientArgument(): PromptArgumentsSchema[string] {
  return closedRequiredArgument(READING_CLIENT_WORDS, ANALYTICS_CLIENTS);
}

/** What every text asks of each step: its reason, said before it is taken. */
export const EXPLAIN_PARAGRAPH =
  'Before each step — each call, each resource read — say why you take it; then answer from what was read, naming where each statement comes from.';

const CLIENT_BY_NAME = lowercaseKeyed(ANALYTICS_CLIENTS);

/** The required `client` argument: its words, the clients, their completion. */
export function clientArgument(): PromptArgumentsSchema[string] {
  return closedRequiredArgument(CLIENT_WORDS, ANALYTICS_CLIENTS);
}

/** The `client` `name` was given: one of the values, else refused. */
export function clientOf(
  name: string,
  args: Readonly<Record<string, string | undefined>>,
): AnalyticsClient {
  const given = requiredArgument(args, 'client');
  if (given === undefined) {
    throw promptRefusal(`${name}: client is required.`);
  }
  const client = matchServed(given, CLIENT_BY_NAME);
  if (client === undefined) {
    throw promptRefusal(
      `${name}: client is one of ${ANALYTICS_CLIENTS.join(', ')}.`,
    );
  }
  return client;
}
