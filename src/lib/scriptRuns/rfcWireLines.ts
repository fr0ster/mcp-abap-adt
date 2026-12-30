/**
 * A script run's RFC call (`mcp.rfcCall`) on the wire log: the run's
 * conversation is called directly, not through a connection's request, so
 * neither the HTTP wire log nor the RFC transport sees it. Each call is an
 * exchange of its own (`wireTrace.ts`): one `x`, and its two lines carry one
 * prefix — the conversation as `conn` (`w<k>`), the call or run that made
 * it; `try=1`, the call is sent once.
 *
 * - `DEBUG_RFC_WIRE`: `[WIRE <prefix>] RFC CALL <module> (<n> chars)
 *   <parameters>` before the call, `[WIRE <prefix>] RFC ANSWER <module> ok
 *   (<n> chars) <outputs>` or `… failed <reason>` after it; the JSON of the
 *   parameters and the outputs clipped at `DEBUG_RFC_BODY_CHARS` (default
 *   2000, `0` for the size alone, `Infinity` for all of it). A failure is
 *   named by its reason only, never by its text.
 * - `DEBUG_CONNECTORS`: the same two lines without the JSON, as `[CONN …]`.
 *
 * Off, nothing is computed. Nothing here reaches SAP.
 */

import {
  connectorsAsked,
  rfcBodyChars,
  rfcWireOptions,
} from '../connectionFactory';
import type { JsonObject } from '../json';
import {
  nextExchange,
  type WireExchangeFields,
  wireOwnerName,
  wirePrefix,
  writeWireLine,
} from '../wireTrace';
import type { RfcAnswer } from './rfc';

/** The two lines of one RFC call. */
export interface RfcCallLines {
  sent(parameters: JsonObject): void;
  answered(answer: RfcAnswer): void;
}

const QUIET: RfcCallLines = { sent: () => {}, answered: () => {} };

/** The lines of one call of `module` on `owner`'s conversation: a new exchange. */
export function rfcCallLines(owner: object, module: string): RfcCallLines {
  const wire = rfcWireOptions().logWire;
  const connectors = connectorsAsked();
  if (!wire && !connectors) return QUIET;
  const chars = rfcBodyChars();
  // One request, sent once: both lines are its first attempt's (`try=1`).
  const exchange: WireExchangeFields = {
    x: nextExchange(),
    rid: undefined,
    tries: 1,
  };
  const conn = wireOwnerName(owner);
  const write = (head: string, body: string | undefined) => {
    const prefix = wirePrefix(conn, exchange);
    if (wire) {
      const shown =
        body === undefined || chars <= 0
          ? ''
          : ` ${body.length > chars ? `${body.slice(0, chars)}…` : body}`;
      writeWireLine(`[WIRE ${prefix}] ${head}${shown}`);
    }
    if (connectors) writeWireLine(`[CONN ${prefix}] ${head}`);
  };
  return {
    sent(parameters) {
      const text = JSON.stringify(parameters);
      write(`RFC CALL ${module} (${text.length} chars)`, text);
    },
    answered(answer) {
      if ('error' in answer) {
        write(`RFC ANSWER ${module} failed ${answer.error.reason}`, undefined);
        return;
      }
      const text = JSON.stringify(answer.outputs);
      write(`RFC ANSWER ${module} ok (${text.length} chars)`, text);
    },
  };
}
