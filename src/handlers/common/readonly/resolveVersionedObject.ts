/**
 * Shared object_type → IAdtObject resolver for the read-only version-history
 * handlers (GetObjectVersions / GetObjectVersionSource).
 *
 * Uses the SAME client.getX() accessors and config name keys as handleLockObject,
 * but only for the object types that actually support version history
 * (IAdtSourceObject). Callers use the returned handler to call
 * .getVersions(config) / .getVersionSource(contentUri). Non-versioned lockable
 * types (domain, data_element, package) are deliberately absent.
 */

import {
  accessControlDocuments,
  behaviorDefinitionDocuments,
  classDocuments,
  ddlDocuments,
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
  analyseUnsupportedStatus,
  type IObjectVersion,
} from '@mcp-abap-adt/adt-strategies';
import type {
  AdtObjectIdentity,
  IAdtError,
  IAdtResponse,
  IAdtVersionable,
  IAnalyse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import {
  VERSIONED_KINDS,
  type VersionedKind,
} from '../../../lib/adtProjections';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import type { ServerAdtClient } from '../../../lib/clients';
import { inCheckedGroupOn } from '../../../lib/strategies/functionModuleGroup';
import {
  resultsFor,
  type VersionFeed,
} from '../../../lib/strategies/resultSets';
import { carryingFailure } from '../../../lib/strategies/step';

/** object_type values supported for version history (same set as LockObject). */
// Only object types whose adt-clients handler actually implements version
// history (IAdtSourceObject) belong here. function_group, domain, data_element
// and package are IAdtNonVersionedObject — their getVersions/getVersionSource
// throw "not supported", so exposing them here advertised a capability that
// never worked. The lock switch (handleLockObject) is intentionally wider:
// those types ARE lockable, just not versioned.
export const VERSIONED_OBJECT_TYPES = VERSIONED_KINDS.onprem;

/**
 * The version members of one object, its identity bound: the history read
 * names the object the resolver was given, and a version's source is read by
 * the content URI the history answered. The values are what the version
 * result set makes of them (`resultsFor`: `objectVersions`, `asItCame`).
 */
export interface ResolvedVersionedObject {
  getVersions(options: {
    analyse: IAnalyse;
  }): Promise<IAdtResponse<VersionFeed>>;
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
  objectType: VersionedKind,
  objectName: string,
  functionGroupName?: string,
): ResolvedVersionedObject {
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
        enhancementType: 'enhoxhh',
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
  }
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
 * answers 404/406; `analyseUnsupportedStatus` names that as the unsupported
 * operation the tools report (in adt-clients 22 the member threw it itself).
 */
export async function readVersions(
  resolved: ResolvedVersionedObject,
): Promise<VersionFeed> {
  const answered = await resolved.getVersions({
    analyse: analyseUnsupportedStatus([404, 406], 'version history'),
  });
  if (!answered.ok) throw thrown(answered.getError(), 'read versions');
  return answered.getResult().value;
}

/** One version's source, as the text it came as. */
export async function readVersionSource(
  resolved: ResolvedVersionedObject,
  contentUri: string,
): Promise<string> {
  const answered = await resolved.getVersionSource(contentUri, {
    analyse: analyseUnsupportedStatus([404, 406], 'version source'),
  });
  if (!answered.ok) throw thrown(answered.getError(), 'read version source');
  return answered.getResult().value;
}
