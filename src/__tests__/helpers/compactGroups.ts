/**
 * The 14 domain tools compact is regrouped into (spec G1, D1), and where
 * each of today's compact tools goes (spec §7): the names the matrix check
 * (`compactGroupsMatrix.test.ts`) holds every compact start to, in one place.
 */

/** The 14 compact tools, in the order of the spec's D1. */
export const COMPACT_GROUPS = [
  'HandlerGet',
  'HandlerObject',
  'HandlerSearch',
  'HandlerGetData',
  'HandlerFeed',
  'HandlerTest',
  'HandlerProfile',
  'HandlerDebug',
  'HandlerTransport',
  'HandlerAbapGit',
  'HandlerScript',
  'HandlerSession',
  'HandlerHelp',
  'HandlerBatch',
] as const;

/** One of them. */
export type CompactGroup = (typeof COMPACT_GROUPS)[number];

/** `name` as one of the 14; `undefined` for any other name. */
export const compactGroupOf = (name: string): CompactGroup | undefined =>
  COMPACT_GROUPS.find((group) => group === name);

/**
 * Today's compact tools that are not one of the 14, each with the group its
 * operations go to (spec §7). A tool split over several groups maps each of
 * its actions: it is gone from a group once that group serves its actions.
 */
export const REGROUPED_INTO: Readonly<
  Record<string, CompactGroup | Readonly<Record<string, CompactGroup>>>
> = {
  HandlerSystem: {
    search_source: 'HandlerSearch',
    search_object: 'HandlerSearch',
    where_used: 'HandlerSearch',
    package_tree: 'HandlerSearch',
    transports: 'HandlerSearch',
    keyword_documentation: 'HandlerSearch',
    atc_run: 'HandlerTest',
    atc_status: 'HandlerTest',
    atc_findings: 'HandlerTest',
    atc_results: 'HandlerTest',
    atc_result: 'HandlerTest',
  },
  HandlerRepository: {
    inactive_objects: 'HandlerSearch',
    adt_types: 'HandlerSearch',
    describe: 'HandlerSearch',
    object_list: 'HandlerSearch',
    structures: 'HandlerSearch',
    type_info: 'HandlerSearch',
    transaction: 'HandlerGet',
  },
  HandlerGetPartial: 'HandlerGet',
  HandlerVersionHistory: 'HandlerGet',
  HandlerCreate: 'HandlerObject',
  HandlerUpdate: 'HandlerObject',
  HandlerUpdatePartial: 'HandlerObject',
  HandlerDelete: 'HandlerObject',
  HandlerDeletionCheck: 'HandlerObject',
  HandlerLock: 'HandlerObject',
  HandlerActivate: 'HandlerObject',
  HandlerValidate: 'HandlerObject',
  HandlerServiceBindingValidate: 'HandlerObject',
  HandlerServiceBindingListTypes: 'HandlerObject',
  HandlerCheckRun: 'HandlerTest',
  HandlerUnitTestRun: 'HandlerTest',
  HandlerUnitTestStatus: 'HandlerTest',
  HandlerUnitTestResult: 'HandlerTest',
  HandlerCdsUnitTestStatus: 'HandlerTest',
  HandlerCdsUnitTestResult: 'HandlerTest',
  HandlerProfileList: 'HandlerProfile',
  HandlerProfileView: 'HandlerProfile',
  HandlerProfileRun: 'HandlerProfile',
  HandlerProfileSchedule: 'HandlerProfile',
  HandlerDebugSession: 'HandlerDebug',
  HandlerDebugStep: 'HandlerDebug',
  HandlerDebugBreakpoints: 'HandlerDebug',
  HandlerDebugMaintain: 'HandlerDebug',
  HandlerDebugBatch: 'HandlerDebug',
  HandlerAbapGitGet: 'HandlerAbapGit',
  HandlerScriptRun: 'HandlerScript',
  HandlerScriptRuns: 'HandlerScript',
  HandlerScriptGet: 'HandlerScript',
  HandlerScriptStop: 'HandlerScript',
  FindScript: 'HandlerScript',
  WriteScript: 'HandlerScript',
  HandlerBackgroundRunGet: 'HandlerScript',
  HandlerBackgroundRunList: 'HandlerScript',
  HandlerBackgroundRunDiscard: 'HandlerScript',
  ReadResource: 'HandlerScript',
  WriteResource: 'HandlerScript',
  ListResources: 'HandlerScript',
  DiscardResource: 'HandlerScript',
  HandlerLeftoverSessionList: 'HandlerSession',
  HandlerLeftoverSessionLogoff: 'HandlerSession',
  FindTool: 'HandlerHelp',
  FindGuide: 'HandlerHelp',
  ReadGuide: 'HandlerHelp',
  UseProfile: 'HandlerHelp',
};

/** The groups the operations of the tool `name` go to: itself where it is one of the 14, none for a name of no group. */
export function groupsOfName(name: string): readonly CompactGroup[] {
  const own = compactGroupOf(name);
  if (own !== undefined) return [own];
  const into = REGROUPED_INTO[name];
  if (into === undefined) return [];
  return typeof into === 'string' ? [into] : [...new Set(Object.values(into))];
}
