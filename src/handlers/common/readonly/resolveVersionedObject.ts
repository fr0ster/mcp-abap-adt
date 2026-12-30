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
import {
  ADT_TYPES_CLOUD,
  ADT_TYPES_ONPREM,
  type AdtObjectIdentity,
  type IAdtError,
  type IAdtResponse,
  type IAdtVersionable,
  type IAdtVersionListable,
  type IAnalyse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import {
  type ProjectionVariant,
  VERSION_SOURCE_ROUTES,
  VERSIONED_KINDS,
  type VersionedKind,
  type VersionListKind,
  type VersionSourceKind,
} from '../../../lib/adtProjections';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import type { ServerAdtClient } from '../../../lib/clients';
import { withLfLineEnds } from '../../../lib/handlers/sourceRange';
import type { IObjectVersion } from '../../../lib/readings';
import { inCheckedGroupOn } from '../../../lib/strategies/functionModuleGroup';
import {
  resultsFor,
  type VersionFeed,
} from '../../../lib/strategies/resultSets';
import { carryingFailure } from '../../../lib/strategies/step';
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

/** The object a list-only kind names, with its article. */
const LIST_ONLY_OBJECT: Readonly<Record<VersionListKind, string>> = {
  domain: 'a domain',
  data_element: 'a data element',
};

/** Each kind's collection, where the variant's table has the kind. */
const VERSION_ADDRESS_TABLES: Readonly<
  Record<
    ProjectionVariant,
    Partial<
      Record<
        (typeof VERSION_SOURCE_ROUTES)[VersionSourceKind]['api'],
        { readonly collection: string | null }
      >
    >
  >
> = {
  onprem: ADT_TYPES_ONPREM,
  cloud: ADT_TYPES_CLOUD,
};

function repositoryName(segment: string | undefined): boolean {
  if (!segment) return false;
  const parts = segment.split('/');
  return (
    parts.length === 1 ||
    (parts.length === 3 && parts[0] === '' && Boolean(parts[1] && parts[2]))
  );
}

/** The content address below the repository collection of the selected kind. */
export function checkVersionContentKind(
  address: URL,
  variant: ProjectionVariant,
  kind: VersionSourceKind,
  argument: string,
): void {
  const collection =
    VERSION_ADDRESS_TABLES[variant][VERSION_SOURCE_ROUTES[kind].api]
      ?.collection;
  const message = `${argument} must be a content address from the version history for ${kind}.`;
  if (
    !collection ||
    !address.pathname.startsWith(`${collection}/`) ||
    address.href.includes('?') ||
    address.href.includes('#')
  ) {
    throw new Error(message);
  }
  const relative = address.pathname
    .slice(collection.length + 1)
    .split('/')
    .map(decodeURIComponent);
  if (kind === 'enhancement' && relative.shift() !== PLUGIN_SUBTYPE) {
    throw new Error(message);
  }
  if (!repositoryName(relative.shift())) throw new Error(message);
  if (
    kind === 'function_module' &&
    (relative.shift() !== 'fmodules' || !repositoryName(relative.shift()))
  ) {
    throw new Error(message);
  }
  const versions = relative.indexOf('versions');
  if (
    versions === -1 ||
    !relative.slice(versions + 1).some((segment) => segment.length > 0) ||
    (kind === 'function_group' &&
      relative.some((segment) =>
        segment.toLowerCase().split('/').includes('fmodules'),
      ))
  ) {
    throw new Error(message);
  }
}

/**
 * What GetObjectVersionSource and GetObjectVersionDiff answer for a kind
 * whose version list alone ADT serves: SAP refuses a version's content
 * (403 `ExceptionActionNotSupported`, measured on premise 2026-12-14), so
 * nothing is sent; the guide names the version reads ADT does not serve.
 */
export function versionContentRefused(kind: VersionListKind): string {
  return `SAP serves the version list of ${LIST_ONLY_OBJECT[kind]} and refuses its versions' content through ADT: there is no version source to read or compare. The version reads ADT does not serve: guide workaround/version-history.`;
}

/**
 * Unwrap a failed version answer into the throw the version tools catch.
 *
 * `getVersions`/`getVersionSource` answer `IAdtResponse`; the tools serialised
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
export async function readVersions(
  resolved: ResolvedVersionList,
): Promise<VersionFeed> {
  const answered = await resolved.getVersions({
    analyse: analyseVersionStatus('version history'),
  });
  if (!answered.ok) throw thrown(answered.getError(), 'read versions');
  return answered.getResult().value;
}

/** One version's source, as the text it came as but for its CRLF line ends, answered as LF (`withLfLineEnds`). */
export async function readVersionSource(
  resolved: ResolvedVersionedObject,
  contentUri: string,
): Promise<string> {
  const answered = await resolved.getVersionSource(contentUri, {
    analyse: analyseVersionStatus('version source'),
  });
  if (!answered.ok) throw thrown(answered.getError(), 'read version source');
  return withLfLineEnds(answered.getResult().value);
}
