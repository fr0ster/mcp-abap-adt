import * as z from 'zod';
import {
  EXACTLY_ONE_SOURCE,
  exactlyOneSource,
  RUN_SCRIPT_SOURCE_FIELDS,
} from './handleRunScript';

/**
 * One item of `RunScripts`' `runs`: `RunScript`'s `script`, `script_uri`
 * and `args`, the same words, exactly one source — no `wait` (the call
 * answers once every script ended).
 */
export const RUN_SCRIPTS_ITEM_SCHEMA = z
  .object(RUN_SCRIPT_SOURCE_FIELDS)
  .refine(exactlyOneSource, EXACTLY_ONE_SOURCE);

/** An item as the handler receives it. */
export type RunScriptsItem = z.output<typeof RUN_SCRIPTS_ITEM_SCHEMA>;
