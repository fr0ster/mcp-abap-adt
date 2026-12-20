/**
 * FindScript (owner, 2026-12-20): every script the server's providers serve
 * in its view, whole — its URI, what it does, its args and what it returns —
 * and the user's own scripts kept as resources. An answer, not a tool's
 * description: a client cuts a long description, and the model then writes
 * a script it already has. The model chooses; `query` only narrows, and
 * words no script has narrow nothing.
 *
 * The own scripts are asked of the store at each call, under the call's
 * session key; nothing of them is kept.
 */
import * as z from 'zod';
import { ServerRefusal, serverRefusalOf } from '../auth/serverRefusal.js';
import { purpose, scriptWords, toolDescription } from '../description/index.js';
import type { LibraryScriptInterface } from '../description/librarySection.js';
import { defineTool, type HandlerEntry } from '../handlers/interfaces.js';
import type { JsonObject } from '../json.js';
import { type ListedResource, PROVIDER_SCOPE } from './port.js';
import { matchesQuery } from './providers.js';
import type { ProviderSetKind, ProviderView } from './providerView.js';

export const FIND_SCRIPT = 'FindScript';

/** What `FindScript` says where the store could not be read. */
export const OWN_SCRIPTS_UNREAD_WORDS =
  "The user's own scripts could not be read: resource storage is unavailable. The scripts are the shipped ones alone.";

/** What `FindScript` says where no script has every word asked. */
export const NO_SCRIPT_MATCHED_WORDS =
  'No script has all these words: every script is listed.';

/** What `FindScript` says where there is no script at all. */
export const NO_SCRIPT_WORDS = 'There is no ready script here.';

/** The group the user's own scripts are answered in. */
const OWN_GROUP = 'own';

/** The tool that runs a script found, in the set's own name. */
function runToolOf(setKind: ProviderSetKind): string {
  return setKind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
}

/** The scripts of `scripts` whose URI or words hold every word of `query`. */
export function scriptsMatching(
  scripts: readonly LibraryScriptInterface[],
  query: string | undefined,
): readonly LibraryScriptInterface[] {
  return scripts.filter(({ uri, header }) =>
    matchesQuery({ uri, description: header.description }, query),
  );
}

/**
 * FindScript over `scripts`, and over the own scripts where `own`; none
 * where the model is served no run by URI, or there can be no script.
 */
export function findScript(
  scripts: readonly LibraryScriptInterface[],
  view: ProviderView,
  own: boolean,
): HandlerEntry | undefined {
  const runTool = runToolOf(view.setKind);
  if (!view.modelTools.has(runTool) || (scripts.length === 0 && !own)) {
    return undefined;
  }
  return defineTool(
    {
      name: FIND_SCRIPT,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose(
          'Finds the ready scripts this server offers and the user’s own, each with the work it does, its args and its result.',
        ),
      }),
      inputSchema: z.object({
        query: z
          .string()
          .optional()
          .describe(
            'Words of the task, each matched in a script’s URI or in what it does; where no script has them all, every script is listed. Leave it out to see every script.',
          ),
      }),
      outputSchema: z.object({
        run: z.string().describe('The call that runs a script found.'),
        scripts: z
          .array(
            z.object({
              uri: z.string().describe('The script: give it as script_uri.'),
              group: z
                .string()
                .describe(
                  "The kind of work it belongs to; own: the user's own script.",
                ),
              does: z.string().describe('What it does.'),
              args: z
                .string()
                .optional()
                .describe(
                  'Its args with their types; ? marks an optional one, (with …) the mode it belongs to.',
                ),
              returns: z
                .string()
                .optional()
                .describe('The fields its answer holds.'),
            }),
          )
          .describe('The scripts, by group, own scripts last.'),
        note: z
          .string()
          .optional()
          .describe(
            "Only where there is no script, none has the words asked, or the user's own could not be read.",
          ),
      }),
    },
    async (context, { query }) => {
      const shipped = scripts.map(({ uri, group, header }): FoundScript => {
        const { does, args, returns } = scriptWords(header);
        return {
          uri,
          group,
          does,
          args,
          ...(returns === undefined ? {} : { returns }),
        };
      });
      const kept = own ? await ownScripts(context.resources) : [];
      const all = [...shipped, ...(kept ?? [])];
      const found = all.filter(({ uri, does }) =>
        matchesQuery({ uri, description: does }, query),
      );
      const notes = [
        ...(all.length === 0
          ? [NO_SCRIPT_WORDS]
          : found.length === 0
            ? [NO_SCRIPT_MATCHED_WORDS]
            : []),
        ...(kept === undefined ? [OWN_SCRIPTS_UNREAD_WORDS] : []),
      ];
      const json: JsonObject = {
        run: `${runTool}({ script_uri: <uri>, args: { … } })`,
        scripts: [...(found.length === 0 ? all : found)],
        ...(notes.length === 0 ? {} : { note: notes.join(' ') }),
      };
      return {
        content: [{ type: 'json' as const, json }],
        structuredContent: json,
      };
    },
  );
}

/** A script as it is answered. */
type FoundScript = {
  readonly uri: string;
  readonly group: string;
  readonly does: string;
  readonly args?: string;
  readonly returns?: string;
};

/** The user's own scripts the caller reaches; `undefined` where the store could not be read. */
async function ownScripts(
  resources: { list(): Promise<readonly ListedResource[]> } | undefined,
): Promise<readonly FoundScript[] | undefined> {
  if (resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  try {
    const listed = await resources.list();
    return listed
      .filter(
        ({ kind, scope }) => kind === 'script' && scope !== PROVIDER_SCOPE,
      )
      .map(({ uri, description }) => ({
        uri,
        group: OWN_GROUP,
        does: description ?? '',
      }));
  } catch (error) {
    if (serverRefusalOf(error)?.code === 'resource_store_unavailable') {
      return undefined;
    }
    throw error;
  }
}
