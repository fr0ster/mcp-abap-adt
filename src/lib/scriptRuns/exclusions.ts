/**
 * The exclusions every path applies to a script's call (spec §6.2), before
 * the strategy is consulted: a tool whose entry is not script-eligible, and
 * an argument routed or deferred by the session (`state_handle`,
 * `background`). A leaf module: the server path's dispatcher and the shared
 * front both read it.
 */
import type { FailureAnswer } from '../auth/answerFailure';
import type { HandlerEntry } from '../handlers/interfaces';
import type { JsonValue } from '../json';
import { return_error } from '../utils';
import { scriptEligible } from './eligibility';

/** The words of a tool a script may not call (spec §6.2). */
export function scriptExcludedWords(tool: string): string {
  return `${tool} cannot be called from a script: it is bound to a session, a batch, an envelope, the debugger, the background runs or the script runs, which a script does not reach; nothing was sent`;
}

/** The words of an argument a script's call may not give (spec §6.2). */
export function scriptArgumentWords(argument: string): string {
  return `${argument} cannot be given in a script's call: the call runs in the script's own run, in the call; nothing was sent`;
}

/** The arguments a script's call may not give: routed or deferred by the session. */
export const REFUSED_ARGUMENTS = ['state_handle', 'background'] as const;

/** A script's call refused by the dispatcher, answered as a tool's failure. */
export function refused(words: string): FailureAnswer {
  return return_error(new Error(words));
}

/**
 * The run's exclusions for one call (spec §6.2): the refusal of a tool whose
 * entry is not script-eligible (an `entry` absent is not judged here), else
 * of the first refused argument; `undefined` when the call passes.
 */
export function scriptExclusion(
  entry:
    | Pick<
        HandlerEntry,
        | 'connectionless'
        | 'scriptExcluded'
        | 'scriptResource'
        | 'scriptRunStart'
      >
    | undefined,
  name: string,
  args: JsonValue,
): FailureAnswer | undefined {
  if (entry !== undefined && !scriptEligible(entry)) {
    return refused(scriptExcludedWords(name));
  }
  // The arguments came from the child: read as data.
  if (typeof args === 'object' && args !== null && !Array.isArray(args)) {
    for (const argument of REFUSED_ARGUMENTS) {
      if (Object.hasOwn(args, argument)) {
        return refused(scriptArgumentWords(argument));
      }
    }
  }
  return undefined;
}
