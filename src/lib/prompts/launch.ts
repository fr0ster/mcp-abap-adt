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
export const PROMPT_CLIENTS = [
  'claude',
  'codex',
  'antigravity',
  'other',
] as const;

/** One of {@link PROMPT_CLIENTS}. */
export type PromptClient = (typeof PROMPT_CLIENTS)[number];

const CLIENT_WORDS =
  'The MCP client that runs the prompt, which decides how the long run is launched';

/**
 * How the run is launched, one paragraph per client: the only paragraph in
 * which a prompt's texts for two clients differ.
 */
export const LAUNCH_PARAGRAPHS: { readonly [C in PromptClient]: string } = {
  claude:
    "Launch: make the call of step 1 once, with wait absent; it waits until the run ends and answers with the result: do not call the tool again and do not poll the run. Claude Code's per-tool time limit bounds that wait, and a call cut by it stops its run: where the work may take longer than the limit, split it into smaller runs that each fit, one call per run.",
  codex:
    "Launch: hand the call of step 1 to a subagent and go on; the subagent makes that one call, which waits until the run ends, does whatever reading of the stored resources it was asked to do, and returns the run's answer as it came — unread, the URIs, resources with each URI and its one-line description, and next — so whoever needs them knows them. Codex needs subagents enabled (`[agents] enabled = true` in config.toml) and this server's `tool_timeout_sec` above the run's time: a call cut by the limit stops its run.",
  antigravity:
    "Launch: hand the call of step 1 to a subagent (`invoke_subagent`); the subagent makes that one call, which waits until the run ends, does whatever reading of the stored resources it was asked to do, and returns the run's answer as it came — unread, the URIs, resources with each URI and its one-line description, and next — so whoever needs them knows them. Antigravity needs this server's `timeoutSeconds` in mcp_config.json above the run's time: a call cut by the limit stops its run.",
  other:
    "Launch: make the call of step 1 once; it waits until the run ends and answers with the result. Your client's per-tool time limit bounds that wait, and a call cut by it stops its run: where the work may take longer than the limit, split it into smaller runs that each fit, one call per run.",
};

/**
 * How the runs of a script the model writes itself fit the client, one
 * paragraph per client (the support use case script-generation, owner
 * 2026-12-16): every call waits for its run, so a client's per-tool time
 * limit bounds a call and the work is split into stages that each fit.
 */
export const SCRIPT_RUN_PARAGRAPHS: {
  readonly [C in PromptClient]: string;
} = {
  claude:
    "Runs: start each run of your script once, with wait absent; the call waits until the run ends and answers with the result: do not call the tool again and do not poll the run. Claude Code's per-tool time limit bounds each run, and a call cut by it stops its run. Split work that may take longer into stages, one run each, that each fit, every stage storing in resources what the next one reads.",
  codex:
    "Runs: each run of your script ends within this server's `tool_timeout_sec` in Codex's config.toml, and a call cut by the limit stops its run. Split work that may take longer into stages, one run each, that each fit, every stage storing in resources what the next one reads.",
  antigravity:
    "Runs: each run of your script ends within this server's `timeoutSeconds` in Antigravity's mcp_config.json, and a call cut by the limit stops its run. Split work that may take longer into stages, one run each, that each fit, every stage storing in resources what the next one reads.",
  other:
    "Runs: your client's per-tool time limit bounds each run of your script, and a call cut by it stops its run. Split work that may take longer into stages, one run each, that each fit, every stage storing in resources what the next one reads.",
};

/** How the runs of a script the model writes fit `client` (`SCRIPT_RUN_PARAGRAPHS`). */
export function scriptRunParagraph(client: PromptClient): string {
  return SCRIPT_RUN_PARAGRAPHS[client];
}

/**
 * What every text asks after the run, of whoever needs the stored
 * resources (the main agent, or a subagent the reading was handed to):
 * the stored resources read from the run's index.
 */
export const READ_PARAGRAPH =
  "Read: whoever needs what the run stored reads it instead of reading the code again. The run's answer — in its summary unread, what was not read, then resources and next — names the resources it wrote; list them with ListResources and read each one needed with ReadResource, the index or overview first, then the resources it points to.";

/** {@link READ_PARAGRAPH} in compact's names: `HandlerResource` `list` and `read`. */
export const COMPACT_READ_PARAGRAPH =
  "Read: whoever needs what the run stored reads it instead of reading the code again. The run's answer — in its summary unread, what was not read, then resources and next — names the resources it wrote; list them with HandlerResource list and read each one needed with HandlerResource read, the index or overview first, then the resources it points to.";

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
  client: PromptClient,
  stateHandle: boolean,
): string {
  const launch = LAUNCH_PARAGRAPHS[client];
  if (client !== 'codex' && client !== 'antigravity') return launch;
  return `${launch} ${stateHandle ? SUBAGENT_SESSION.longSession : SUBAGENT_SESSION.connection}`;
}

/** What every text asks of each step: its reason, said before it is taken. */
export const EXPLAIN_PARAGRAPH =
  'Before each step — each call, each resource read — say why you take it; then answer from what was read, naming where each statement comes from.';

const CLIENT_BY_NAME = lowercaseKeyed(PROMPT_CLIENTS);

/** The required `client` argument: its words, the clients, their completion. */
export function clientArgument(): PromptArgumentsSchema[string] {
  return closedRequiredArgument(CLIENT_WORDS, PROMPT_CLIENTS);
}

/** The `client` `name` was given: one of the values, else refused. */
export function clientOf(
  name: string,
  args: Readonly<Record<string, string | undefined>>,
): PromptClient {
  const given = requiredArgument(args, 'client');
  if (given === undefined) {
    throw promptRefusal(`${name}: client is required.`);
  }
  const client = matchServed(given, CLIENT_BY_NAME);
  if (client === undefined) {
    throw promptRefusal(
      `${name}: client is one of ${PROMPT_CLIENTS.join(', ')}.`,
    );
  }
  return client;
}
