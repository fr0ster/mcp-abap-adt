/**
 * The prompt kit a server hands its providers' prompts
 * (`ResourceProvider.prompts`): the view, and lib's launch words and
 * argument helpers, so a provider renders a prompt that runs a library
 * script without a copy of them.
 */
import * as z from 'zod';
import { parseJson } from '../json.js';
import type { PromptKit } from '../resources/providers.js';
import type { ProviderView } from '../resources/providerView.js';
import {
  ANALYTICS_CLIENTS,
  clientArgument,
  clientOf,
  EXPLAIN_PARAGRAPH,
  launchParagraph,
  READ_PARAGRAPH,
  readingClientArgument,
  scriptRunParagraph,
  subagentRouteParagraph,
} from './analytics.js';
import { jsonLiteral } from './instruction.js';
import { promptRefusal } from './refusals.js';

/** The kit of `view`, its launch words for a server whose tools declare `state_handle` where `stateHandle`. */
export function promptKitOf(
  view: ProviderView,
  stateHandle: boolean,
): PromptKit {
  return {
    view,
    stateHandle,
    clients: ANALYTICS_CLIENTS,
    clientArgument,
    launchParagraph: (client) => launchParagraph(client, stateHandle),
    readingClientArgument,
    scriptRun: scriptRunParagraph,
    subagentRoute: (client) => subagentRouteParagraph(client, stateHandle),
    readParagraph: READ_PARAGRAPH,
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
