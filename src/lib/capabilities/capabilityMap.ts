/**
 * What a system serves, read from its discovery (`GET /sap/bc/adt/discovery`,
 * read once at logon and kept for the system by the owner of the header
 * pairs, `AdtHeaderPairs`). Nothing here sends a request, reads a release
 * number or holds state of its own.
 *
 * A **capability** is a discovery collection, named by its path under
 * `/sap/bc/adt/` (`datapreview/freestyle` is
 * `/sap/bc/adt/datapreview/freestyle`), with the workspace the discoveries
 * list it in, by that workspace's title. For one system each is:
 *
 * - `served` — the discovery lists the collection (in any workspace), with
 *   the media types its `app:accept` elements name (`accepts`, possibly
 *   none) and the parameters its templates declare (`parameters`, possibly
 *   none);
 * - `not-served` — the discovery was read, it lists the capability's
 *   workspace, and the collection is listed nowhere in it;
 * - `unknown` — no reading: the discovery could not be read or came back
 *   empty, or it does not list the capability's workspace (a legacy
 *   release's discovery lists far fewer workspaces; a partial document
 *   none by title). SAP's own answer to a call decides there, as before.
 *
 * Measured on the recorded discoveries
 * (`src/lib/readings/__tests__/fixtures/corpus/discovery/`): S/4HANA 2025 and
 * the ABAP cloud serve every capability below; a 7.40 discovery lists the
 * `Programs`, `Classes and Interfaces`, `Activation` and `ABAP Test Cockpit`
 * workspaces without `programs/programrun`, `oo/classrun`,
 * `activation/runs`, `atc/checkvariants` and `atc/variants`, and does not
 * list the `Deletion`, `Data Preview`, `abapGit Repositories`, `AMDP
 * Debugger for ADT` or `Runtime Memory Analysis` workspaces at all. Each
 * lists `docu/abap/langu`; S/4HANA 2025 and the ABAP cloud with `query`
 * among its template parameters, 7.40 without it.
 */

import type { SystemDiscovery } from '../adtHeaders/discoveredPairs';
import type { JsonObject } from '../json';

/** The path every capability's collection is under. */
export const ADT_ROOT = '/sap/bc/adt/';

/**
 * Every capability the server reads, in order. A new one is a new name here
 * and its workspace below: the map, the tool needs (`toolNeeds.ts`) and
 * `mcp.capabilities()` take it from here.
 */
export const CAPABILITY_NAMES = [
  'abapgit/repos',
  'activation/runs',
  'amdp/debugger/main',
  'atc/checkvariants',
  'atc/customizing',
  'atc/runs',
  'atc/variants',
  'datapreview/ddic',
  'datapreview/freestyle',
  'debugger',
  'deletion/check',
  'deletion/delete',
  'docu/abap/langu',
  'oo/classes',
  'oo/classrun',
  'oo/interfaces',
  'programs/programrun',
  'runtime/memory/snapshots',
  'runtime/traces/abaptraces',
] as const;

/** A capability: a discovery collection's path under `/sap/bc/adt/`. */
export type Capability = (typeof CAPABILITY_NAMES)[number];

/** The title of the workspace each capability's collection is listed in. */
const WORKSPACES: { readonly [C in Capability]: string } = {
  'abapgit/repos': 'abapGit Repositories',
  'activation/runs': 'Activation',
  'amdp/debugger/main': 'AMDP Debugger for ADT',
  'atc/checkvariants': 'ABAP Test Cockpit',
  'atc/customizing': 'ABAP Test Cockpit',
  'atc/runs': 'ABAP Test Cockpit',
  'atc/variants': 'ABAP Test Cockpit',
  'datapreview/ddic': 'Data Preview',
  'datapreview/freestyle': 'Data Preview',
  debugger: 'Debugger',
  'deletion/check': 'Deletion',
  'deletion/delete': 'Deletion',
  'docu/abap/langu': 'ABAP Language Help',
  'oo/classes': 'Classes and Interfaces',
  'oo/classrun': 'Classes and Interfaces',
  'oo/interfaces': 'Classes and Interfaces',
  'programs/programrun': 'Programs',
  'runtime/memory/snapshots': 'Runtime Memory Analysis',
  'runtime/traces/abaptraces': 'ABAP Profiler',
};

/** What a system's discovery says of one capability. */
export type CapabilityReading =
  | {
      readonly state: 'served';
      /** The media types the collection's `app:accept` elements name, in order. */
      readonly accepts: readonly string[];
      /**
       * The parameter names its template links declare (`{?a,b,…}`), in
       * order of first appearance; none where it has no template.
       */
      readonly parameters: readonly string[];
    }
  | { readonly state: 'not-served' }
  | { readonly state: 'unknown' };

/** One system's capabilities: every capability, read. */
export type CapabilityMap = { readonly [C in Capability]: CapabilityReading };

/** The collection path of `capability`. */
export function collectionOf<C extends Capability>(
  capability: C,
): `/sap/bc/adt/${C}` {
  return `/sap/bc/adt/${capability}`;
}

/** The title of the workspace `capability` is listed in. */
export function workspaceOf(capability: Capability): string {
  return WORKSPACES[capability];
}

const UNKNOWN: CapabilityReading = Object.freeze({ state: 'unknown' });
const NOT_SERVED: CapabilityReading = Object.freeze({ state: 'not-served' });

/**
 * The capability map of a system whose discovery is `discovery`; every
 * capability `unknown` when none was read (`undefined`).
 */
export function capabilityMap(
  discovery: SystemDiscovery | undefined,
): CapabilityMap {
  const read = (capability: Capability): CapabilityReading => {
    if (discovery === undefined) return UNKNOWN;
    const accepts = discovery.accepts.get(collectionOf(capability));
    if (accepts !== undefined) {
      return Object.freeze({
        state: 'served',
        accepts: Object.freeze([...accepts]),
        parameters: Object.freeze([
          ...(discovery.templates.get(collectionOf(capability)) ?? []),
        ]),
      });
    }
    return discovery.workspaces.has(workspaceOf(capability))
      ? NOT_SERVED
      : UNKNOWN;
  };
  const map: { [C in Capability]: CapabilityReading } = {
    'abapgit/repos': read('abapgit/repos'),
    'activation/runs': read('activation/runs'),
    'amdp/debugger/main': read('amdp/debugger/main'),
    'atc/checkvariants': read('atc/checkvariants'),
    'atc/customizing': read('atc/customizing'),
    'atc/runs': read('atc/runs'),
    'atc/variants': read('atc/variants'),
    'datapreview/ddic': read('datapreview/ddic'),
    'datapreview/freestyle': read('datapreview/freestyle'),
    debugger: read('debugger'),
    'deletion/check': read('deletion/check'),
    'deletion/delete': read('deletion/delete'),
    'docu/abap/langu': read('docu/abap/langu'),
    'oo/classes': read('oo/classes'),
    'oo/classrun': read('oo/classrun'),
    'oo/interfaces': read('oo/interfaces'),
    'programs/programrun': read('programs/programrun'),
    'runtime/memory/snapshots': read('runtime/memory/snapshots'),
    'runtime/traces/abaptraces': read('runtime/traces/abaptraces'),
  };
  return Object.freeze(map);
}

/** The map of a system whose discovery was not read: every capability `unknown`. */
export const UNKNOWN_CAPABILITIES: CapabilityMap = capabilityMap(undefined);

/**
 * `map` as a script reads it (`mcp.capabilities()`): each capability's
 * reading, `{ state }`, and a served one's `accepts` and `parameters`.
 */
export function capabilitiesJson(map: CapabilityMap): JsonObject {
  const json: JsonObject = {};
  for (const capability of CAPABILITY_NAMES) {
    const reading = map[capability];
    json[capability] =
      reading.state === 'served'
        ? {
            state: reading.state,
            accepts: [...reading.accepts],
            parameters: [...reading.parameters],
          }
        : { state: reading.state };
  }
  return json;
}

const NAMED: ReadonlySet<string> = new Set(CAPABILITY_NAMES);

/** Whether `name` is a capability the map reads (text from a script header). */
export function isCapability(name: string): name is Capability {
  return NAMED.has(name);
}
