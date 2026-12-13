/**
 * The launchers' resource providers (spec §3, §4): the guides always, and
 * the script library unless `--script-library` / `MCP_SCRIPT_LIBRARY` /
 * YAML `script-library.enabled` switched it off. Each launcher hands them
 * to every instance it makes; what an instance shows of them is decided
 * from its own view when it is asked.
 */

import { guidesProvider } from '@mcp-abap-adt/guides';
import type { ResourceProvider } from '@mcp-abap-adt/lib/embeddable';
import { scriptLibraryProvider } from '@mcp-abap-adt/script-library';

/** What a launcher reads for its providers: the switch, absent meaning on. */
export interface LauncherProviderSettings {
  readonly scriptLibrary?: boolean | undefined;
}

/**
 * The providers a launcher registers: the guides, then the library unless
 * switched off. The guides are given the same library, so a use case names
 * a library script only where it is served.
 */
export function launcherResourceProviders(
  settings: LauncherProviderSettings,
): readonly ResourceProvider[] {
  if (settings.scriptLibrary === false) return [guidesProvider()];
  const library = scriptLibraryProvider();
  return [guidesProvider({ library }), library];
}
