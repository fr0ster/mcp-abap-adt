import type * as z from 'zod';
import { notArgumentsOf } from '../handlers/createArguments';

/**
 * A compact refusal as it is raised (§12): its words, and the path it is
 * raised at. Which path is declared where the words are built, never read
 * off them: words that begin with the field they refuse are raised with no
 * path (`fieldLed`), any other words at their field (`placedAt`).
 */
export interface Refusal {
  readonly message: string;
  readonly path: PropertyKey[];
}

/**
 * A refusal whose words begin with the field they refuse — `<field> is
 * required for <action>`, `<field> is not an argument of …` — the field
 * written dotted (`lock_handle`) or by an item's place
 * (`objects[1].object_name`): raised with no path, so no renderer of the
 * issue (ours, the MCP SDK's, the script admission's) adds ` at <path>` to
 * words that already name it.
 */
export function fieldLed(message: string): Refusal {
  return { message, path: [] };
}

/** A refusal whose words do not begin with the field it is raised at: raised at `path`. */
export function placedAt(
  path: readonly PropertyKey[],
  message: string,
): Refusal {
  return { message, path: [...path] };
}

/** `field` not taken by `subject` (§12): `<field> is not an argument of <subject>`. */
export function notArgumentOf(field: string, subject: string): Refusal {
  return fieldLed(`${field} is not an argument of ${subject}`);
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
