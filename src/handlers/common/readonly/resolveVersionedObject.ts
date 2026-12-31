/**
 * Shared object_type → IAdtObject resolver for the read-only version-history
 * handlers (GetObjectVersions / GetObjectVersionSource).
 *
 * Uses the SAME client.getX() accessors and config name keys as handleLockObject,
 * but only for the object types whose version history ADT serves. Callers use
 * the returned handler to call .getVersions(config) / .getVersionSource(contentUri);
 * a domain and a data element answer their version list alone (on premise),
 * since SAP refuses their versions' content. A package is absent.
 */

import {
  accessControlDocuments,
  behaviorDefinitionDocuments,
  checkVariantDocuments,
  classDocuments,
  dataElementDocuments,
  ddlDocuments,
  domainDocuments,
  enhancementDocuments,
  functionGroupDocuments,
  functionModuleDocuments,
  includeDocuments,
  interfaceDocuments,
  metadataExtensionDocuments,
  programDocuments,
  serviceDefinitionDocuments,
  serviceDocuments,
  structureDocuments,
  tableDocuments,
  tableTypeDocuments,
  transformationDocuments,
  typeGroupDocuments,
} from '@mcp-abap-adt/adt-clients';
import type {
  AdtObjectIdentity,
  IAdtError,
  IAdtResponse,
  IAdtVersionable,
  IAdtVersionListable,
  IAnalyse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import {
  type TableMainOf,
  VERSIONED_KINDS,
  type VersionedKind,
  type VersionListKind,
  type VersionSourceKind,
} from '../../../lib/adtProjections';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import type { ServerAdtClient } from '../../../lib/clients';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { IObjectVersion } from '../../../lib/readings';
import { libraryScriptServed } from '../../../lib/resources/libraryScript';
import { inCheckedGroupOn } from '../../../lib/strategies/functionModuleGroup';
import {
  resultsFor,
  type VersionFeed,
} from '../../../lib/strategies/resultSets';
import { atStep, carryingFailure } from '../../../lib/strategies/step';
import type { StepResponse } from '../../../lib/strategies/stepResponse';
import { analyseVersionStatus } from './versionRefusal';

/**
 * object_type values supported for version history on premise: the kinds the
 * on-premise table lists `versions` or `versionList` for (`VERSIONED_KINDS`).
 */
export const VERSIONED_OBJECT_TYPES = VERSIONED_KINDS.onprem;
const PLUGIN_SUBTYPE = 'enhoxhh';

/**
 * The version list of one object, its identity bound: the history read names
 * the object the resolver was given. The values are what the version result
 * set makes of them (`resultsFor`: `objectVersions`).
 */
export interface ResolvedVersionList {
  getVersions(options: {
    analyse: IAnalyse;
  }): Promise<IAdtResponse<VersionFeed>>;
}

/**
 * The version members of one object whose versions' content SAP serves: its
 * list, and a version's source read by the content URI the history answered
 * (`asItCame`).
 */
export interface ResolvedVersionedObject extends ResolvedVersionList {
  getVersionSource(
    contentUri: string,
    options: { analyse: IAnalyse },
  ): Promise<IAdtResponse<string>>;
}

/** `obj`'s version members with `config` bound to the history read. */
function bound<C, K extends keyof C>(
  obj: IAdtVersionable<C, VersionFeed, string, K>,
  config: AdtObjectIdentity<C, K>,
): ResolvedVersionedObject {
  return {
    getVersions: (options) => obj.getVersions(config, options),
    getVersionSource: (contentUri, options) =>
      obj.getVersionSource(contentUri, options),
  };
}

/** `obj`'s version list with `config` bound to it. */
function listBound<C, K extends keyof C>(
  obj: IAdtVersionListable<C, VersionFeed, K>,
  config: AdtObjectIdentity<C, K>,
): ResolvedVersionList {
  return { getVersions: (options) => obj.getVersions(config, options) };
}

/**
 * The on-premise client, for a kind only `ADT_TYPES_ONPREM` lists versions
 * for (an include, a function group, a service binding). The kind is
 * checked at the tool's boundary against the declared variant's projection,
 * so a cloud connection never asks; were it to, it is refused before
 * anything is sent.
 */
function onPremise(served: ServerAdtClient): IServerAdtClient<'onprem'> {
  if (served.variant !== 'onprem') {
    throw new ServerRefusal('variant_not_served');
  }
  return served.client;
}

/**
 * Resolve an object_type + name into an IAdtObject instance and its identity
 * config. The kind is checked at the tool's boundary against the declared
 * variant's projection (`VERSIONED_KINDS`), so every kind here is served.
 *
 * @throws Error for a malformed function_module identity (missing group name).
 */
export function resolveVersionedObject(
  served: ServerAdtClient,
  objectType: Exclude<VersionedKind, VersionListKind>,
  objectName: string,
  functionGroupName?: string,
): ResolvedVersionedObject;
export function resolveVersionedObject(
  served: ServerAdtClient,
  objectType: VersionedKind,
  objectName: string,
  functionGroupName?: string,
): ResolvedVersionList;
export function resolveVersionedObject(
  served: ServerAdtClient,
  objectType: VersionedKind,
  objectName: string,
  functionGroupName?: string,
): ResolvedVersionList | ResolvedVersionedObject {
  const client: IServerAdtClient = served.client;
  const name = objectName.toUpperCase();
  switch (objectType) {
    case 'class':
      return bound(client.getClass(resultsFor(classDocuments)), {
        className: name,
      });
    case 'program':
      return bound(client.getProgram(resultsFor(programDocuments)), {
        programName: name,
      });
    case 'interface':
      return bound(client.getInterface(resultsFor(interfaceDocuments)), {
        interfaceName: name,
      });
    case 'function_module': {
      // Identity is the FM name + its owning function group. The group can be
      // passed explicitly (function_group_name) or via GROUP|FM_NAME, as the
      // lock handler accepts.
      let groupName = functionGroupName?.toUpperCase();
      let fmName = name;
      if (name.includes('|')) {
        const [g, fm] = name.split('|');
        groupName = (functionGroupName?.toUpperCase() || g).toUpperCase();
        fmName = fm;
      }
      if (!groupName) {
        throw new Error(
          'function_group_name is required for function_module (or use GROUP|FM_NAME).',
        );
      }
      const group = groupName;
      const module = fmName;
      const versions = bound(
        client.getFunctionModule(resultsFor(functionModuleDocuments)),
        { functionGroupName: group, functionModuleName: module },
      );
      // SAP ignores the group of the address (#2): the history is read only
      // after the module's metadata names the group given.
      return {
        getVersions: (options) =>
          inCheckedGroupOn(client, group, module, () =>
            versions.getVersions(options),
          ),
        getVersionSource: versions.getVersionSource,
      };
    }
    case 'table':
      return bound(client.getTable(resultsFor(tableDocuments)), {
        tableName: name,
      });
    case 'structure':
      return bound(client.getStructure(resultsFor(structureDocuments)), {
        structureName: name,
      });
    case 'ddl':
      return bound(client.getDdl(resultsFor(ddlDocuments)), { ddlName: name });
    case 'behavior_definition':
      return bound(
        client.getBehaviorDefinition(resultsFor(behaviorDefinitionDocuments)),
        { name },
      );
    case 'metadata_extension':
      return bound(
        client.getMetadataExtension(resultsFor(metadataExtensionDocuments)),
        { name },
      );
    case 'table_type':
      return bound(client.getTableType(resultsFor(tableTypeDocuments)), {
        tableTypeName: name,
      });
    case 'type_group':
      return bound(client.getTypeGroup(resultsFor(typeGroupDocuments)), {
        typeGroupName: name,
      });
    case 'transformation':
      return bound(
        client.getTransformation(resultsFor(transformationDocuments)),
        { transformationName: name },
      );
    case 'access_control':
      return bound(
        client.getAccessControl(resultsFor(accessControlDocuments)),
        {
          accessControlName: name,
        },
      );
    case 'service_definition':
      return bound(
        client.getServiceDefinition(resultsFor(serviceDefinitionDocuments)),
        { serviceDefinitionName: name },
      );
    case 'enhancement':
      // The source code plugin (`ENHO/XHH`): the one enhancement subtype whose
      // version feed and content SAP serves (measured on premise,
      // 2026-12-14). Another subtype's read fails, and the tool names it.
      return bound(client.getEnhancement(resultsFor(enhancementDocuments)), {
        enhancementName: name,
        enhancementType: PLUGIN_SUBTYPE,
      });
    case 'include':
      return bound(onPremise(served).getInclude(resultsFor(includeDocuments)), {
        includeName: name,
      });
    case 'function_group':
      // The function pool's main source: SAP serves the group's history at
      // `…/source/main/versions` (adt-clients 49.2.0).
      return bound(
        onPremise(served).getFunctionGroup(resultsFor(functionGroupDocuments)),
        { functionGroupName: name },
      );
    case 'service_binding':
      // A version's content is the binding's JSON text, as it came.
      return bound(
        onPremise(served).getServiceBinding(resultsFor(serviceDocuments)),
        { bindingName: name },
      );
    case 'check_variant':
      // A version's content is the variant's JSON text, as it came.
      return bound(
        onPremise(served).getCheckVariant(resultsFor(checkVariantDocuments)),
        { checkVariantName: name },
      );
    case 'domain':
      // The list alone: SAP refuses a version's content (interfaces-adt
      // 34.7.0 lists `versionList`, on premise only).
      return listBound(
        onPremise(served).getDomain(resultsFor(domainDocuments)),
        { domainName: name },
      );
    case 'data_element':
      return listBound(
        onPremise(served).getDataElement(resultsFor(dataElementDocuments)),
        { dataElementName: name },
      );
  }
}

/** A kind whose version list SAP serves and whose versions' content it refuses. */
export type ListOnlyKind = Exclude<VersionedKind, VersionSourceKind>;

/** The object a list-only kind names, with its article. */
const LIST_ONLY_OBJECT: Readonly<Record<ListOnlyKind, string>> = {
  domain: 'a domain',
  data_element: 'a data element',
  table_type: 'a table type',
};

/** The library script that reads the versions' content SAP refuses through ADT. */
export const READ_VERSION_HISTORY_URI =
  'mcp-abap://library/workaround/read-version-history.js';

/** The type each kind the script reads is given to it by: the main type of the kind's code. */
const SCRIPT_TYPES: {
  readonly domain: TableMainOf<'DOMA/DD'>;
  readonly data_element: TableMainOf<'DTEL/DE'>;
} = {
  domain: 'DOMA',
  data_element: 'DTEL',
};

/** The words naming the script and its call, where the caller can run it. */
function scriptWords(
  context: HandlerContext,
  kind: ListOnlyKind,
  name: string,
): string | undefined {
  if (
    kind === 'table_type' ||
    !libraryScriptServed(context, READ_VERSION_HISTORY_URI)
  ) {
    return undefined;
  }
  return `the script ${READ_VERSION_HISTORY_URI} reads it, args { name: '${name.toUpperCase()}', type: '${SCRIPT_TYPES[kind]}', version: <version id> }`;
}

/** Whether SAP serves the version list of `kind` alone. */
export function isListOnly(kind: VersionedKind): kind is ListOnlyKind {
  return Object.hasOwn(LIST_ONLY_OBJECT, kind);
}

/**
 * What a version list of a list-only kind says of its versions' content: SAP
 * refuses it, and the script that reads it, where the caller can run it.
 */
export function listOnlyNote(
  context: HandlerContext,
  kind: ListOnlyKind,
  name: string,
): string {
  return `SAP refuses the content of the versions of ${LIST_ONLY_OBJECT[kind]} through ADT: ${scriptWords(context, kind, name) ?? 'there is no version source to read or compare'}.`;
}

/**
 * What GetObjectVersionSource and GetObjectVersionDiff answer for a kind
 * whose version list alone ADT serves: SAP refuses a version's content
 * (403 `ExceptionActionNotSupported`, measured on premise 2026-12-14), so
 * nothing is sent; the script that reads it is named where the caller can
 * run it, and the guide names the version reads ADT does not serve.
 */
export function versionContentRefused(
  context: HandlerContext,
  kind: VersionListKind,
  name: string,
): string {
  const script = scriptWords(context, kind, name);
  return `SAP serves the version list of ${LIST_ONLY_OBJECT[kind]} and refuses its versions' content through ADT: ${script ?? 'there is no version source to read or compare'}. The version reads ADT does not serve: guide workaround/version-history.`;
}

/** A version as an answer shows it: without its content's address. */
export type ShownVersion = Omit<IObjectVersion, 'contentUri'>;

/** `version` without its content's address, which no caller needs. */
export function shownVersion({
  contentUri: _contentUri,
  ...version
}: IObjectVersion): ShownVersion {
  return version;
}

/** The step a version list's failure arose at. */
const LIST_STEP = 'read versions';

/**
 * Unwrap a failed version answer into the throw the version tools catch.
 *
 * `getVersions` answers `IAdtResponse`; the tools serialised
 * that envelope as it was, and a response object serialises as `{"ok":true}` —
 * every version listing answered that and nothing else (on premise, 2026-09-26).
 */
function thrown(error: IAdtError, step: string): Error {
  const failure = Object.assign(
    new Error(error.message),
    error.code !== undefined ? { code: error.code } : {},
  );
  // The method's error rides on the throw, as it is, with the step: the
  // consumer gets it, not this message (`return_error`).
  return carryingFailure(failure, error, step);
}

/**
 * The version history: the versions (`IObjectVersion[]`) and the document. A system without the resource
 * answers 404/406, named as the unsupported operation the tools report;
 * SAP's own causes (an absent object or version, an outdated timestamp) are
 * named by `analyseVersionStatus` (`versionRefusal.ts`).
 */
export const listVersions: (
  resolved: ResolvedVersionList,
) => Promise<StepResponse<VersionFeed>> = atStep(
  LIST_STEP,
  (resolved: ResolvedVersionList) =>
    resolved.getVersions({ analyse: analyseVersionStatus('version history') }),
);

/** `listVersions`, its failure thrown for the tools that work by throws. */
export async function readVersions(
  resolved: ResolvedVersionList,
): Promise<VersionFeed> {
  const answered = await listVersions(resolved);
  if (!answered.ok) throw thrown(answered.getError(), LIST_STEP);
  return answered.getResult().value;
}
