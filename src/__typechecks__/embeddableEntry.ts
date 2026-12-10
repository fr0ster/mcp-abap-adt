/**
 * The embeddable entry's surface (the owner's decision), checked by
 * `test:check`; never emitted: of the shutdown machinery it exports only
 * what an embedder needs to close its own instance — `closeInstance` and the
 * `ClosableInstance` it takes — beside `activeTools()`. The process's latch,
 * settlement, the connection-ends registry and the shutdown sequence are the
 * launchers', reached through `@mcp-abap-adt/lib/state` (latch, settlement,
 * sentence, sequence) or not exported at all: each removed name below is
 * refused (`@ts-expect-error`), so the check stops the moment it is exported
 * again.
 */

import type * as embeddable from '../embeddable';
import type * as state from '../lib/state';

/** What an embedder closes its instance with, and the tools it watches. */
export type Kept = [
  typeof embeddable.closeInstance,
  typeof embeddable.activeTools,
  embeddable.ClosableInstance,
];

/** `true` only when `T` is a function. */
type IsFunction<T> = T extends (...args: never[]) => unknown ? true : false;

/** `closeInstance` and `activeTools` are functions, not merely names. */
export const keptAreFunctions: [
  IsFunction<typeof embeddable.closeInstance>,
  IsFunction<typeof embeddable.activeTools>,
] = [true, true];

/** The launchers reach what they need through `lib/state`. */
export type ThroughState = [
  typeof state.isLatched,
  typeof state.settled,
  typeof state.SHUTDOWN_SENTENCE,
  typeof state.installShutdownSequence,
];

// The launcher machinery the entry no longer exports: values.
// @ts-expect-error
export type Latch = typeof embeddable.latch;
// @ts-expect-error
export type IsLatched = typeof embeddable.isLatched;
// @ts-expect-error
export type Pending = typeof embeddable.pending;
// @ts-expect-error
export type Settled = typeof embeddable.settled;
// @ts-expect-error
export type ShutdownRefusal = typeof embeddable.shutdownRefusal;
// @ts-expect-error
export type ShutdownSentence = typeof embeddable.SHUTDOWN_SENTENCE;
// @ts-expect-error
export type IsClosing = typeof embeddable.isClosing;
// @ts-expect-error
export type CloseFailedWords = typeof embeddable.CLOSE_FAILED_WORDS;
// @ts-expect-error
export type CloseOwnedConnections = typeof embeddable.closeOwnedConnections;
// @ts-expect-error
export type EndConnection = typeof embeddable.endConnection;
// @ts-expect-error
export type ForceClose = typeof embeddable.forceClose;
// @ts-expect-error
export type IsEnded = typeof embeddable.isEnded;
// @ts-expect-error
export type Own = typeof embeddable.own;
// @ts-expect-error
export type OwnedConnections = typeof embeddable.ownedConnections;
// @ts-expect-error
export type CutShortLine = typeof embeddable.cutShortLine;
// @ts-expect-error
export type InstallShutdownSequence = typeof embeddable.installShutdownSequence;
// @ts-expect-error
export type ProcessFailedLine = typeof embeddable.processFailedLine;
// @ts-expect-error
export type StillRunningLine = typeof embeddable.stillRunningLine;
// @ts-expect-error
export type AbortActiveTools = typeof embeddable.abortActiveTools;

// ... and types.
// @ts-expect-error
export type ActiveToolEntry = embeddable.ActiveToolEntry;
// @ts-expect-error
export type ConnectionRole = embeddable.ConnectionRole;
// @ts-expect-error
export type ShutdownProcess = embeddable.ShutdownProcess;
// @ts-expect-error
export type ShutdownRun = embeddable.ShutdownRun;
// @ts-expect-error
export type ShutdownSequenceOptions = embeddable.ShutdownSequenceOptions;
