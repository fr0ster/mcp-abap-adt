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
 *   SAP's (`sapUserOf`): none, or no `systeminformation` (`404`), is
 *   `script_owner_unknown`; any other failure of the read is thrown as it
 *   came. Nothing is reserved before this settles.
 * - **the run's connections**: a run-scoped source (`runConnectionSource`)
 *   built for the run once it is held — the exporter's `freshConnection`,
 *   else `openFreshConnection` of the starting connection — bound only to
 *   the connections the run owns (each session's and each replacement), so a
 *   lock session or a long read opened from them comes from it; dropped at
 *   the run's cleanup, after the run was latched, so an `open()` still in
 *   flight ends its connection on arrival.
 * - **an embedder tool's call** (`embedderDispatch`): through the run's own
 *   dispatcher (what `list` answered at its start), outside the run's
 *   owner and request scope, as on the server — with the run's call
 *   signal, which a stop aborts —, so a connection it opens is never the
 *   run's.
 * - **every library call**: registered with the run (`trackRunCall`, shared
 *   with the server's run), run as the run's, in the call's signal scope
 *   (`runWithRequestSignal`) — so `admit`, the access checks and the
 *   handler all see the stop —; the shared front's library steps
 *   (`libraryDispatch`, `notOfferedWords`), then the call's session in its
 *   turn (`runSessions`, the server's run's: the session the call names,
 *   admitted against its locks by the lock handle the tool declares and its
 *   read-only kind, the kind checked on every take, replaced when SAP ended
 *   its session, only its own held locks then gone, the turn given back
 *   when the call answers), an abort check, and the exporter's
 *   wrapped entry on it; the answer is the plain registration's conversion
 *   (`plainToolAnswer`).
 * - **long reads** (`scriptRunInvoke`, the invocation the context wraps
 *   every entry with, through the exporter's `wrap`): `isLongTool(name) && isLongRead(name, args)` runs through
 *   `runLongCall` on a connection of its own, opened from the call's
 *   session's connection, the request signal checked inside its callback — after the
 *   acquisition, immediately before the handler. A run mode (HandlerGet's
 *   `UNIT_TEST`, `ACTIVATION_STATUS`, …) runs on the call's session's connection.
 *
 * Identity stays 26.2.0's (spec §6.2): the first connection's SAP user is
 * compared with the caller's (`sameUser`); nothing else is checked.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { adtSystemKey, withoutTrailingSlashes } from '../adtHeaders/systemKey';
import { siblingRecordOf } from '../connectionFactory';
import {
  type HandlerContext,
  type HandlerEntry,
  invalidArgumentsWords,
  type SapEnvironment,
  schemaOn,
  type ToolArgs,
} from '../handlers/interfaces';
import { isJsonObject, type JsonValue } from '../json';
import { runLongCall } from '../longCall';
import { isLongRead, isLongTool } from '../longTools';
import { runAsOwner } from '../ownedConnections';
import {
  currentRequestSignal,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../requestSignal';
import { statedSystemKind } from '../systemKind';
import { plainToolAnswer } from '../toolResult';
import {
  type RunSession,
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
import { type ScriptOwnerRefusal, sameSapUser, sapUserOf } from './identity';
import type { RunContext } from './run';
import {
  type RunConnectionFactory,
  runConnectionSource,
} from './runConnections';
import type { ScriptCaller, ScriptToolAnswer } from './scriptTools';
import type { ScriptedRun } from './start';

type Logger = HandlerContext['logger'];

/** How a wrapped entry runs its original handler (`HandlerExporter.wrapEntry`'s seam). */
export type EntryInvoke = (
  call: HandlerEntry['call'],
  context: HandlerContext,
  args: ToolArgs,
) => ReturnType<HandlerEntry['call']>;

/**
 * The caller of a call on an exporter path (spec §6.1) — what the strategy
 * is told and the run's own connection is compared with —,
 * read on `connection` — the starting call's —, or why none can be named,
 * nothing reserved. A failure of the user's read other than SAP naming no
 * user (or not serving `systeminformation`) is thrown as it came.
 */
export async function exporterCaller(
  connection: IAbapConnection,
): Promise<ScriptCaller | { readonly refused: ScriptOwnerRefusal }> {
  const system = await exporterSystemKey(connection);
  if (system === undefined) return { refused: 'script_runs_unavailable' };
  const record = siblingRecordOf(connection);
  const client =
    record === undefined ? '' : (record.settings.client ?? '').trim();
  const user = await sapUserOf(connection);
  if (user === undefined) return { refused: 'script_owner_unknown' };
  return { system, client, user };
}

/**
 * The key of the system a connection on an exporter path reaches: a
 * connection the library built by its destination key (`adtSystemKey`); any
 * other by its URL, `["http", <URL>, ""]`; `undefined` when it answers no
 * URL (none, empty, or a throw). The caller's system (`exporterCaller`) and
 * the key abapGit's availability is kept by (`abapGitServed`).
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

/**
 * The invocation a run's entries are wrapped with (`wrapEntry(entry,
 * scriptRunInvoke(name, logger))`, spec §4.1 H10/H11): a long read through
 * `runLongCall` on a connection of its own opened from the call's
 * connection — its session's —, the request signal checked inside its
 * callback, immediately before the handler; anything else as the entry
 * runs it.
 */
export function scriptRunInvoke(name: string, logger: Logger): EntryInvoke {
  return (call, context, args) => {
    if (!(isLongTool(name) && isLongRead(name, args))) {
      return call(context, args);
    }
    const signal = currentRequestSignal() ?? new AbortController().signal;
    return runLongCall({
      name,
      connection: context.connection,
      logger,
      run: (own) => {
        throwIfRequestAborted(signal);
        return call({ ...context, connection: own }, args);
      },
    });
  };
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
   * stated scope, the access checks, its strategies and logger, `invoke`
   * where the handler runs. The context hands every entry `scriptRunInvoke`.
   */
  readonly wrap: (entry: HandlerEntry, invoke: EntryInvoke) => HandlerEntry;
  /** The strategy as captured at the start, and the caller. */
  readonly scripted: ScriptedRun;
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
}

/**
 * The builder of a run's context on an exporter path (see the file header),
 * for the start's context form. Every entry is wrapped here, once, with the
 * run's invocation (`scriptRunInvoke`).
 */
export function exporterRunContext(
  input: ExporterRunInput,
): (run: object, parallelCalls: number) => RunContext {
  const { scripted, exporter } = input;
  const entries = new Map<string, RunEntry>();
  /** Each tool's own declaration of the lock handle a call names. */
  const heldLockOf = new Map<string, HandlerEntry['heldLockOf']>();
  for (const [name, tool] of input.entries) {
    entries.set(name, {
      entry: input.wrap(tool.entry, scriptRunInvoke(name, exporter.logger)),
      readOnly: tool.readOnly,
    });
    heldLockOf.set(name, tool.entry.heldLockOf);
  }
  return (run, parallelCalls) => {
    const source = runConnectionSource(
      run,
      input.runConnections.from,
      input.runConnections.factory,
      exporter.logger,
    );
    const locks = runState();
    const sessions = runSessions({
      open: async () => {
        const opened = await source.open();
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
    });
    const execute = async (
      name: string,
      args: JsonValue,
      signal: AbortSignal,
      key: number,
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
      // The call on its session, in that session's turn, held until it
      // answers; refused in the session's words, nothing sent.
      let turn: Awaited<ReturnType<typeof sessions.turn>>;
      try {
        turn = await sessions.turn(
          key,
          {
            lockHandle: heldLockOf.get(name)?.(toolArgs),
            readOnly: tool.readOnly,
          },
          signal,
        );
      } catch (thrown) {
        return plainToolAnswer({ thrown });
      }
      if ('refused' in turn) return refused(turn.refused);
      try {
        const connection = await turn.take(signal);
        throwIfRequestAborted(signal);
        const result = await tool.entry.call(
          contextOn(connection, turn, signal),
          toolArgs,
        );
        return plainToolAnswer({ result });
      } catch (thrown) {
        return plainToolAnswer({ thrown });
      } finally {
        turn.release();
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
      libraryDispatch(
        scripted,
        entries,
        name,
        args,
        signal,
        (scope) => execute(name, args, scope, key),
        { notOfferedWords: true },
      ).catch((thrown: unknown) => plainToolAnswer({ thrown }));

    return {
      connect: () => sessions.connect(),
      sameUser: async (connection) =>
        sameSapUser(scripted.caller.user, await sapUserOf(connection)),
      // The embedder's tool runs outside the run's owner and request scope,
      // as on the server (spec §4.4): with the run's call signal, which a
      // stop aborts; only the library's steps are the run's call.
      // A session outside the run's is refused first, whatever the tool.
      dispatch: (name, args, signal, session) => {
        const outside = sessionKeyRefusal(session, parallelCalls);
        if (outside !== undefined) return Promise.resolve(refused(outside));
        return (
          embedderDispatch(scripted, name, args, signal) ??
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
      // session's locks in its turn, after the call in flight on it.
      releaseLocks: (signal) =>
        runAsOwner(run, () => sessions.releaseLocks(signal)),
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
    };
  };
}
