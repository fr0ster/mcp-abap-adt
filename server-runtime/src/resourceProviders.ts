/**
 * The launchers' resource providers (spec §3, §4): the guides unless
 * `--guides` / `MCP_GUIDES` / YAML `guides.enabled` switched them off, and
 * the script library unless `--script-library` / `MCP_SCRIPT_LIBRARY` /
 * YAML `script-library.enabled` switched it off. Each launcher hands them
 * to every instance it makes; what an instance shows of them is decided
 * from its own view when it is asked. A server given no guides provider
 * has no guide tool, no guide resource and no guide line in its
 * instructions: every one of them comes from the provider.
 */

import { guidesProvider } from '@mcp-abap-adt/guides';
import type { ResourceProvider } from '@mcp-abap-adt/lib/embeddable';
import { scriptLibraryProvider } from '@mcp-abap-adt/script-library';

/** What a launcher reads for its providers: the two switches, each absent meaning on. */
export interface LauncherProviderSettings {
  readonly scriptLibrary?: boolean | undefined;
  readonly guides?: boolean | undefined;
}

/**
 * The providers a launcher registers: the guides unless switched off, then
 * the library unless switched off. The guides are given the same library,
 * so a use case names a library script only where it is served.
 */
export function launcherResourceProviders(
  settings: LauncherProviderSettings,
): readonly ResourceProvider[] {
  const withGuides = settings.guides !== false;
  if (settings.scriptLibrary === false) {
    return withGuides ? [guidesProvider()] : [];
  }
  const library = scriptLibraryProvider();
  return withGuides ? [guidesProvider({ library }), library] : [library];
}
