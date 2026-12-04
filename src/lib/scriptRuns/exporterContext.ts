/**
 * A script run's context on the exporter paths (spec §4.1, §6.1–6.3): built
 * by `HandlerExporter` without a server.
 *
 * - **the caller and the owner key** (`exporterCaller`): a connection the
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
 *   the connections the run owns (its main one and each replacement), so a
 *   lock session or a long read opened from them comes from it; dropped at
 *   the run's cleanup, after the run was latched, so an `open()` still in
 *   flight ends its connection on arrival.
 * - **every call**: registered with the run (`registerActiveTool`, the run
 *   its key), run as the run's (`runAsOwner`), in the call's signal scope
 *   (`runWithRequestSignal`) — so `admit`, the access checks and the
 *   handler all see the stop —; the shared front (`scriptedDispatch`,
 *   `notOfferedWords`), then the run's main connection taken (the kind
 *   checked on every take, replaced when SAP ended its session, the held
 *   locks then gone), an abort check, and the exporter's wrapped entry on
 *   it; the answer is the plain registration's conversion (`plainToolAnswer`).
 * - **long reads** (`scriptRunInvoke`, the invocation the run's entries are
 *   wrapped with): `isLongTool(name) && isLongRead(name, args)` runs through
 *   `runLongCall` on a connection of its own, opened from the run's main
 *   connection, the request signal checked inside its callback — after the
 *   acquisition, immediately before the handler. A run mode (HandlerGet's
 *   `UNIT_TEST`, `ACTIVATION_STATUS`, …) runs on the main connection.
 *
 * Identity stays 26.2.0's (spec §6.2): the first connection's SAP user is
 * compared with the caller's (`sameUser`); nothing else is checked.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { registerActiveTool, shutdownRefusalAnswer } from '../activeTools';
import { adtSystemKey, withoutTrailingSlashes } from '../adtHeaders/systemKey';
import { admitOnKind, siblingRecordOf } from '../connectionFactory';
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
import { endConnection, runAsOwner } from '../ownedConnections';
import {
  currentRequestSignal,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../requestSignal';
import { InstanceState } from '../state/InstanceState';
import { NO_IDLE_BOUND } from '../state/idleBound';
import { statedSystemKind } from '../systemKind';
import { plainToolAnswer } from '../toolResult';
import type { ScriptRunOwnerKey } from './contract';
import { RunHeldLocks, refused, spent } from './dispatcher';
import { type MappedTool, notOfferedWords, scriptedDispatch } from './front';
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
 * The caller and the owner key of a call on an exporter path (spec §6.1),
 * read on `connection` — the starting call's —, or why none can be named,
 * nothing reserved. A failure of the user's read other than SAP naming no
 * user (or not serving `systeminformation`) is thrown as it came.
 */
export async function exporterCaller(
  connection: IAbapConnection,
): Promise<
  | { readonly owner: ScriptRunOwnerKey; readonly caller: ScriptCaller }
  | { readonly refused: ScriptOwnerRefusal }
> {
  let system: string;
  let client: string;
  const record = siblingRecordOf(connection);
  if (record !== undefined) {
    system = adtSystemKey(record.settings);
    client = (record.settings.client ?? '').trim();
  } else {
    let url: string | undefined;
    try {
      url = await connection.getBaseUrl();
    } catch {
      return { refused: 'script_runs_unavailable' };
    }
    const trimmed = url === undefined ? '' : withoutTrailingSlashes(url.trim());
    if (trimmed === '') return { refused: 'script_runs_unavailable' };
    system = JSON.stringify(['http', trimmed, '']);
    client = '';
  }
  const user = await sapUserOf(connection);
  if (user === undefined) return { refused: 'script_owner_unknown' };
  const caller: ScriptCaller = { system, client, user };
  return { owner: { system, client, user }, caller };
}

/**
 * The invocation a run's entries are wrapped with (`wrapEntry(entry,
 * scriptRunInvoke(name, logger))`, spec §4.1 H10/H11): a long read through
 * `runLongCall` on a connection of its own opened from the call's
 * connection — the run's main one —, the request signal checked inside its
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

/** One library tool of a run on an exporter path: its wrapped entry. */
export interface RunEntry extends MappedTool {
  /** Wrapped by the exporter with `scriptRunInvoke`. */
  readonly entry: HandlerEntry;
}

/** What the exporter gives a run's context. */
export interface ExporterRunInput {
  /** The path's map (spec §4.0), each entry as a run calls it. */
  readonly entries: ReadonlyMap<string, RunEntry>;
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
    >;
    readonly systemType: SapEnvironment | undefined;
  };
}

/**
 * The builder of a run's context on an exporter path (see the file header),
 * for the start's context form.
 */
export function exporterRunContext(
  input: ExporterRunInput,
): (run: object) => RunContext {
  const { entries, scripted, exporter } = input;
  return (run) => {
    const source = runConnectionSource(
      run,
      input.runConnections.from,
      input.runConnections.factory,
      exporter.logger,
    );
    const heldLocks = new RunHeldLocks({ routedByStateHandle: false });
    const state = new InstanceState({ idleMinutes: NO_IDLE_BOUND });
    state.attach(heldLocks);
    let main: IAbapConnection | undefined;

    const open = async (): Promise<IAbapConnection> => {
      const opened = await source.open();
      source.attach(opened);
      return opened;
    };
    /**
     * The run's main connection for a call: replaced when SAP ended its
     * session (the locks held in it gone), the exporter's kind checked on
     * every take.
     */
    const take = async (signal: AbortSignal): Promise<IAbapConnection> => {
      throwIfRequestAborted(signal);
      let current = main;
      if (current === undefined || spent(current)) {
        if (current !== undefined) {
          heldLocks.mainSessionEnded();
          void endConnection(current);
        }
        current = await open();
        main = current;
      }
      const conflict = admitOnKind(
        current,
        statedSystemKind(exporter.systemType),
      );
      if (conflict !== undefined) throw conflict;
      return current;
    };
    const contextOn = (
      connection: IAbapConnection,
      signal: AbortSignal,
    ): HandlerContext => ({
      connection,
      logger: exporter.logger,
      state,
      heldLocks,
      onMainConnection: async (send) => send(await take(signal)),
      ...exporter.strategies,
      ...(exporter.systemType !== undefined
        ? { systemType: exporter.systemType }
        : {}),
    });
    const execute = async (
      name: string,
      args: JsonValue,
      signal: AbortSignal,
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
      try {
        const connection = await take(signal);
        throwIfRequestAborted(signal);
        const result = await tool.entry.call(
          contextOn(connection, signal),
          toolArgs,
        );
        return plainToolAnswer({ result });
      } catch (thrown) {
        return plainToolAnswer({ thrown });
      }
    };

    return {
      connect: async () => {
        main = await open();
        return main;
      },
      sameUser: async (connection) =>
        sameSapUser(scripted.caller.user, await sapUserOf(connection)),
      dispatch: (name, args, signal) => {
        // Registered with the run: the run's latch and the process's reach
        // it; the call's signal (a stop) aborts it.
        const controller = new AbortController();
        const unregister = registerActiveTool(controller, {
          instance: run,
          name,
        });
        if (unregister === undefined) {
          return Promise.resolve(shutdownRefusalAnswer());
        }
        const abort = () => controller.abort();
        if (signal.aborted) abort();
        signal.addEventListener('abort', abort, { once: true });
        const own = controller.signal;
        const front = runAsOwner(run, () =>
          runWithRequestSignal(own, () =>
            scriptedDispatch(
              scripted,
              entries,
              name,
              args,
              own,
              (scope) => execute(name, args, scope),
              { notOfferedWords: true },
            ),
          ),
        );
        // The front's own throw (a stop during `admit`, step 5): answered as
        // the plain registration answers a rejection.
        const call = front.catch((thrown: unknown) =>
          plainToolAnswer({ thrown }),
        );
        return call.finally(() => {
          signal.removeEventListener('abort', abort);
          controller.abort();
          unregister();
        });
      },
      dispose: async () => {
        heldLocks.close();
        try {
          await state.dispose();
        } finally {
          state.letGo();
          // The run is latched by now (its stop or its decision): an
          // `open()` still in flight ends its connection on arrival.
          source.drop();
        }
      },
    };
  };
}
