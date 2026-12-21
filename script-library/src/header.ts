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
 *  * @calls <tool> [<value>]          (one per tool it calls, with the one
 *                                       value of a dispatch field it sends
 *                                       where it sends one; `[tool]` marks
 *                                       one it calls only where served)
 *  * @runs <group>/<name>               (one per library script it runs)
 *  * @after <group>/<name>              (one per library script whose result
 *                                       an arg takes: it runs after that one)
 *  * @rfc <MODULE>                     (one per function module it calls with
 *                                       mcp.rfcCall; `[MODULE]` marks one it
 *                                       calls only where allowed, with
 *                                       another path elsewhere)
 *  * @kind onprem|cloud                 (listed on that system kind only)
 *  * @set core|compact
 *  * @group <group>
 *  *\/
 * ```
 */
import {
  type AbapSystemKind,
  declaredRfcModules,
  isRfcModuleName,
  parseScriptHeader,
  type ScriptHeader,
} from '@mcp-abap-adt/lib/embeddable';

/** A tool a script calls and, where it sends one, the one dispatch value it sends. */
export interface LibraryCall {
  readonly tool: string;
  readonly value?: string;
}

/** What a library script's header declares. */
export interface LibraryHeader {
  /** Its interface: name, description, input and output. */
  readonly script: ScriptHeader;
  /**
   * The tools the script calls, each with the dispatch value it sends
   * (`@calls HandlerCreate CLASS`) where it sends one.
   */
  readonly calls: readonly LibraryCall[];
  /**
   * Written `[tool]`: a tool the script calls only where it is served, and
   * does without elsewhere; the catalog does not hide the script for it.
   */
  readonly callsWhenServed: readonly string[];
  /** The library scripts it runs by their URI, each `<group>/<name>`. */
  readonly runs: readonly string[];
  /**
   * The library scripts whose result one of its args takes (`@after
   * <group>/<name>`): it runs after each of them, never beside it. A script
   * with none between it and another may run beside that one.
   */
  readonly after: readonly string[];
  /**
   * The function modules it calls with `mcp.rfcCall` and cannot do without
   * (`@rfc <MODULE>`): it is listed only on an RFC destination whose allow
   * list holds every one.
   */
  readonly rfc: readonly string[];
  /**
   * Written `[MODULE]`: a function module it calls only where allowed, and
   * does without elsewhere; the catalog does not hide the script for it.
   */
  readonly rfcWhenAllowed: readonly string[];
  /** The one system kind the script is listed on; absent, any. */
  readonly kind?: AbapSystemKind;
  readonly set: 'core' | 'compact';
  readonly group: string;
}

/** `@calls`' text: a tool and, after one space, at most one value. */
function callOf(text: string): LibraryCall | undefined {
  const space = text.indexOf(' ');
  if (space === -1) return { tool: text };
  const tool = text.slice(0, space);
  const value = text.slice(space + 1);
  if (tool === '' || value === '' || value.includes(' ')) return undefined;
  return { tool, value };
}

/** `@runs`' text: `<group>/<name>`, both non-empty, one slash. */
function isScriptPath(text: string): boolean {
  const slash = text.indexOf('/');
  return (
    slash > 0 &&
    slash < text.length - 1 &&
    text.indexOf('/', slash + 1) === -1 &&
    !text.includes(' ')
  );
}

/**
 * The header of `code`, or what is wrong with it: the typed header's
 * problems (none at all is `no typed header (@script)`), no `@calls` but
 * `[tool]` ones or a `[]`, a `@calls` with more than a tool and one value,
 * a `@runs` or `@after` that is not `<group>/<name>`, a `@kind` other than `onprem` or
 * `cloud`, a `@set` other than `core` or `compact`, no `@group`. A single
 * tag given twice keeps its first.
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
  const calls: LibraryCall[] = [];
  const callsWhenServed: string[] = [];
  const runs: string[] = [];
  const after: string[] = [];
  let badAfter = false;
  let badCall = false;
  let callTooLong = false;
  let badRun = false;
  for (const tag of script.tags) {
    if (tag.name === 'runs' && tag.text !== '') {
      if (isScriptPath(tag.text)) runs.push(tag.text);
      else badRun = true;
    }
    if (tag.name === 'after') {
      if (isScriptPath(tag.text)) after.push(tag.text);
      else badAfter = true;
    }
    if (tag.name !== 'calls' || tag.text === '') continue;
    if (tag.text.startsWith('[') && tag.text.endsWith(']')) {
      const tool = tag.text.slice(1, -1);
      if (tool === '') badCall = true;
      // A tool called only where served takes no value.
      else if (tool.includes(' ')) callTooLong = true;
      else callsWhenServed.push(tool);
    } else {
      const call = callOf(tag.text);
      if (call === undefined) callTooLong = true;
      else calls.push(call);
    }
  }
  if (calls.length === 0 || badCall) problems.push('@calls is missing');
  if (callTooLong) problems.push('@calls takes a tool and at most one value');
  if (badRun) problems.push('@runs names <group>/<name>');
  if (badAfter) problems.push('@after names <group>/<name>');
  const rfc = declaredRfcModules(script);
  const emptyRfc = script.tags.some(
    (tag) => tag.name === 'rfc' && tag.text === '',
  );
  if (emptyRfc || ![...rfc.required, ...rfc.optional].every(isRfcModuleName)) {
    problems.push('@rfc names one function module, or [one] where optional');
  }
  const kindText = first('kind');
  const kind =
    kindText === 'onprem' || kindText === 'cloud' ? kindText : undefined;
  if (kindText !== '' && kind === undefined) {
    problems.push('@kind must be onprem or cloud');
  }
  const setText = first('set');
  const set = setText === 'core' || setText === 'compact' ? setText : undefined;
  if (set === undefined) problems.push('@set must be core or compact');
  const group = first('group');
  if (group === '') problems.push('@group is missing');
  if (problems.length > 0 || set === undefined) return { problems };
  return {
    script,
    calls,
    callsWhenServed,
    runs,
    after,
    rfc: rfc.required,
    rfcWhenAllowed: rfc.optional,
    ...(kind === undefined ? {} : { kind }),
    set,
    group,
  };
}
