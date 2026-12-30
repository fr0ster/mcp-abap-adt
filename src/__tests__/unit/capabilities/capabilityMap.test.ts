/**
 * The capability map (`capabilities/capabilityMap.ts`) read from the
 * recorded discoveries (`src/lib/readings/__tests__/fixtures/corpus/discovery/`,
 * captured with no system name): an S/4HANA 2025 on-premise system, an ABAP
 * cloud system, a 7.40 system and a partial 7.51 document. Each capability
 * is `served` where the discovery lists its collection, `not-served` where
 * it lists the capability's workspace without it, `unknown` otherwise —
 * and every one `unknown` where no discovery was read.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { readSystemDiscovery } from '../../../lib/adtHeaders/systemDiscovery';
import {
  CAPABILITY_NAMES,
  type Capability,
  type CapabilityMap,
  capabilitiesJson,
  capabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../../../lib/capabilities/capabilityMap';
import { stepTagged } from '../../../lib/readings/__tests__/corpus';
import { utilDiscoveryReading } from '../../../lib/readings/results/utils';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';

type State = CapabilityMap[Capability]['state'];

/** The map of the recorded discovery of `caseName`. */
function recorded(caseName: string): CapabilityMap {
  const reading = utilDiscoveryReading(stepTagged(caseName, 'discovery'));
  assert.ok(reading !== undefined, `${caseName}: a discovery`);
  return capabilityMap(reading);
}

/** Each capability's state in `map`. */
function states(map: CapabilityMap): Record<Capability, State> {
  const out = {} as Record<Capability, State>;
  for (const capability of CAPABILITY_NAMES) {
    out[capability] = map[capability].state;
  }
  return out;
}

/** Every capability in `state`, but those `others` name. */
function all(
  state: State,
  others: Partial<Record<Capability, State>> = {},
): Record<Capability, State> {
  const out = {} as Record<Capability, State>;
  for (const capability of CAPABILITY_NAMES) {
    out[capability] = others[capability] ?? state;
  }
  return out;
}

describe('the capability map over the recorded discoveries', () => {
  it('S/4HANA 2025 on premise: every capability served', () => {
    assert.deepEqual(
      states(recorded('system-description-s4-2025')),
      all('served'),
    );
  });

  it('ABAP cloud: every capability served', () => {
    assert.deepEqual(
      states(recorded('system-description-abap-cloud')),
      all('served'),
    );
  });

  it('7.40: what its workspaces list is served, what a listed workspace lacks is not served, the rest unknown', () => {
    assert.deepEqual(
      states(recorded('system-description-basis-740')),
      all('unknown', {
        'atc/customizing': 'served',
        'atc/runs': 'served',
        debugger: 'served',
        'docu/abap/langu': 'served',
        'oo/classes': 'served',
        'oo/interfaces': 'served',
        'runtime/traces/abaptraces': 'served',
        // Listed workspaces without the collection.
        'activation/runs': 'not-served',
        'atc/checkvariants': 'not-served',
        'atc/variants': 'not-served',
        'oo/classrun': 'not-served',
        'programs/programrun': 'not-served',
      }),
    );
  });

  it('a partial 7.51 document (one workspace, no title): every capability unknown', () => {
    assert.deepEqual(
      states(recorded('system-description-751-partial')),
      all('unknown'),
    );
  });

  it('a served capability carries the types its collection accepts', () => {
    const classes = recorded('system-description-s4-2025')['oo/classes'];
    assert.equal(classes.state, 'served');
    assert.ok(
      classes.state === 'served' &&
        classes.accepts.includes('application/vnd.sap.adt.oo.classes.v4+xml'),
    );
  });

  it('no discovery read: every capability unknown', () => {
    assert.deepEqual(states(UNKNOWN_CAPABILITIES), all('unknown'));
    assert.deepEqual(states(capabilityMap(undefined)), all('unknown'));
  });

  it("a served capability carries its templates' parameters: the documentation's query where the system lists it", () => {
    const parameters = (caseName: string) => {
      const docu = recorded(caseName)['docu/abap/langu'];
      assert.equal(docu.state, 'served', caseName);
      return docu.state === 'served' ? [...docu.parameters].sort() : [];
    };
    assert.deepEqual(parameters('system-description-s4-2025'), [
      'format',
      'language',
      'query',
      'uri',
      'version',
    ]);
    assert.deepEqual(parameters('system-description-abap-cloud'), [
      'format',
      'language',
      'query',
      'uri',
      'version',
    ]);
    assert.deepEqual(parameters('system-description-basis-740'), [
      'format',
      'language',
      'uri',
    ]);
  });

  it('a collection listed in another workspace than its own is served; one missing everywhere is not', () => {
    const map = capabilityMap({
      accepts: new Map([['/sap/bc/adt/oo/classrun', []]]),
      workspaces: new Set(['Others', 'Data Preview']),
      templates: new Map(),
    });
    assert.equal(map['oo/classrun'].state, 'served');
    assert.equal(map['datapreview/freestyle'].state, 'not-served');
    assert.equal(map['deletion/delete'].state, 'unknown');
  });

  it('a script reads every capability, served ones with their types', () => {
    const json = capabilitiesJson(recorded('system-description-basis-740'));
    assert.deepEqual(Object.keys(json), [...CAPABILITY_NAMES]);
    assert.deepEqual(json['oo/classrun'], { state: 'not-served' });
    assert.deepEqual(json['deletion/delete'], { state: 'unknown' });
    assert.deepEqual(json.debugger, {
      state: 'served',
      accepts: [],
      parameters: [],
    });
  });
});

describe('a collection listed by an absolute URL (the logon read)', () => {
  const xml = (href: string) =>
    '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom">' +
    `<app:workspace><atom:title>Data Preview</atom:title><app:collection href="${href}"/></app:workspace>` +
    '<app:workspace><app:collection href="/sap/bc/adt/packages"/></app:workspace></app:service>';

  /** The map of the discovery `body`, read on a connection to `https://example.com`; the logon asks it for no base URL. */
  async function mapOver(body: string): Promise<CapabilityMap> {
    let baseUrlAsked = 0;
    const connection: IAbapConnection = {
      ...recordingConnection(),
      async getBaseUrl() {
        baseUrlAsked += 1;
        return 'https://example.com';
      },
      async makeAdtRequest<T = unknown, D = unknown>() {
        // A recorded body is text; `T` is the caller's view of it.
        const answer: IAdtWireResponse<T, D> = {
          data: body as T,
          status: 200,
          statusText: 'OK',
          headers: {},
        };
        return answer;
      },
    };
    declareSystemKind(connection, 'onprem');
    const discovery = await readSystemDiscovery(connection);
    assert.ok(discovery !== undefined);
    assert.equal(baseUrlAsked, 0, 'no origin is matched: no base URL asked');
    return capabilityMap(discovery);
  }

  it('counts by its path under /sap/bc/adt/ (the same origin)', async () => {
    const map = await mapOver(
      xml('https://example.com/sap/bc/adt/datapreview/freestyle'),
    );
    assert.equal(map['datapreview/freestyle'].state, 'served');
  });

  it('another origin (a proxy, an approuter, a host alias) counts by its path too', async () => {
    const map = await mapOver(
      xml('https://other.example.com/sap/bc/adt/datapreview/freestyle'),
    );
    assert.equal(map['datapreview/freestyle'].state, 'served');
  });

  it('a path outside /sap/bc/adt/ is not a collection of this map', async () => {
    const map = await mapOver(
      xml('https://other.example.com/elsewhere/datapreview/freestyle'),
    );
    assert.equal(map['datapreview/freestyle'].state, 'not-served');
  });
});
