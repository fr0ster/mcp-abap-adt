/**
 * A script run's context on the exporter paths (spec §4.1, §6.1–6.3): built
 * by `HandlerExporter` without a server.
 *
 * - **the caller** (`exporterCaller`) — the starting connection's identity,
 *   never the run's owner (the run is its session's, spec §2.2): a connection the
 *   library built (a sibling record) is named by its destination key
 *   (`adtSystemKey`) and its settings' client; any other by its URL,
 *   `["http", <URL>, ""]`, client `''` — no stated-system fallback (the
 *   owner's decision): no URL is `script_runs_unavailable`. The user is
 *   `sapUserOf` (over RFC the password logon's user SAP accepted, over
 *   HTTP SAP's `systeminformation`): none, or no `systeminformation` (`404`), is
 *   `script_owner_unknown`; any other failure of the read is thrown as it
 *   came. Nothing is reserved before this settles.
 * - **the run's connections**: a run-scoped source (`runConnectionSource`)
 *   built for the run once it is held — the exporter's `freshConnection`,
 *   else `openFreshConnection` of the starting connection — bound only to
 *   the connections the run owns (each session's and each replacement), so a
 *   lock session or a long read opened from them comes from it; dropped at
 *   the run's cleanup, after the run was latched, so an `open()` still in
 *   flight ends its connection on arrival.
 * - **an embedder tool's call** (`embedderDispatch`): in its session's turn,
 *   as a library call's, through the run's own dispatcher (what `list`
 *   answered at its start), outside the run's owner and request scope, as
 *   on the server — with the run's call signal, which a stop aborts —, so a
 *   connection it opens is never the run's.
 * - **every library call**: registered with the run (`trackRunCall`, shared
 *   with the server's run), run as the run's, in the call's signal scope
 *   (`runWithRequestSignal`) — so `admit`, the access checks and the
 *   handler all see the stop —; the shared front's library steps
 *   (`libraryDispatch`, `notOfferedWords`) — the call's place in its
 *   session's order taken before the strategy's `admit`, so calls on one
 *   session run in the order the script made them —, then, in that
 *   session's turn (`runSessions`, the server's run's), `admit`, the schema,
 *   the call admitted against the session's locks by the lock handle the
 *   tool declares (and whether it takes a lock), the kind checked on every take,
 *   the connection replaced when SAP ended its session (only its own held
 *   locks then gone), an abort check, and the exporter's wrapped entry on
 *   it, the turn given back when the call answers; the answer is the plain registration's conversion
 *   (`plainToolAnswer`).
 * - **the script's own `RunScript`**: the call's context
 *   carries the run's ports (`nested`, the owner's for this run), so the
 *   sub-runs start from this run's source — the same map, captured strategy
 *   and session —, a saved script read through `readScript`. Such a call
 *   keeps its session's turn and takes no SAP connection.
 * - **long reads** run as any other call: on the call's session's
 *   connection, in that session's turn — a run has no main flow for a
 *   connection of their own (`runLongCall`) to free —, as do the run modes
 *   (HandlerRead's `UNIT_TEST`, `ACTIVATION_STATUS`, …).
 *
 * Identity stays 26.2.0's (spec §6.2): the first connection's SAP user is
 * compared with the caller's (`sameUser`); nothing else is checked.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { adtSystemKey, withoutTrailingSlashes } from '../adtHeaders/systemKey';
import type { CapabilityMap } from '../capabilities/capabilityMap';
import { siblingRecordOf } from '../connectionFactory';
import {
  type HandlerContext,
  type HandlerEntry,
  invalidArgumentsWords,
  type SapEnvironment,
  schemaOn,
  type ToolArgs,
} from '../handlers/interfaces';
import { noConnection } from '../handlers/noConnection';
import { isJsonObject, type JsonValue } from '../json';
import { runAsOwner, withCleanupPermit } from '../ownedConnections';
import {
  raceRequestSignal,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../requestSignal';
import type { ResourceTools } from '../resources/port';
import { statedSystemKind } from '../systemKind';
import { plainToolAnswer } from '../toolResult';
import {
  type RunSession,
  type RunSessionPlace,
  runSessions,
  runState,
  sessionKeyRefusal,
  trackRunCall,
} from './dispatcher';
import { refused } from './exclusions';
import {
  embedderDispatch,
  libraryDispatch,
  type MappedTool,
  notOfferedWords,
} from './front';
import {
  type ConnectionUsers,
  type ScriptOwnerRefusal,
  sameSapUser,
} from './identity';
import {
  type RunConnectionFactory,
  runConnectionSource,
} from './runConnections';
import type { ScriptCaller, ScriptToolAnswer } from './scriptTools';
import type { RunContextBuilder, ScriptedRun } from './start';
import {
  RunTemporaryObjects,
  type TemporaryDeletion,
} from './temporaryObjects';

type Logger = HandlerContext['logger'];

/**
 * The caller of a call on an exporter path (spec §6.1) — what the strategy
 * is told and the run's own connection is compared with —,
 * read on `connection` — the starting call's —, or why none can be named,
 * nothing reserved. A failure of the user's read other than SAP naming no
 * user (or not serving `systeminformation`) is thrown as it came. The user
 * is the one `users` keeps for `connection` (resolved once).
 */
export async function exporterCaller(
  connection: IAbapConnection,
  users: ConnectionUsers,
): Promise<ScriptCaller | { readonly refused: ScriptOwnerRefusal }> {
  const system = await exporterSystemKey(connection);
  if (system === undefined) return { refused: 'script_runs_unavailable' };
  const record = siblingRecordOf(connection);
  const client =
    record === undefined ? '' : (record.settings.client ?? '').trim();
  const user = await users.of(connection);
  if (user === undefined) return { refused: 'script_owner_unknown' };
  return { system, client, user };
}

/**
 * The key of the system a connection on an exporter path reaches: a
 * connection the library built by its destination key (`adtSystemKey`); any
 * other by its URL, `["http", <URL>, ""]`; `undefined` when it answers no
 * URL (none, empty, or a throw). The caller's system (`exporterCaller`) and
 * the key the capability map is read by (`AdtHeaderPairs.capabilities`).
 */
export async function exporterSystemKey(
  connection: IAbapConnection,
): Promise<string | undefined> {
  const record = siblingRecordOf(connection);
  if (record !== undefined) return adtSystemKey(record.settings);
  let url: string | undefined;
  try {
    url = await connection.getBaseUrl();
  } catch {
    return undefined;
  }
  const trimmed = url === undefined ? '' : withoutTrailingSlashes(url.trim());
  return trimmed === '' ? undefined : JSON.stringify(['http', trimmed, '']);
}

/** One library tool of a run on an exporter path, as the exporter hands it out. */
export interface RunEntry extends MappedTool {
  /** The entry before the exporter wraps it: the context wraps it for the run. */
  readonly entry: HandlerEntry;
}

/** What the exporter gives a run's context. */
export interface ExporterRunInput {
  /** The path's map (spec §4.0): each tool's entry, not yet wrapped. */
  readonly entries: ReadonlyMap<string, RunEntry>;
  /**
   * The exporter's wrapping (`wrapEntry`): the schema on its kind, the
   * stated scope, the access checks, its strategies and logger.
   */
  readonly wrap: (entry: HandlerEntry) => HandlerEntry;
  /** The strategy as captured at the start, and the caller. */
  readonly scripted: ScriptedRun;
  /**
   * The exporter's held SAP users (`ConnectionUsers`): the run's own
   * connections get theirs there, resolved once each.
   */
  readonly users: ConnectionUsers;
  /** Where the run's connections come from (spec §6.3). */
  readonly runConnections: {
    /** The starting call's connection: an identity reference only. */
    readonly from: IAbapConnection;
    /** The exporter's `freshConnection`; absent: `openFreshConnection` of `from`. */
    readonly factory: RunConnectionFactory | undefined;
  };
  readonly exporter: {
    readonly logger: Logger;
    readonly strategies: Pick<
      HandlerContext,
      | 'sapAnswerStrategy'
      | 'lineMatchStrategy'
      | 'codeAnalyzer'
      | 'partsPerEnvelope'
      | 'requestsInFlight'
      | 'sqlLineBreak'
    >;
    readonly systemType: SapEnvironment | undefined;
  };
  /**
   * Reads a saved script for a sub-run the run's script starts (`RunScript` with
   * `script_uri`), under the session the top run was
   * started in; absent where the path's script view serves no reading.
   */
  readonly readScript?:
    | ((uri: string, signal: AbortSignal) => Promise<string>)
    | undefined;
  /**
   * Whether the run may create temporary objects (`--allow-workaround`,
   * never on ABAP Cloud): its calls are judged by the rule, and its cleanup
   * deletes what it left. Absent: no permission.
   */
  readonly temporaryObjects?: boolean | undefined;
  /**
   * Whether the run may make temporary abapGit links (`--allow-workaround`,
   * on ABAP Cloud alone): its link calls are judged by the rule, and its
   * cleanup removes what it left. Absent: no permission.
   */
  readonly temporaryLinks?: boolean | undefined;
  /** What `mcp.writes` tells the run: whether the served set writes. Absent: `false`. */
  readonly writes?: boolean | undefined;
  /**
   * What `mcp.capabilities()` tells the run: the capability map of the
   * caller's system (`AdtHeaderPairs.capabilities`). Absent: every
   * capability `unknown`.
   */
  readonly capabilities?: CapabilityMap | undefined;
  /**
   * The resource tools the run's answer is placed in, under the session the
   * run is started in (`RunContext.answerResources`); absent where the
   * path keeps no store.
   */
  readonly answerResources?:
    | ((signal: AbortSignal) => ResourceTools)
    | undefined;
}

/**
 * The builder of a run's context on an exporter path (see the file header),
 * for the start's context form. Every entry is wrapped here, once.
 */
export function exporterRunContext(input: ExporterRunInput): RunContextBuilder {
  const { scripted, exporter } = input;
  const entries = new Map<string, RunEntry>();
  /** Each tool's own declaration of the lock handle a call names. */
  const heldLockOf = new Map<string, HandlerEntry['heldLockOf']>();
  /** Each tool's own declaration of a lock its call takes. */
  const takesLock = new Map<string, HandlerEntry['takesLock']>();
  /**
   * The tools that start the script's sub-runs, as handed out, and those of
   * the read envelopes and the batch: they work on no connection, so a call
   * of one takes none of the run's. No owner of envelopes or of a batch is
   * here, as for a model's call on this path: refused in the same words.
   */
  const starts = new Map<string, HandlerEntry>();
  for (const [name, tool] of input.entries) {
    entries.set(name, {
      entry: input.wrap(tool.entry),
      readOnly: tool.readOnly,
    });
    heldLockOf.set(name, tool.entry.heldLockOf);
    takesLock.set(name, tool.entry.takesLock);
    if (tool.entry.scriptRunStart === true || tool.entry.scriptBatch === true)
      starts.set(name, tool.entry);
  }
  const { readScript } = input;
  return (run, parallelCalls, nested) => {
    const source = runConnectionSource(
      run,
      input.runConnections.from,
      input.runConnections.factory,
      exporter.logger,
    );
    const locks = runState();
    const sessions = runSessions({
      open: async (born) => {
        const opened = await source.open(born);
        source.attach(opened);
        return opened;
      },
      runState: locks,
      systemType: exporter.systemType,
      kindRequired: false,
    });
    const contextOn = (
      connection: IAbapConnection,
      session: RunSession,
      signal: AbortSignal,
    ): HandlerContext => ({
      connection,
      logger: exporter.logger,
      state: locks.state,
      heldLocks: session.heldLocks,
      onMainConnection: async (send) => send(await session.take(signal)),
      ...exporter.strategies,
      ...(exporter.systemType !== undefined
        ? { systemType: exporter.systemType }
        : {}),
      // The script's own RunScript: the run's ports, which the
      // exporter's wrapper keeps (`withScriptRunPort`) — its sub-runs start
      // from this run's source, never from a port of the model's call.
      ...nested?.(
        readScript === undefined
          ? undefined
          : (uri) => raceRequestSignal(readScript(uri, signal), signal),
      ),
    });
    /**
     * The call in its session's turn — the place the shared front took and
     * gives back —: the schema, the lock-state check, then the wrapped
     * entry on the session's connection.
     */
    const execute = async (
      name: string,
      args: JsonValue,
      signal: AbortSignal,
      place: RunSessionPlace,
    ): Promise<ScriptToolAnswer> => {
      const tool = entries.get(name);
      if (tool === undefined) return refused(notOfferedWords(name));
      // The child's arguments are data from outside the type system: the
      // wrapped entry's schema is their check, as the SDK's parse is a
      // model's; `null` stands for none, as on the server's path. Anything
      // else that is no object is refused by that schema here, in its
      // words, nothing sent.
      let toolArgs: ToolArgs;
      if (args === null) toolArgs = {};
      else if (isJsonObject(args)) toolArgs = args;
      else {
        const definition = tool.entry.toolDefinition;
        const parsed = schemaOn(
          definition,
          statedSystemKind(exporter.systemType),
        ).safeParse(args);
        return plainToolAnswer({
          thrown: new Error(
            invalidArgumentsWords(
              definition.name,
              parsed.success ? [] : parsed.error.issues,
            ),
          ),
        });
      }
      // The call admitted against its session's locks; refused in the
      // session's words, nothing sent.
      let session: RunSession | { readonly refused: string };
      try {
        session = place.admit({
          lockHandle: heldLockOf.get(name)?.(toolArgs),
          takesLock: takesLock.get(name)?.(toolArgs) === true,
        });
      } catch (thrown) {
        return plainToolAnswer({ thrown });
      }
      if ('refused' in session) return refused(session.refused);
      // A start of a sub-run works on no connection: in its session's
      // turn, but that session's SAP connection is not taken — a
      // connection that cannot be opened never masks the call's own
      // refusals (the nesting depth, `wait: false`). The entry parses its
      // arguments with its own schema.
      const start = starts.get(name);
      if (start !== undefined) {
        try {
          throwIfRequestAborted(signal);
          const result = await start.call(
            contextOn(noConnection, session, signal),
            toolArgs,
          );
          return plainToolAnswer({ result });
        } catch (thrown) {
          return plainToolAnswer({ thrown });
        }
      }
      try {
        const connection = await session.take(signal);
        throwIfRequestAborted(signal);
        const result = await tool.entry.call(
          contextOn(connection, session, signal),
          toolArgs,
        );
        return plainToolAnswer({ result });
      } catch (thrown) {
        return plainToolAnswer({ thrown });
      }
    };

    /**
     * The shared front's library steps, then `execute`. Its own throw (a
     * stop during `admit`, step 5) is answered as the plain registration
     * answers a rejection.
     */
    const front = (
      name: string,
      args: JsonValue,
      signal: AbortSignal,
      key: number,
    ): Promise<ScriptToolAnswer> =>
      libraryDispatch<RunSessionPlace>(
        scripted,
        entries,
        name,
        args,
        signal,
        (scope, place) => execute(name, args, scope, place),
        {
          notOfferedWords: true,
          // The call's place in its session's order, taken before `admit`.
          place: (scope) => sessions.place(key, scope),
        },
      ).catch((thrown: unknown) => plainToolAnswer({ thrown }));

    return {
      connect: () => sessions.connect(),
      sameUser: async (connection) =>
        sameSapUser(scripted.caller.user, await input.users.of(connection)),
      // The embedder's tool runs outside the run's owner and request scope,
      // as on the server (spec §4.4): with the run's call signal, which a
      // stop aborts, in its session's turn; only the library's steps are the
      // run's call. A session outside the run's is refused first, whatever
      // the tool.
      dispatch: (name, args, signal, session) => {
        const outside = sessionKeyRefusal(session, parallelCalls);
        if (outside !== undefined) return Promise.resolve(refused(outside));
        return (
          embedderDispatch(scripted, name, args, signal, (scope) =>
            sessions.place(session, scope),
          ) ??
          trackRunCall(
            run,
            name,
            signal,
            (fn) => fn(),
            (own) =>
              runWithRequestSignal(own, () => front(name, args, own, session)),
          )
        ).catch((thrown: unknown) => plainToolAnswer({ thrown }));
      },
      // As the run's: a connection an unlock opens is the run's. Each
      // session ends on its own: one holding or taking a lock releases it in
      // its turn, after the call in flight on it; any other logs off at once.
      endSessions: (signal) =>
        runAsOwner(run, () => sessions.endSessions(signal)),
      heldLocks: () => ({
        held: locks.held(),
        inFlight: sessions.lockCallsInFlight(),
      }),
      dispose: async () => {
        try {
          await locks.dispose();
        } finally {
          // The run is latched by now (its stop or its decision): an
          // `open()` still in flight ends its connection on arrival.
          source.drop();
        }
      },
      logger: exporter.logger,
      writes: input.writes === true,
      systemType: exporter.systemType,
      ...(input.capabilities !== undefined
        ? { capabilities: input.capabilities }
        : {}),
      ...(input.answerResources !== undefined
        ? { answerResources: input.answerResources }
        : {}),
      ...(input.temporaryObjects === true || input.temporaryLinks === true
        ? {
            temporaryObjects: new RunTemporaryObjects(
              (tool) => entries.get(tool)?.entry.temporaryObject === true,
              {
                classes: input.temporaryObjects === true,
                links: input.temporaryLinks === true,
              },
            ),
            // The run is latched by now: each deletion runs on session 0 in
            // its turn, its connection opened under the run's cleanup permit.
            removeTemporary: (
              deletions: readonly TemporaryDeletion[],
              shutdown: AbortSignal,
            ) =>
              runAsOwner(run, () =>
                withCleanupPermit(run, async () => {
                  if (shutdown.aborted) return undefined;
                  await sessions.releaseLocks(shutdown);
                  const answers: ScriptToolAnswer[] = [];
                  for (const deletion of deletions) {
                    if (shutdown.aborted) return undefined;
                    const place = await sessions.place(0, shutdown);
                    try {
                      answers.push(
                        await runWithRequestSignal(shutdown, () =>
                          execute(
                            deletion.tool,
                            deletion.args,
                            shutdown,
                            place,
                          ),
                        ),
                      );
                    } finally {
                      place.release();
                    }
                  }
                  return answers;
                }),
              ),
          }
        : {}),
    };
  };
}
