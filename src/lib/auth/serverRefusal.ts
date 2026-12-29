/**
 * The server's own refusals: words decided by the server
 * before anything reaches a provider or a connection. They are not chain
 * failures — no `kind`, no `refusal` — and carry nothing read from a file, a
 * header or a server.
 *
 * The reader knows one by the object, not by its shape or its message: each
 * refusal is recorded when it is built (`serverRefusalOf`), so a forged value
 * with the same fields is not one.
 */

import type { Capability } from '../capabilities/capabilityMap';
import type { ConnectionCauseCode } from './connectionCause';

/** The codes of the server's own refusals, as the answer's `error` names them. */
export type ServerRefusalCode =
  | 'inspection_only'
  | 'destination_refused'
  | 'fresh_connection_unavailable'
  | 'credentials_required'
  | 'leftover_sessions_unavailable'
  | 'leftover_session_not_available'
  | 'background_runs_unavailable'
  | 'background_run_not_available'
  | 'background_run_running'
  | 'background_run_limit'
  | 'script_runs_unavailable'
  | 'resource_store_unavailable'
  | 'resource_not_available'
  | 'guide_not_available'
  | 'resource_kind_mismatch'
  | 'resource_kind_not_kept'
  | 'resource_content_invalid'
  | 'resource_too_large'
  | 'resource_scope_refused'
  | 'resource_in_use'
  | 'script_owner_unknown'
  | 'script_tool_name_conflict'
  | 'script_tools_unavailable'
  | 'script_run_limit'
  | 'script_nesting_depth'
  | 'script_args_invalid'
  | 'script_header_invalid'
  | 'script_run_not_available'
  | 'script_run_discard_failed'
  | 'system_lookup_failed'
  | 'cloud_without_systeminformation'
  | 'system_user_unknown'
  | 'system_type_required'
  | 'system_type_conflict'
  | 'variant_not_served'
  | 'instance_closed'
  | 'batch_mode_unavailable'
  | 'batch_mode_on'
  | 'batch_mode_other'
  | 'batch_mode_off'
  | 'batch_not_recordable'
  | 'batch_other_kind'
  | 'batch_no_background'
  | 'batch_ended'
  | 'batch_parts_mismatch'
  | 'batch_unsplit'
  | 'envelopes_unavailable'
  | 'envelope_unavailable'
  | 'envelope_limit'
  | 'envelope_not_recordable'
  | 'envelope_node_structure'
  | 'long_session_unavailable'
  | 'long_session_required'
  | 'state_unavailable'
  | 'connection_provider_failed'
  | 'no_connection'
  | 'abapgit_not_served'
  | 'abapgit_import_not_allowed'
  | 'abapgit_background_not_declared'
  | 'abapgit_package_required'
  | 'abapgit_repository_unknown'
  | 'abapgit_run_log_not_paired'
  | 'abapgit_run_log_ambiguous'
  | 'abapgit_run_log_not_served'
  | 'abapgit_overwrite_duplicate'
  | 'abapgit_overwrite_not_declared'
  | 'abapgit_overwrite_ambiguous'
  | 'abapgit_overwrite_not_listed'
  | 'abapgit_url_refused'
  | 'abapgit_endpoint_refused'
  | 'abapgit_not_admitted'
  | 'support_read_not_served'
  | 'capability_not_served'
  | AccessRefusalCode;

/**
 * The refusals of a call an access-check strategy refused (spec §3.4):
 * named in the strategy's verdict, worded here from its argument and value.
 */
export type AccessRefusalCode =
  | 'package_not_allowed'
  | 'package_tree_unreadable'
  | 'request_not_allowed'
  | 'table_not_allowed';

/**
 * An abapGit call on a system whose discovery does not list
 * `/sap/bc/adt/abapgit/repos`, or could not be read (spec §4.5).
 */
export const ABAPGIT_NOT_SERVED_WORDS =
  'abapGit is not served by this system: its discovery does not list it, or could not be read; nothing was sent';

/**
 * A keyword documentation read on a system whose discovery does not list
 * what its form needs, or could not be read (the goal's "Availability").
 */
export const SUPPORT_READ_NOT_SERVED_WORDS =
  "this system's discovery does not list this read, or could not be read; the read was not sent";

/** Link or pull while an allowed-packages or allowed-requests entry is configured (spec §4.3). */
export const ABAPGIT_IMPORT_NOT_ALLOWED_WORDS =
  'linking or pulling a repository writes objects that the allowed packages and requests cannot bound, so it is refused while access restrictions are configured';

/** `background` on an abapGit call whose schema does not declare it (spec §4.6). */
export const ABAPGIT_BACKGROUND_NOT_DECLARED_WORDS =
  'background is taken only by an on-premise link, pull or push of a repository; this call does not take it, and nothing was sent';

/** A blank `package_name` on link or branch info (spec §4.4). */
export const ABAPGIT_PACKAGE_REQUIRED_WORDS =
  'package_name is required and may not be blank to link a repository or read its branch; nothing was sent';

/** A key the repository list does not show with a package and a URL, or an unreadable list (spec §4.4). */
export const ABAPGIT_REPOSITORY_UNKNOWN_WORDS =
  'the repository list does not show repository_key with its package and URL, or could not be read, so the call is not checked; nothing but the list was sent';

/** A run-log key the repository list does not show for that repository (spec §4.1). */
export const ABAPGIT_RUN_LOG_NOT_PAIRED_WORDS =
  'app_log_key is not the run log the repository list shows for repository_key; nothing but the list was sent';

/** An R1 entry carrying more than one log_link: which run it names is not known (spec §4.1). */
export const ABAPGIT_RUN_LOG_AMBIGUOUS_WORDS =
  'the repository list shows more than one run log for repository_key, so which one app_log_key names is not known; nothing but the list was sent';

/** The run log asked of an on-premise system, whose R1 carries no log_link (measured 2026-11-22). */
export const ABAPGIT_RUN_LOG_NOT_SERVED_WORDS =
  'on premise abapGit keeps no run log in its repository list, so no run log can be read there; nothing was sent';

/** A pull's `overwrite` naming one object twice. */
export const ABAPGIT_OVERWRITE_DUPLICATE_WORDS =
  'overwrite names one object twice: name each object once, by its type and name as GetAbapGitModifiedObjects answers them; nothing was sent';

/** A pull's `overwrite` naming an object the modified-objects read (R6) does not list. */
export const ABAPGIT_OVERWRITE_NOT_LISTED_WORDS =
  'overwrite names an object the modified-objects read does not list for repository_key: name objects by their type and name as GetAbapGitModifiedObjects answers them; the repository list and the modified-objects read were sent, no pull';

/** A pull's `overwrite` on a system whose pull takes no selection (on premise). */
export const ABAPGIT_OVERWRITE_NOT_DECLARED_WORDS =
  'overwrite is taken by the pull on ABAP Cloud only: on premise SAP pulls every changed object; nothing was sent';

/** A selected name R6 lists under another type too: SAP's job matches by name alone. */
export const ABAPGIT_OVERWRITE_AMBIGUOUS_WORDS =
  'overwrite names an object whose name the modified-objects read lists under another type too, and SAP selects by name within each of its two lists, so a collision inside one list could take an object not named; the server refuses a collision inside one list and across both lists alike; the repository list and the modified-objects read were sent, no pull';

/** A `url` argument that is no URL, or carries userinfo, a query, a fragment or a dot segment (spec §5.1). */
export const ABAPGIT_URL_REFUSED_WORDS =
  'url is not an absolute URL written as the URL parser writes it, or carries a user or a password, a query, a fragment or a dot segment: give the remote URL alone — the credential comes from the approved endpoints; nothing was sent';

/** A request whose `x-abapgit-*` headers state no endpoint that can be one (spec §5.2). */
export const ABAPGIT_ENDPOINT_REFUSED_WORDS =
  'the x-abapgit-remote, x-abapgit-user and x-abapgit-token headers state no approved endpoint: an https URL without a user, a password, a query or a fragment, with a user and a token; nothing was sent';

/** An abapGit tool reached without the server's admission (a registry path that bypasses its dispatch). */
export const ABAPGIT_NOT_ADMITTED_WORDS =
  "the abapGit call reached its tool without the server's admission (the repository list read, the endpoint binding), so it is not sent; nothing was sent";

/** Inspection-only mode: stdio started without a destination. */
export const INSPECTION_ONLY_WORDS =
  'inspection-only mode: no connection parameters. To connect to an SAP system, use --mcp=<destination> or --env-path=<path>.';

/** An operation that needs a session of its own on a host's connection. */
export const FRESH_CONNECTION_UNAVAILABLE_WORDS =
  'This operation needs an ABAP session of its own; the connection was given by the host, which supplied no fresh-connection factory (`freshConnection`)';

/** Streamable HTTP: a request without credentials. */
export const CREDENTIALS_REQUIRED_WORDS =
  "this server takes credentials only from the request's headers: send x-sap-url with x-sap-jwt-token, or with x-sap-login and x-sap-password";

/** Streamable HTTP: a request carrying `x-mcp-destination`, refused as `destination_refused`. */
export const DESTINATIONS_ONLY_STDIO_WORDS =
  'destinations are served only by mcp-abap-adt (stdio); send x-sap-* headers';

/**
 * The leftover-session tools on an instance that keeps no runtime files: an
 * embedder gave no owner, or the connection was given by the host.
 */
export const LEFTOVER_SESSIONS_UNAVAILABLE_WORDS =
  'leftover sessions are not available here: this server keeps no record of the SAP sessions it holds';

/**
 * A handle that names no leftover session of the caller's: unknown, someone
 * else's, one whose process still runs, or one already being worked on —
 * the same words for each.
 */
export const LEFTOVER_SESSION_NOT_AVAILABLE_WORDS =
  'no leftover session of yours with this handle is available';

/**
 * `background: true` on an instance whose host gave no store for background
 * runs (an embedder without `backgroundRuns`), and the background-run tools
 * there.
 */
export const BACKGROUND_RUNS_UNAVAILABLE_WORDS =
  'background runs are not available here: the host gave this server no store for them';

/**
 * A `run_handle` that names no background run of the caller's long session:
 * unknown or another session's — the same words for each.
 */
export const BACKGROUND_RUN_NOT_AVAILABLE_WORDS =
  'no background run of this session with this run_handle is available';

/** A discard of a run still running: it cannot be stopped. */
export const BACKGROUND_RUN_RUNNING_WORDS =
  'this background run is still running and cannot be discarded here: a started code run runs to its end; discard it once it has finished';

/**
 * A script run whose starting connection names no system (spec §2.2, §5):
 * an injected connection that answers no URL while the host stated no
 * `system`, or no connection at all — the run's connection identity cannot
 * be established. Nothing was reserved.
 */
export const SCRIPT_RUNS_UNAVAILABLE_WORDS =
  'script runs are not available here: the system of the connection a run would start from is not known (the connection the host gave answers no URL and the host stated no system, or there is no connection); nothing was reserved';

/**
 * `fresh_connection_unavailable` on the exporter paths (spec §8.1): the
 * connection is not one the library built and the embedder gave no
 * `freshConnection`. The code's canonical words stay as they are elsewhere.
 */
export const NO_RUN_CONNECTION_SOURCE_WORDS =
  'the run cannot open a connection of its own: the connection is not one the library built and no freshConnection was given; nothing was started';

/** A script run refused because the embedder's tools name a tool this channel serves (spec §8.2). */
export const SCRIPT_TOOL_NAME_CONFLICT_WORDS =
  "the embedder's tools name a tool this channel serves; the run did not start";

/** A script run refused because the embedder's tools could not be listed, or a name is empty or repeated (spec §8.2). */
export const SCRIPT_TOOLS_UNAVAILABLE_WORDS =
  "the embedder's tools could not be listed, or a name is empty or repeated; the run did not start";

/**
 * A script run whose starting connection names no SAP user (spec §2.2, §5):
 * the user the session authenticates as could not be established, so the
 * run's own connection could not be checked against it. Nothing was
 * reserved.
 */
export const SCRIPT_OWNER_UNKNOWN_WORDS =
  "script runs start only from a known SAP user: the SAP user this session authenticates as could not be established (over HTTP systeminformation names none; over RFC only a password logon names its user — the user of an SNC logon is in the RFC connection's attributes, which @mcp-abap-adt/sap-rfc-lite and @mcp-abap-adt/connection do not expose yet), so the run's own connection could not be checked against it; nothing was reserved";

/**
 * A handle that names no script run of the caller's long session: unknown,
 * another session's or no handle at all — the same words for each.
 */
export const SCRIPT_RUN_NOT_AVAILABLE_WORDS =
  'no script run of this session with this handle is available';

/** A discard of an ended script run the store refused: nothing changed. */
export const SCRIPT_RUN_DISCARD_FAILED_WORDS =
  'the store refused to discard this script run: it stays readable and can be discarded again';

/**
 * A write the resource store refused for its scope, the one the call named
 * or the store's own choice. The store's reason is never stated: the words
 * are fixed.
 */
export const RESOURCE_SCOPE_REFUSED_WORDS =
  'the resource store does not take this write in its scope; nothing was stored';

/**
 * A resource whose text and description together are larger than the
 * store's bound of one resource (spec §3.3): the bound in MiB and the
 * setting that raises it.
 */
export function resourceTooLargeWords(maxMegabytes: number): string {
  return `the resource's text and description are larger than ${maxMegabytes} MiB together, the bound of one resource; the server's operator raises it with --resource-max-mb (MCP_RESOURCE_MAX_MB, YAML resources.max-mb); nothing was stored`;
}

/**
 * A write of a kind this server's store does not offer, the store not
 * asked: the kinds it keeps are named.
 */
export function resourceKindNotKeptWords(kinds: readonly string[]): string {
  return `this server's resource store keeps no resource of this kind; it keeps: ${kinds.join(', ')}; nothing was stored`;
}

/**
 * A write of a `kind` whose document has `faults`: every one of them, and in
 * `format` what such a document is, so it is corrected from this alone.
 */
export function resourceContentRefusalWords(
  kind: string,
  faults: readonly string[],
  format: string,
): string {
  return `the ${kind} was not stored: ${faults.join('; ')}. ${format}`;
}

/** A discard of what stored prompts name, `prompts` each by its name and URI. */
export function resourceInUseWords(prompts: readonly string[]): string {
  return `nothing was discarded: ${prompts.length === 1 ? 'the prompt' : 'the prompts'} ${prompts.join(', ')} ${prompts.length === 1 ? 'names' : 'name'} it; discard ${prompts.length === 1 ? 'that' : 'those'} first`;
}

/** A write that names no kind, where the store offers no default one. */
export function resourceKindMissingWords(kinds: readonly string[]): string {
  return `kind is missing: give one of ${kinds.join(', ')}; nothing was stored`;
}

/**
 * The words of a run refused at its session's limit (spec §5): the runs of
 * one long session that are executing — a script run from its reservation
 * until it ends, a background run from its start until its finish — in one
 * store. Kept answers count nothing.
 */
function runLimitWords(limit: number): string {
  return `${limit} runs are executing in this session; wait for one to end or stop one`;
}

/** A script run beyond its session's limit (`script_run_limit`). */
export function scriptRunLimitWords(limit: number): string {
  return runLimitWords(limit);
}

/**
 * A script's start of a script beyond the nesting depth in effect
 * (`script_nesting_depth`, the owner's `scriptNestingDepth`): the depth
 * named — how many levels of scripts a script may start below the run the
 * model started.
 */
export function scriptNestingDepthWords(depth: number): string {
  return depth === 0
    ? 'a script starts no script here: the script nesting depth in effect is 0; nothing was started'
    : `a script may start scripts down to ${depth} ${depth === 1 ? 'level' : 'levels'} below the run the model started (the script nesting depth in effect is ${depth}), and this call would start one below that; nothing was started`;
}

/**
 * A call whose system gave no information where it must (ABAP Cloud, which
 * always has `systeminformation`): the endpoint answered without the
 * session user, another error status, or failed — a problem of the ABAP
 * system with a valid configuration (a `404` is
 * `cloud_without_systeminformation`); also a custom resolver that answered
 * nothing or threw (not a credential failure).
 * The tool did not run; the next call asks again. On stdio the same failure
 * at the start ends the process.
 */
export const SYSTEM_LOOKUP_FAILED_WORDS =
  'the ABAP system gave no session user and system id: systeminformation answered without them or with an error, a problem of the ABAP system with a valid configuration; a call needs them before its tool runs, so the tool did not run';

/**
 * A call on an ABAP Cloud destination whose system has no
 * `systeminformation` endpoint (a `404`): every ABAP Cloud system has it,
 * so the configuration or the headers are inconsistent. The tool did not
 * run; nothing is kept, so the next call asks again. On stdio the same
 * answer at the start ends the process.
 */
export const CLOUD_WITHOUT_SYSTEMINFORMATION_WORDS =
  'the destination is stated as ABAP Cloud, but its system has no systeminformation endpoint, which every ABAP Cloud system has: the configuration or the headers are inconsistent; the tool did not run';

/**
 * A call on an on-premise system that gave no information (no
 * `systeminformation`, an answer without the user, an error) and states no
 * user either — no responsible (`SAP_RESPONSIBLE`, `x-sap-responsible`) and
 * no login (the connection's `SAP_USERNAME`, `x-sap-login`): the session
 * user is unknown, so
 * the tool does not run, and the next call asks again. The stdio start ends
 * with its own words (the launcher's).
 */
export const SYSTEM_USER_UNKNOWN_WORDS =
  'the system gave no session user (systeminformation) and the call states no user: set SAP_RESPONSIBLE or SAP_USERNAME (the destination or the environment), or send x-sap-responsible, or x-sap-login with x-sap-url, so the session user is known; the tool did not run';

/**
 * The fixed words of a connection refused because its instance is closed
 * (its stream closed, its close began) while the server keeps running.
 */
export const INSTANCE_CLOSED_WORDS =
  'the server instance is closed: no new connection is opened for it';

/** A background run beyond its session's limit (`background_run_limit`). */
export function backgroundRunLimitWords(limit: number): string {
  return runLimitWords(limit);
}

/**
 * A connection whose system kind no parameter states: `--system-type`,
 * `SAP_SYSTEM_TYPE` (the environment or the `--env` file), YAML
 * `system-type`, an embedder's `systemType` — `onprem`, `cloud` or `legacy`.
 * The kind is never guessed (from the credential, the URL or an answer).
 * Refused before anything is sent to the system.
 */
export const SYSTEM_TYPE_REQUIRED_WORDS =
  'the SAP system type is not stated: set --system-type, SAP_SYSTEM_TYPE (the environment or the --env file) or system-type (YAML) to onprem, cloud or legacy — an embedding host passes systemType; nothing was sent to the system';

/**
 * A member only the on-premise table (`ADT_TYPES_ONPREM`) lists, asked of a
 * connection declared `cloud`. Its tools are not registered for that
 * variant; refused before anything is sent to the system.
 */
export const VARIANT_NOT_SERVED_WORDS =
  'this operation is served on an on-premise system only (system type onprem): the ADT type table of the declared system type does not list it; nothing was sent to the system';

/** The batch tools on an instance whose host gave it no batch owner (`batch`). */
export const BATCH_MODE_UNAVAILABLE_WORDS =
  'batch mode is not available here: the host gave this server none';

/**
 * A call that creates caller-visible state, made over Streamable HTTP
 * without a long session's handle (spec §1.2): refused, nothing sent.
 */
export const LONG_SESSION_REQUIRED_WORDS =
  'open a long session first (SessionOpen, or HandlerSession with action open) and pass its state_handle';

/**
 * A long session's close while it holds a lock (owner, 2026-12-15): the
 * system was changed under that lock, so the close is refused and nothing
 * is stopped; once every lock is released the close goes through.
 */
export const LONG_SESSION_LOCKED_WORDS =
  "the long session holds a lock, so it is not closed and nothing is stopped: an object was locked for a change in it, by this session or by a script run still running in it (locks lists each object). A lock with a lock_handle is this session's: unlock it with the tool that took it, giving its lock_handle and this state_handle. A lock with a run is that script run's: it is released when the run finishes, or when it is stopped (StopScript, compact HandlerScript stop: the stop's cleanup releases it); wait for the run or stop it. Then close the session";

/**
 * The session tools on an instance whose host keeps no long session for it
 * (only the Streamable HTTP server gives one).
 */
export const LONG_SESSION_UNAVAILABLE_WORDS =
  'a long session is not available here: only the Streamable HTTP server keeps one';

/**
 * A call on tools registered with `HandlerExporter.registerOnServer` whose
 * connection provider (the embedder's) threw or rejected with anything but a
 * credential failure: the call has no connection, and the tool did not run.
 * Nothing of what the provider threw is in the words.
 */
export const CONNECTION_PROVIDER_FAILED_WORDS =
  "the embedder's connection provider failed, so this call has no connection; the tool did not run";

/** A begin while a batch of the same kind is open. */
export const BATCH_MODE_ON_WORDS =
  'a batch of this kind is already open on this server: end it before beginning another';

/**
 * A begin or an end while the batch of the other kind is open: a
 * communication batch and a debugger batch are never open together.
 */
export const BATCH_MODE_OTHER_WORDS =
  'the other kind of batch is open on this server (a communication batch and a debugger batch are never open together): end the open one first';

/** An end, or a batch operation, with no batch of that kind open. */
export const BATCH_MODE_OFF_WORDS =
  'no batch of this kind is open on this server: begin one first';

/** A long read given `background: true` in batch mode: refused before anything is recorded. */
export const BATCH_NO_BACKGROUND_WORDS =
  'in batch mode a read takes no background: it is recorded, and the batch is sent at its end';

/**
 * A request of a recorded call after its batch ended: a handler resumed when
 * its number is read sends nothing more, and this refusal is its answer.
 */
export const BATCH_ENDED_WORDS =
  'the batch has ended; this call can send nothing more';

/** The batch end's error: the envelope's answer did not split into parts. */
export const BATCH_UNSPLIT_WORDS =
  "the envelope's answer could not be split into the calls' parts";

/**
 * the batch end's error: fewer parts came than requests were sent, so no part
 * can be matched to its call.
 */
export function batchPartsMismatchWords(
  received: number,
  sent: number,
): string {
  return `${received} of ${sent} parts came; the answers cannot be matched to the calls`;
}

/**
 * the batch end's error (`batch_parts_mismatch`): more parts came than requests
 * were sent. adt-clients settles one part per request and drops the rest
 * unread, so how many more is not known here.
 */
export function batchMorePartsWords(sent: number): string {
  return `more parts came than the ${sent} requests sent; the answers cannot be matched to the calls`;
}

/**
 * A call no entry of `tools/batch-handlers.json` admits, in a communication
 * batch: a request of it depends on another's answer (or it sends none).
 * `recorded`: the calls of the tool the table records (`recordedForms`),
 * named so the caller knows which it may record instead.
 */
export function batchNotRecordableWords(
  tool: string,
  recorded: string,
): string {
  const words = `${tool} with these arguments builds a request from another's answer and cannot be recorded in batch mode: end the batch, then call it`;
  return recorded === ''
    ? words
    : `${words}. Recorded in batch mode, each for some object types: ${tool} with ${recorded}`;
}

/**
 * The same for a call whose steps no low-level tool offers: a message class's
 * update and delete and a message's writes lock, check and write in one call.
 */
export function batchWholeChainWords(tool: string, objectType: string): string {
  return `${tool} of ${objectType} builds a request from another's answer and cannot be recorded in batch mode; it runs its whole chain in one call: end the batch, then call it`;
}

/**
 * A tool refused only because a batch is open (a debugger tool, a
 * leftover-session tool, a registry's own tool), answered as
 * `batch_not_recordable`.
 */
export function batchNotServedWords(tool: string): string {
  return `${tool} is not served while a batch is open`;
}

/**
 * A call whose request is of another session kind than the open batch
 * holds: a batch is homogeneous — LOCK, UNLOCK or stateless, as the first
 * recorded call decided — so every batch end sends one envelope. `kind` and
 * `holds` are the labels of `sessionKindLabel`. `recorded`: the call's
 * number, when an earlier part of it was recorded before this one was
 * refused.
 */
export function batchOtherKindWords(
  tool: string,
  kind: string,
  holds: string,
  recorded?: number,
): string {
  const words = `${tool} is a ${kind} request; this batch holds ${holds} requests — record it in the next batch`;
  return recorded === undefined
    ? words
    : `${words}. An earlier part of this call was recorded, under number ${recorded}, and will be sent at the batch end; its answer under that number is this refusal`;
}

/** An envelope tool, or a read with `envelope_handle`, on an instance whose host gave no envelope owner. */
export const ENVELOPES_UNAVAILABLE_WORDS =
  'this server instance keeps no envelopes';

/**
 * An envelope handle that names no envelope of this session: unknown,
 * another session's, executed, discarded or ended — one answer for all.
 */
export const ENVELOPE_UNAVAILABLE_WORDS = 'envelope is not available';

/** A create refused at the consumer's bound on open envelopes (`--batch-open-envelopes`). */
export function envelopeLimitWords(bound: number): string {
  return `${bound} envelopes are open, the bound set by --batch-open-envelopes / openEnvelopes; execute or discard one first`;
}

/**
 * A recorded read that would send a request built from another's answer:
 * resumed after its envelope's execution, it sends nothing more
 * (`batch_not_recordable`).
 */
export function envelopeDependentWords(tool: string): string {
  return `${tool} sends a request built from another's answer, which an envelope cannot record: call it without envelope_handle`;
}

/** A call given `envelope_handle` that no core entry of `tools/batch-handlers.json` admits. */
export function envelopeNotRecordableWords(tool: string): string {
  return `${tool} is not recorded into an envelope with these arguments; call it without envelope_handle`;
}

/**
 * A second node-structure request in one envelope. `recorded`: the call's
 * number, when a part of it was recorded before this one was refused.
 */
export function envelopeNodeStructureWords(
  recorded: number | undefined,
): string {
  const words =
    'this envelope already holds a node structure read; record this one into another envelope';
  return recorded === undefined
    ? words
    : `${words} (the part recorded before it is sent at execution, under number ${recorded})`;
}

/**
 * `system_type_conflict`'s words: a connection (or a call's context) of one
 * kind, handed to a server, a registration or an exporter whose one kind is
 * another — `none` where it was listed for no kind.
 */
export function systemTypeConflictWords(
  built: 'onprem' | 'cloud',
  stated: 'onprem' | 'cloud' | 'none',
): string {
  return `the system types contradict: the connection was built for ${built} and the server, registration or exporter states ${stated} — one kind: state the kind the connection was built for, or hand it a connection of its kind; nothing was sent to the system`;
}

/**
 * The reasons a `script_uri` is not read — `RunScript`'s refusals for it:
 * not available, not of kind script, the store unavailable, the session
 * ended.
 */
export type ScriptUriRefusalCode =
  | 'resource_not_available'
  | 'resource_kind_mismatch'
  | 'resource_store_unavailable'
  | 'state_unavailable';

/** `code` when it is a reason a `script_uri` is not read; `undefined` otherwise. */
export function scriptUriRefusalCode(
  code: ServerRefusalCode,
): ScriptUriRefusalCode | undefined {
  switch (code) {
    case 'resource_not_available':
    case 'resource_kind_mismatch':
    case 'resource_store_unavailable':
    case 'state_unavailable':
      return code;
    default:
      return undefined;
  }
}

/**
 * A `RunScripts` item whose `script_uri` is not read: `RunScript`'s words
 * for that uri, the item named by its index in `runs` (from 0).
 */
export function scriptItemRefusalWords(
  index: number,
  code: ScriptUriRefusalCode,
): string {
  return `runs[${index}].script_uri: ${WORDS[code]}`;
}

/** The refusals whose words are given at construction. */
type WordedCode =
  | 'system_type_conflict'
  | 'destination_refused'
  | 'background_run_limit'
  | 'script_run_limit'
  | 'script_nesting_depth'
  | 'script_args_invalid'
  | 'script_header_invalid'
  | 'resource_too_large'
  | 'resource_kind_not_kept'
  | 'resource_content_invalid'
  | 'resource_in_use'
  | 'batch_not_recordable'
  | 'batch_other_kind'
  | 'batch_parts_mismatch'
  | 'envelope_limit'
  | 'envelope_not_recordable'
  | 'envelope_node_structure'
  | AccessRefusalCode;

/**
 * The words of `capability_not_served`, as `capabilityNotServedWords`
 * (`capabilities/capabilityCheck.ts`) makes them: a template the compiler
 * holds a refusal to, naming a capability's collection.
 */
export type CapabilityNotServedWords =
  `this system does not serve /sap/bc/adt/${Capability}: its discovery lists the ${string} workspace without it, so this call was not sent`;

/**
 * An access refusal's words: the argument the call named and its value, as
 * given (a package, a request or a table name — no secret).
 */
export function accessRefusalWords(
  code: AccessRefusalCode,
  argument: string,
  value: string,
): string {
  switch (code) {
    case 'package_not_allowed':
      return `${argument} names a package outside the allowed packages: ${value}`;
    case 'package_tree_unreadable':
      return `the package tree above ${value} could not be read, so ${argument} is not checked against the allowed packages`;
    case 'request_not_allowed':
      return `${argument} names a request outside the allowed requests: ${value}`;
    case 'table_not_allowed':
      return `the data of ${value} is not readable through this server`;
  }
}

/** The refusals whose words are fixed. */
type FixedCode = Exclude<
  ServerRefusalCode,
  WordedCode | 'no_connection' | 'capability_not_served'
>;

/** `no_connection`'s words, built from `cause` alone. */
function noConnectionText(cause: string): string {
  return `no connection to the SAP system: the connection failed (${cause}); the next tool call tries again`;
}

/**
 * stdio with `--deferred-logon` (#353): the instance's connection could not
 * be built because the system cannot be reached. The words name the cause
 * code only — never the address, the error's message or a credential.
 */
export function noConnectionWords(cause: ConnectionCauseCode): string {
  return noConnectionText(cause);
}

/**
 * A store operation under a session key that is not live (spec §2.3, §2.4):
 * its long session has ended — above all a run's own call after the session
 * that started it ended.
 */
export const STATE_ENDED_WORDS = 'the session this run belonged to has ended';

/** `guide_not_available` on compact, whose guide finder is HandlerHelp's `find_guide`. */
export const COMPACT_GUIDE_NOT_AVAILABLE_WORDS =
  'no guide is available to you at this URI; HandlerHelp find_guide finds the URIs there are';

/** A resource store that failed or cannot be read. */
export const RESOURCE_STORE_UNAVAILABLE_WORDS =
  'resource storage is unavailable or refused the operation';

const WORDS: Readonly<Record<FixedCode, string>> = {
  inspection_only: INSPECTION_ONLY_WORDS,
  fresh_connection_unavailable: FRESH_CONNECTION_UNAVAILABLE_WORDS,
  credentials_required: CREDENTIALS_REQUIRED_WORDS,
  leftover_sessions_unavailable: LEFTOVER_SESSIONS_UNAVAILABLE_WORDS,
  leftover_session_not_available: LEFTOVER_SESSION_NOT_AVAILABLE_WORDS,
  background_runs_unavailable: BACKGROUND_RUNS_UNAVAILABLE_WORDS,
  background_run_not_available: BACKGROUND_RUN_NOT_AVAILABLE_WORDS,
  background_run_running: BACKGROUND_RUN_RUNNING_WORDS,
  script_runs_unavailable: SCRIPT_RUNS_UNAVAILABLE_WORDS,
  resource_store_unavailable: RESOURCE_STORE_UNAVAILABLE_WORDS,
  resource_not_available: 'no resource is available to you at this URI',
  guide_not_available:
    'no guide is available to you at this URI; FindGuide finds the URIs there are',
  resource_kind_mismatch: 'script_uri must name a resource of kind script',
  resource_scope_refused: RESOURCE_SCOPE_REFUSED_WORDS,
  script_owner_unknown: SCRIPT_OWNER_UNKNOWN_WORDS,
  script_tool_name_conflict: SCRIPT_TOOL_NAME_CONFLICT_WORDS,
  script_tools_unavailable: SCRIPT_TOOLS_UNAVAILABLE_WORDS,
  script_run_not_available: SCRIPT_RUN_NOT_AVAILABLE_WORDS,
  script_run_discard_failed: SCRIPT_RUN_DISCARD_FAILED_WORDS,
  system_lookup_failed: SYSTEM_LOOKUP_FAILED_WORDS,
  cloud_without_systeminformation: CLOUD_WITHOUT_SYSTEMINFORMATION_WORDS,
  system_user_unknown: SYSTEM_USER_UNKNOWN_WORDS,
  system_type_required: SYSTEM_TYPE_REQUIRED_WORDS,
  variant_not_served: VARIANT_NOT_SERVED_WORDS,
  instance_closed: INSTANCE_CLOSED_WORDS,
  batch_mode_unavailable: BATCH_MODE_UNAVAILABLE_WORDS,
  batch_mode_on: BATCH_MODE_ON_WORDS,
  batch_mode_other: BATCH_MODE_OTHER_WORDS,
  batch_mode_off: BATCH_MODE_OFF_WORDS,
  batch_no_background: BATCH_NO_BACKGROUND_WORDS,
  batch_ended: BATCH_ENDED_WORDS,
  batch_unsplit: BATCH_UNSPLIT_WORDS,
  envelopes_unavailable: ENVELOPES_UNAVAILABLE_WORDS,
  envelope_unavailable: ENVELOPE_UNAVAILABLE_WORDS,
  long_session_unavailable: LONG_SESSION_UNAVAILABLE_WORDS,
  long_session_required: LONG_SESSION_REQUIRED_WORDS,
  state_unavailable: STATE_ENDED_WORDS,
  connection_provider_failed: CONNECTION_PROVIDER_FAILED_WORDS,
  abapgit_not_served: ABAPGIT_NOT_SERVED_WORDS,
  support_read_not_served: SUPPORT_READ_NOT_SERVED_WORDS,
  abapgit_import_not_allowed: ABAPGIT_IMPORT_NOT_ALLOWED_WORDS,
  abapgit_background_not_declared: ABAPGIT_BACKGROUND_NOT_DECLARED_WORDS,
  abapgit_package_required: ABAPGIT_PACKAGE_REQUIRED_WORDS,
  abapgit_repository_unknown: ABAPGIT_REPOSITORY_UNKNOWN_WORDS,
  abapgit_run_log_not_paired: ABAPGIT_RUN_LOG_NOT_PAIRED_WORDS,
  abapgit_run_log_ambiguous: ABAPGIT_RUN_LOG_AMBIGUOUS_WORDS,
  abapgit_run_log_not_served: ABAPGIT_RUN_LOG_NOT_SERVED_WORDS,
  abapgit_overwrite_duplicate: ABAPGIT_OVERWRITE_DUPLICATE_WORDS,
  abapgit_overwrite_not_declared: ABAPGIT_OVERWRITE_NOT_DECLARED_WORDS,
  abapgit_overwrite_ambiguous: ABAPGIT_OVERWRITE_AMBIGUOUS_WORDS,
  abapgit_overwrite_not_listed: ABAPGIT_OVERWRITE_NOT_LISTED_WORDS,
  abapgit_url_refused: ABAPGIT_URL_REFUSED_WORDS,
  abapgit_endpoint_refused: ABAPGIT_ENDPOINT_REFUSED_WORDS,
  abapgit_not_admitted: ABAPGIT_NOT_ADMITTED_WORDS,
};

/** What the reader knows of a refusal: recorded at construction. */
const recorded = new WeakMap<
  object,
  { readonly code: ServerRefusalCode; readonly words: string }
>();

export class ServerRefusal extends Error {
  /** Which refusal: the answer's `error`. */
  readonly serverRefusal: ServerRefusalCode;

  /** A refusal in its fixed words. */
  constructor(code: FixedCode);
  /**
   * `destination_refused` in vetted words: a parameter's label and the
   * user's own input (a path they gave) — never a file's content.
   * `background_run_limit` in `backgroundRunLimitWords`;
   * `script_run_limit` in `scriptRunLimitWords`;
   * `script_nesting_depth` in `scriptNestingDepthWords`;
   * `script_args_invalid` in `scriptArgsRefusalWords`;
   * `script_header_invalid` in `scriptHeaderRefusalWords`;
   * `resource_too_large` in `resourceTooLargeWords`;
   * `resource_kind_not_kept` in `resourceKindNotKeptWords`;
   * `resource_content_invalid` in `resourceContentRefusalWords`;
   * `resource_in_use` in `resourceInUseWords`;
   * `batch_not_recordable` in `batchNotRecordableWords` or
   * `batchNotServedWords`; `batch_other_kind` in `batchOtherKindWords`;
   * `batch_parts_mismatch` in `batchPartsMismatchWords` or
   * `batchMorePartsWords`; `envelope_limit` in `envelopeLimitWords`,
   * `envelope_not_recordable` in `envelopeNotRecordableWords`,
   * `envelope_node_structure` in `envelopeNodeStructureWords`; an access
   * refusal in `accessRefusalWords`.
   */
  constructor(code: WordedCode, words: string);
  /** `capability_not_served` in `capabilityNotServedWords`, by type. */
  constructor(code: 'capability_not_served', words: CapabilityNotServedWords);
  /** `fresh_connection_unavailable` on the exporter paths, in their own words. */
  constructor(
    code: 'fresh_connection_unavailable',
    words: typeof NO_RUN_CONNECTION_SOURCE_WORDS,
  );
  /** `guide_not_available` on compact, in its finder's words. */
  constructor(
    code: 'guide_not_available',
    words: typeof COMPACT_GUIDE_NOT_AVAILABLE_WORDS,
  );
  /** `no_connection`, its words built from the listed `cause` (`noConnectionWords`). */
  constructor(code: 'no_connection', cause: ConnectionCauseCode);
  /**
   * A `RunScripts` item's `script_uri` not read: `RunScript`'s words for
   * it, with the item's index (`scriptItemRefusalWords`).
   */
  constructor(code: ScriptUriRefusalCode, at: { readonly item: number });
  constructor(
    code: ServerRefusalCode,
    given?: string | { readonly item: number },
  ) {
    const words = typeof given === 'string' ? given : undefined;
    const uriCode =
      typeof given === 'object' ? scriptUriRefusalCode(code) : undefined;
    const text =
      typeof given === 'object' && uriCode !== undefined
        ? scriptItemRefusalWords(given.item, uriCode)
        : code === 'no_connection'
          ? noConnectionText(words ?? '')
          : ((code === 'fresh_connection_unavailable' ||
                code === 'guide_not_available') &&
                words !== undefined) ||
              code === 'destination_refused' ||
              code === 'system_type_conflict' ||
              code === 'background_run_limit' ||
              code === 'script_run_limit' ||
              code === 'script_nesting_depth' ||
              code === 'script_args_invalid' ||
              code === 'script_header_invalid' ||
              code === 'resource_too_large' ||
              code === 'resource_kind_not_kept' ||
              code === 'resource_content_invalid' ||
              code === 'resource_in_use' ||
              code === 'batch_not_recordable' ||
              code === 'batch_other_kind' ||
              code === 'batch_parts_mismatch' ||
              code === 'envelope_limit' ||
              code === 'envelope_not_recordable' ||
              code === 'envelope_node_structure' ||
              code === 'capability_not_served' ||
              code === 'package_not_allowed' ||
              code === 'package_tree_unreadable' ||
              code === 'request_not_allowed' ||
              code === 'table_not_allowed'
            ? (words ?? '')
            : WORDS[code];
    super(text);
    this.name = 'ServerRefusal';
    this.serverRefusal = code;
    recorded.set(this, { code, words: text });
  }
}

/** The refusal `value` is, when the server built it; `undefined` otherwise. Total. */
export function serverRefusalOf(
  value: unknown,
): { readonly code: ServerRefusalCode; readonly words: string } | undefined {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return undefined;
  }
  return recorded.get(value);
}
