/**
 * `EmbeddableMcpServer`'s constructor takes `stateIdleMinutes` as the base
 * does (#453): minutes or `NO_IDLE_BOUND`, reached from the embeddable entry;
 * any other string is refused. Checked by `test:check`; never emitted.
 * With the option typed `number`, the `NO_IDLE_BOUND` call is TS2322 and
 * `test:check` fails.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  EmbeddableMcpServer,
  type EmbeddableMcpServerBaseOptions,
  NO_IDLE_BOUND,
} from '../embeddable/index';

declare const connection: IAbapConnection;

export const noBound = new EmbeddableMcpServer({
  connection,
  stateIdleMinutes: NO_IDLE_BOUND,
});

export const minutes = new EmbeddableMcpServer({
  connection,
  stateIdleMinutes: 45,
});

export const notGiven: EmbeddableMcpServerBaseOptions = {
  connection,
  stateIdleMinutes: undefined,
};

export const wrongBound = new EmbeddableMcpServer({
  connection,
  // @ts-expect-error the bound is minutes or NO_IDLE_BOUND
  stateIdleMinutes: 'never',
});
