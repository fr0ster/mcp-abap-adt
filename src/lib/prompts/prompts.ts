/**
 * The operation prompts a server lists: each prompt built from the source,
 * in the order of the operations (spec §2.1), those serving nothing left
 * out. A provider's prompts (the guides' catalog) are registered after
 * them (`registerProvidedPrompts`).
 */
import {
  activatePrompt,
  checkPrompt,
  createPrompt,
  deletePrompt,
  getPrompt,
} from './objectPrompts.js';
import { transportPrompt } from './transportPrompt.js';
import type { AbapPrompt, PromptName, PromptSource } from './types.js';
import { unitTestPrompt } from './unitTestPrompt.js';
import { updatePrompt } from './updatePrompt.js';
import { whereUsedPrompt } from './whereUsedPrompt.js';

/** Every operation prompt's name, whatever a server lists. */
export const OPERATION_PROMPT_NAMES: readonly string[] = Object.keys({
  create: true,
  get: true,
  update: true,
  delete: true,
  activate: true,
  check: true,
  unit_test: true,
  where_used: true,
  transport: true,
} satisfies Readonly<Record<PromptName, true>>);

/** The operation prompts `source` serves, in the order of the operations. */
export function abapPrompts(source: PromptSource): readonly AbapPrompt[] {
  return [
    createPrompt,
    getPrompt,
    updatePrompt,
    deletePrompt,
    activatePrompt,
    checkPrompt,
    unitTestPrompt,
    whereUsedPrompt,
    transportPrompt,
  ]
    .map((prompt) => prompt(source))
    .filter((prompt) => prompt !== undefined);
}
