/**
 * The 14 domain tools compact is regrouped into (spec G1, D1), and where
 * each of today's compact tools goes (spec §7): the names the matrix check
 * (`compactGroupsMatrix.test.ts`) holds every compact start to, in one place.
 */
import type * as z from 'zod';
import {
  ABAPGIT_CONTRACTS,
  isAbapGitAction,
} from '../../lib/compact/abapGit/definitions';
import {
  FEED_ACTIONS,
  FEED_CONTRACT,
  handlerFeedDefinition,
} from '../../lib/compact/compactSchemas';
import {
  type AnyGroupContract,
  contractSchema,
} from '../../lib/compact/contract';
import { isDebugAction } from '../../lib/compact/debug/actions';
import {
  DEBUG_CONTRACT,
  handlerDebugDefinition,
} from '../../lib/compact/debug/handleHandlerDebug';
import {
  HELP_CONTRACT,
  handlerHelpDefinition,
  isHelpAction,
} from '../../lib/compact/helpGroup';
import {
  isProfileAction,
  PROFILE_CONTRACTS,
} from '../../lib/compact/profileGroup';
import {
  handlerScriptDefinition,
  isScriptAction,
  SCRIPT_CONTRACT,
} from '../../lib/compact/scriptRuns/handleHandlerScript';
import {
  handlerSearchDefinitionFor,
  isSearchAction,
  SEARCH_CONTRACT,
} from '../../lib/compact/searchGroup';
import {
  handlerSessionDefinition,
  isSessionAction,
  SESSION_CONTRACT,
} from '../../lib/compact/session/handleHandlerSession';
import {
  isTestAction,
  TEST_CONTRACTS,
} from '../../lib/compact/test/definitions';
import {
  handlerTransportDefinition,
  isTransportAction,
  TRANSPORT_CONTRACT,
} from '../../lib/compact/transportGroup';
import {
  handlerWriteDefinitionOf,
  keptWriteActions,
  WRITE_CONTRACT,
} from '../../lib/compact/write/definitions';

/** The 14 compact tools, in the order of the spec's D1. */
export const COMPACT_GROUPS = [
  'HandlerRead',
  'HandlerWrite',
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

/** A moved group: its contract, and its production schema with `open` the actions served. */
export interface MovedGroup {
  readonly contract: AnyGroupContract;
  schemaOf(open: readonly string[]): z.ZodType;
  /**
   * Where what an action takes differs by system kind (HandlerAbapGit): the
   * contract a listing of each kind is held to; `contract` is then the union.
   */
  readonly kinds?: {
    readonly onprem: AnyGroupContract;
    readonly cloud: AnyGroupContract;
  };
}

/**
 * The groups that have moved to the compact contract (spec §12), each with
 * its contract: the contract test (`compactContract.test.ts`) enforces it on
 * these and reports the rest. A group task adds its group here.
 */
export const MOVED_CONTRACTS: ReadonlyMap<CompactGroup, MovedGroup> = new Map([
  [
    'HandlerScript',
    {
      contract: SCRIPT_CONTRACT,
      schemaOf: (open) =>
        handlerScriptDefinition(open.filter(isScriptAction)).inputSchema,
    },
  ],
  [
    'HandlerTransport',
    {
      contract: TRANSPORT_CONTRACT,
      schemaOf: (open) =>
        handlerTransportDefinition(open.filter(isTransportAction)).inputSchema,
    },
  ],
  [
    'HandlerAbapGit',
    {
      contract: ABAPGIT_CONTRACTS.both,
      // The union's schema: every field some kind's action takes.
      schemaOf: (open) =>
        contractSchema(ABAPGIT_CONTRACTS.both, open.filter(isAbapGitAction)),
      kinds: {
        onprem: ABAPGIT_CONTRACTS.onprem,
        cloud: ABAPGIT_CONTRACTS.cloud,
      },
    },
  ],
  [
    'HandlerWrite',
    {
      contract: WRITE_CONTRACT,
      schemaOf: (open) =>
        handlerWriteDefinitionOf(keptWriteActions(open)).inputSchema,
    },
  ],
  [
    'HandlerDebug',
    {
      contract: DEBUG_CONTRACT,
      schemaOf: (open) =>
        handlerDebugDefinition(open.filter(isDebugAction)).inputSchema,
    },
  ],
  [
    'HandlerSession',
    {
      contract: SESSION_CONTRACT,
      schemaOf: (open) =>
        handlerSessionDefinition(open.filter(isSessionAction)).inputSchema,
    },
  ],
  [
    'HandlerTest',
    {
      contract: TEST_CONTRACTS.both,
      // The union's schema: every type some kind's ATC run takes.
      schemaOf: (open) =>
        contractSchema(TEST_CONTRACTS.both, open.filter(isTestAction)),
      kinds: {
        onprem: TEST_CONTRACTS.onprem,
        cloud: TEST_CONTRACTS.cloud,
      },
    },
  ],
  [
    'HandlerFeed',
    {
      contract: FEED_CONTRACT,
      schemaOf: (open) =>
        handlerFeedDefinition(
          FEED_ACTIONS.filter((action) => open.includes(action)),
        ).inputSchema,
    },
  ],
  [
    'HandlerProfile',
    {
      contract: PROFILE_CONTRACTS.both,
      // The union's schema: every field some kind's action takes.
      schemaOf: (open) =>
        contractSchema(PROFILE_CONTRACTS.both, open.filter(isProfileAction)),
      kinds: {
        onprem: PROFILE_CONTRACTS.onprem,
        cloud: PROFILE_CONTRACTS.cloud,
      },
    },
  ],
  [
    'HandlerHelp',
    {
      contract: HELP_CONTRACT,
      schemaOf: (open) =>
        handlerHelpDefinition(open.filter(isHelpAction), undefined).inputSchema,
    },
  ],
  [
    'HandlerSearch',
    {
      contract: SEARCH_CONTRACT,
      schemaOf: (open) =>
        handlerSearchDefinitionFor(undefined, open.filter(isSearchAction))
          .inputSchema,
    },
  ],
]);

/**
 * The groups with no action enum (spec §7: `HandlerGetData` does one read),
 * which a `CompactGroupContract` cannot state: each is held to the rules a
 * listing alone shows, its findings failed, not reported.
 */
export const LISTING_ENFORCED: ReadonlySet<CompactGroup> = new Set([
  'HandlerGetData',
  'HandlerRead',
]);

/** The task each group's move is (the plan's order, §4 of the revision): the work a report finding goes to. */
export const GROUP_TASK: Readonly<Record<CompactGroup, string>> = {
  HandlerSession: 'T13',
  HandlerDebug: 'T14',
  HandlerGetData: 'T18',
  HandlerFeed: 'T18',
  HandlerRead: 'T16',
  HandlerWrite: 'T21',
  HandlerProfile: 'T20',
  HandlerTest: 'T19',
  HandlerSearch: 'T17',
  HandlerAbapGit: 'T15',
  HandlerTransport: 'T22',
  HandlerHelp: 'T12',
  HandlerScript: 'T11b',
  HandlerBatch: 'no group task (T12a owns its text; T24 enforces)',
};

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
    transaction: 'HandlerRead',
  },
  HandlerGet: 'HandlerRead',
  HandlerGetPartial: 'HandlerRead',
  HandlerVersionHistory: 'HandlerRead',
  HandlerCreate: 'HandlerWrite',
  HandlerUpdate: 'HandlerWrite',
  HandlerUpdatePartial: 'HandlerWrite',
  HandlerDelete: 'HandlerWrite',
  HandlerDeletionCheck: 'HandlerWrite',
  HandlerLock: 'HandlerWrite',
  HandlerActivate: 'HandlerWrite',
  HandlerValidate: 'HandlerWrite',
  HandlerServiceBindingValidate: 'HandlerWrite',
  HandlerServiceBindingListTypes: 'HandlerWrite',
  HandlerCheckRun: 'HandlerTest',
  HandlerUnitTestRun: 'HandlerTest',
  HandlerUnitTestStatus: 'HandlerTest',
  HandlerUnitTestResult: 'HandlerTest',
  HandlerCdsUnitTestStatus: 'HandlerTest',
  HandlerCdsUnitTestResult: 'HandlerTest',
  HandlerDebugSession: 'HandlerDebug',
  HandlerDebugStep: 'HandlerDebug',
  HandlerDebugBreakpoints: 'HandlerDebug',
  HandlerDebugMaintain: 'HandlerDebug',
  HandlerDebugBatch: 'HandlerDebug',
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
