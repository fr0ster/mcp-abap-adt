/**
 * The header of a library script (spec §4): the script's typed header —
 * `@script`, `@description`, `@input`, `@output`, read by lib's
 * `parseScriptHeader`, the one source of its interface — and the library's
 * own tags. Plain code, no pattern.
 *
 * ```js
 * /**
 *  * @script corpus
 *  * @description What the script does and returns, and whether it stores
 *  * resources — or that it returns nothing.
 *  * @input {"type": "object", "properties": {…}, "required": […]}
 *  * @output {"type": "object", "description": "…", "properties": {…}}
 *  * @calls <tool>                      (one per tool it calls; `[tool]`
 *                                       marks one it calls only where served)
 *  * @set core|compact
 *  * @group <group>
 *  *\/
 * ```
 */
import {
  parseScriptHeader,
  type ScriptHeader,
} from '@mcp-abap-adt/lib/embeddable';

/** What a library script's header declares. */
export interface LibraryHeader {
  /** Its interface: name, description, input and output. */
  readonly script: ScriptHeader;
  /** The tools the script calls: tool names only, never a value. */
  readonly calls: readonly string[];
  /**
   * Written `[tool]`: a tool the script calls only where it is served, and
   * does without elsewhere; the catalog does not hide the script for it.
   */
  readonly callsWhenServed: readonly string[];
  readonly set: 'core' | 'compact';
  readonly group: string;
}

/**
 * The header of `code`, or what is wrong with it: the typed header's
 * problems (none at all is `no typed header (@script)`), no `@calls` but
 * `[tool]` ones or a `[]`, a `@set` other than `core` or `compact`, no
 * `@group`. A single tag given twice keeps its first.
 */
export function parseHeader(
  code: string,
): LibraryHeader | { readonly problems: readonly string[] } {
  const script = parseScriptHeader(code);
  if (script === undefined) {
    return { problems: ['no typed header (@script)'] };
  }
  if ('problems' in script) return { problems: script.problems };
  const first = (name: string): string =>
    script.tags.find((tag) => tag.name === name && tag.text !== '')?.text ?? '';
  const problems: string[] = [];
  const calls: string[] = [];
  const callsWhenServed: string[] = [];
  let badCall = false;
  for (const tag of script.tags) {
    if (tag.name !== 'calls' || tag.text === '') continue;
    if (tag.text.startsWith('[') && tag.text.endsWith(']')) {
      const tool = tag.text.slice(1, -1);
      if (tool === '') badCall = true;
      else callsWhenServed.push(tool);
    } else {
      calls.push(tag.text);
    }
  }
  if (calls.length === 0 || badCall) problems.push('@calls is missing');
  const setText = first('set');
  const set = setText === 'core' || setText === 'compact' ? setText : undefined;
  if (set === undefined) problems.push('@set must be core or compact');
  const group = first('group');
  if (group === '') problems.push('@group is missing');
  if (problems.length > 0 || set === undefined) return { problems };
  return { script, calls, callsWhenServed, set, group };
}
