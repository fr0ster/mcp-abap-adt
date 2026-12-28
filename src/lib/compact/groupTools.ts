/**
 * The 15 compact group tools (spec D1, HandlerResource after HandlerScript):
 * the tools whose refusals follow §12's forms, so a refusal led by its field
 * carries no ` at <path>` tail (`invalidArgumentsWords`). A leaf: it imports
 * nothing.
 */
export const COMPACT_GROUP_TOOLS = [
  'HandlerRead',
  'HandlerWrite',
  'HandlerSearch',
  'HandlerGetData',
  'HandlerFeed',
  'HandlerTest',
  'HandlerRun',
  'HandlerDebug',
  'HandlerTransport',
  'HandlerAbapGit',
  'HandlerScript',
  'HandlerResource',
  'HandlerSession',
  'HandlerHelp',
  'HandlerBatch',
] as const;

/** Whether `tool` is one of the compact group tools. */
export function isCompactGroupTool(tool: string): boolean {
  return COMPACT_GROUP_TOOLS.some((each) => each === tool);
}
