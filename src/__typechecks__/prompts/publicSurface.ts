/**
 * The public surface of `@mcp-abap-adt/lib/prompts` (M6), checked by
 * `test:check`; never emitted: what an embedder needs and HANDLER_EXPORTER.md
 * documents — the value `registerAbapPrompts` alone. Everything else under
 * `src/lib/prompts/` is internal, imported by its own module.
 */

import type * as prompts from '../../lib/prompts';

/** `true` only when `A` and `B` are the same type. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export const registerAbapPromptsAlone: Same<
  keyof typeof prompts,
  'registerAbapPrompts'
> = true;
