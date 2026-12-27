/**
 * The prompt kit a server hands its providers' prompts
 * (`ResourceProvider.prompts`): the view, and lib's launch words and
 * argument helpers, so a provider renders a prompt that runs a library
 * script without a copy of them.
 */
import * as z from 'zod';
import { parseJson } from '../json.js';
import {
  NO_PROFILES,
  type PromptKit,
  type ServedProfiles,
} from '../resources/providers.js';
import type { ProviderView } from '../resources/providerView.js';
import { jsonLiteral } from './instruction.js';
import {
  COMPACT_READ_PARAGRAPH,
  clientArgument,
  clientOf,
  EXPLAIN_PARAGRAPH,
  launchParagraph,
  PROMPT_CLIENTS,
  READ_PARAGRAPH,
  scriptRunParagraph,
} from './launch.js';
import { promptRefusal } from './refusals.js';

/**
 * The kit of `view`, its launch words for a server whose tools declare
 * `state_handle` where `stateHandle`; `profiles`: the profile in use and
 * those `UseProfile` takes (absent: neither).
 */
export function promptKitOf(
  view: ProviderView,
  stateHandle: boolean,
  profiles: ServedProfiles = NO_PROFILES,
): PromptKit {
  return {
    view,
    profiles,
    stateHandle,
    clients: PROMPT_CLIENTS,
    clientArgument,
    launchParagraph: (client) => launchParagraph(client, stateHandle),
    scriptRun: scriptRunParagraph,
    readParagraph:
      view.setKind === 'compact' ? COMPACT_READ_PARAGRAPH : READ_PARAGRAPH,
    explainParagraph: EXPLAIN_PARAGRAPH,
    refuse: (words) => {
      throw promptRefusal(words);
    },
    client: clientOf,
    argument: (description, required) =>
      required
        ? z.string().describe(description)
        : z.string().optional().describe(description),
    parseJson,
    literal: jsonLiteral,
  };
}
