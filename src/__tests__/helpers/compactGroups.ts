/**
 * The 15 domain tools compact is regrouped into (spec G1, D1; the owner's
 * resource split of 2026-12-27, "Най 15"), and where
 * each of today's compact tools goes (spec §7): the names the matrix check
 * (`compactGroupsMatrix.test.ts`) holds every compact start to, in one place.
 */
import type * as z from 'zod';
import { SESSION_RESOURCE_SCOPE } from '../../../server-runtime/src/resourceStore';
import {
  ABAPGIT_CONTRACTS,
  isAbapGitAction,
} from '../../lib/compact/abapGit/definitions';
import {
  BATCH_ACTIONS,
  BATCH_CONTRACT,
  handlerBatchDefinition,
} from '../../lib/compact/batch/handleHandlerBatch';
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
  handlerResourceDefinition,
  isResourceAction,
  type ResourceOffer,
  resourceContractOf,
} from '../../lib/compact/resourceGroup';
import { isRunAction, RUN_CONTRACTS } from '../../lib/compact/runGroup';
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
  writeContract,
  writeTypesOn,
} from '../../lib/compact/write/definitions';

/** What the launchers' store offers with no directory configured: its session scope. */
const LAUNCHER_RESOURCES: ResourceOffer = {
  scopes: [SESSION_RESOURCE_SCOPE],
  providersOnly: false,
};

/** The 15 compact tools, in the order of the spec's D1, HandlerResource after HandlerScript. */
export const COMPACT_GROUPS = [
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
    'HandlerResource',
    {
      // Over the launchers' store with no directory: its session scope.
      contract: resourceContractOf(LAUNCHER_RESOURCES),
      schemaOf: (open) =>
        handlerResourceDefinition(
          open.filter(isResourceAction),
          LAUNCHER_RESOURCES,
        ).inputSchema,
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
      // The checks of a check variant are on premise alone.
      kinds: {
        onprem: writeContract(writeTypesOn('onprem')),
        cloud: writeContract(writeTypesOn('cloud')),
      },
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
    'HandlerRun',
    {
      contract: RUN_CONTRACTS.both,
      // The union's schema: every field some kind's action takes.
      schemaOf: (open) =>
        contractSchema(RUN_CONTRACTS.both, open.filter(isRunAction)),
      kinds: {
        onprem: RUN_CONTRACTS.onprem,
        cloud: RUN_CONTRACTS.cloud,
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
    'HandlerBatch',
    {
      contract: BATCH_CONTRACT,
      schemaOf: (open) =>
        handlerBatchDefinition(
          BATCH_ACTIONS.filter((action) => open.includes(action)),
        ).inputSchema,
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
  HandlerRun: 'T20b',
  HandlerTest: 'T19',
  HandlerSearch: 'T17',
  HandlerAbapGit: 'T15',
  HandlerTransport: 'T22',
  HandlerHelp: 'T12',
  HandlerScript: 'T11c',
  HandlerResource: 'T11c',
  HandlerBatch: 'T24',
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
  WriteScript: 'HandlerResource',
  HandlerBackgroundRunGet: 'HandlerScript',
  HandlerBackgroundRunList: 'HandlerScript',
  HandlerBackgroundRunDiscard: 'HandlerScript',
  ReadResource: 'HandlerResource',
  WriteResource: 'HandlerResource',
  ListResources: 'HandlerResource',
  DiscardResource: 'HandlerResource',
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
