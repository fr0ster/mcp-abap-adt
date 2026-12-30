/**
 * Whether an answer may name a library script to the caller: only where
 * this server lists it to them and they can run a script.
 */
import type { HandlerContext } from '../handlers/interfaces';
import { canRunScripts } from './scriptStart';

/** Whether the caller of `context` finds the library script `uri` and can run it. */
export function libraryScriptServed(
  context: HandlerContext,
  uri: string,
): boolean {
  const listed =
    context.resources?.listProvided().some((entry) => entry.uri === uri) ??
    false;
  if (!listed) return false;
  const tools = context.servedTools?.();
  return tools === undefined || canRunScripts(tools);
}
