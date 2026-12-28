import type * as z from 'zod';
import { notArgumentsOf } from '../handlers/createArguments';

/**
 * The path a compact refusal is raised at (§12): none where its words begin
 * with the field they refuse — `<field> is required for <action>`, `<field>
 * is not an argument of …` — written dotted (`lock_handle`) or by an item's
 * place (`objects[1].object_name`), so no renderer of the issue (ours, the
 * MCP SDK's, the script admission's) adds ` at <path>` to words that already
 * name it; else `path`. An issue whose words do not name its field keeps it.
 */
export function refusalPath(
  path: readonly PropertyKey[],
  message: string,
): PropertyKey[] {
  if (path.length === 0) return [];
  const dotted = path.map(String).join('.');
  const placed = path
    .map((key, place) =>
      typeof key === 'number'
        ? `[${key}]`
        : place === 0
          ? String(key)
          : `.${String(key)}`,
    )
    .join('');
  return message.startsWith(`${dotted} `) || message.startsWith(`${placed} `)
    ? []
    : [...path];
}

/**
 * Raises again, with no path, the refusal a catchall `never` raised at each
 * name `tool` does not declare (`<name> is not an argument of <tool>`): the
 * catchall's issue is raised at the name, and its words name it already.
 * A refinement of the tool's object, run on every parse (`when`).
 */
export function undeclaredWithoutPath(
  ctx: z.RefinementCtx,
  declared: (name: string) => boolean,
  tool: string,
): void {
  ctx.issues.forEach((issue, at) => {
    if (issue.code !== 'invalid_type' || issue.expected !== 'never') return;
    const [name, ...rest] = issue.path ?? [];
    if (typeof name !== 'string' || rest.length > 0 || declared(name)) return;
    // In its place: a refusal of several names keeps the call's order.
    ctx.issues[at] = {
      code: 'custom',
      path: [],
      message: notArgumentsOf([name], tool),
      input: issue.input,
    };
  });
}
