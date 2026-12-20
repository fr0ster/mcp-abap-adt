/**
 * `@mcp-abap-adt/guides` — the guides of the MCP ABAP ADT server (spec §7):
 * read-only resources under `mcp-abap://guide/`, served by
 * `guidesProvider()`, a `ResourceProvider` of `@mcp-abap-adt/lib`. A host
 * registers it with its server (`resourceProviders`), and passes it the
 * script library it registers beside it. The words are generated at build
 * (`guidePieces.ts`); which of them a guide shows is decided from the
 * server's `ProviderView`. The layers: tool hints by object
 * class, use cases grouped like the library, and workaround guides. From
 * the same pages it offers the prompt catalog (`ResourceProvider.prompts`):
 * a prompt per use case and subgroup, plain tools or a library script.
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
  profilePageUri,
  profilePromptNames,
  profilePurpose,
  profileWrites,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
} from './profiles.js';
export {
  PROMPT_ROWS,
  type PromptArgument,
  type PromptRow,
  type PromptSet,
  type PromptSubgroup,
  promptName,
  SCRIPT_PROMPTS,
  SHIPPED_PROMPT_NAMES,
} from './promptRows.js';
export { providedPrompts } from './prompts.js';
export { type GuidesOptions, guidesProvider, isGuidePage } from './provider.js';
export {
  USE_CASE_GROUPS,
  USE_CASES,
  type UseCase,
  type UseCaseGroup,
} from './useCases.js';
export { WORKAROUNDS } from './workarounds.js';
