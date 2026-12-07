/**
 * `EmbeddableMcpServer`'s constructor takes `stateHandleArgument` and
 * `longSession` (#451), each reachable from the embeddable entry, and
 * refuses a value of another type; `useRequestHandle` is callable on the
 * public type, no subclass. Checked by `test:check`; never emitted.
 * Without the options the accepted call is TS2353 and the directives are
 * unused, so `test:check` fails.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  EmbeddableMcpServer,
  type EmbeddableMcpServerBaseOptions,
  HeldLocks,
  LongSession,
} from '../embeddable/index';

declare const connection: IAbapConnection;

export const accepted = new EmbeddableMcpServer({
  connection,
  stateHandleArgument: true,
  longSession: new LongSession(),
  heldLocks: new HeldLocks({ routedByStateHandle: true }),
});

// The host states, before each request, whether it carried a handle: public.
accepted.useRequestHandle(true);
accepted.useRequestHandle(false);

// @ts-expect-error the flag is a boolean
accepted.useRequestHandle('yes');

export const notGiven: EmbeddableMcpServerBaseOptions = {
  connection,
  stateHandleArgument: undefined,
  longSession: undefined,
};

export const wrongArgument = new EmbeddableMcpServer({
  connection,
  // @ts-expect-error a declaration is a boolean
  stateHandleArgument: 'yes',
});

export const wrongSession = new EmbeddableMcpServer({
  connection,
  // @ts-expect-error a long session is a LongSession
  longSession: { open() {} },
});
