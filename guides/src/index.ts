/**
 * `@mcp-abap-adt/guides` — the guides of the MCP ABAP ADT server (spec §7):
 * read-only resources under `mcp-abap://guide/`, served by
 * `guidesProvider()`, a `ResourceProvider` of `@mcp-abap-adt/lib`. A host
 * registers it with its server (`resourceProviders`), and passes it the
 * script library it registers beside it. The words are generated at build
 * (`guidePieces.ts`); which of them a guide shows is decided from the
 * server's `ProviderView`. The layers: tool hints by object class, and
 * workaround guides. Beside them it offers the prompt catalog
 * (`ResourceProvider.prompts`): a prompt per use case of the shipped
 * profiles, per workaround and per library script.
 */
export {
  COMPACT_EXAMPLES,
  COMPACT_UNIT_EXAMPLES,
  type Example,
  type ExampleValue,
} from './compactExamples.js';
export { COMPACT_GROUP_TOOLS, type GroupTool } from './compactGroups.js';
export { CORE_GROUP_TOOLS } from './coreGroups.js';
export {
  type HintText,
  TOOL_GROUPS,
  TOOL_HINTS,
  type ToolGroup,
} from './groups.js';
export { scriptsGuide } from './hint.js';
export { GUIDE_PREFIX } from './needs.js';
export type { Link, Page, SetText, Step, ToolNames } from './pages.js';
export {
  type ProfileGrants,
  profilePromptNames,
  profilePurpose,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
} from './profiles.js';
export {
  PROMPT_ROWS,
  type PromptArgument,
  type PromptGroup,
  type PromptRow,
  type PromptSet,
  type PromptSubgroup,
  promptName,
  SCRIPT_PROMPTS,
} from './promptRows.js';
export { providedPrompts, SHIPPED_PROMPT_NAMES } from './prompts.js';
export { type GuidesOptions, guidesProvider, isGuidePage } from './provider.js';
export { WORKAROUNDS } from './workarounds.js';
