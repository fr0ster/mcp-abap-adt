/**
 * SearchObject's `object_type` (and HandlerSystem search_object's, which hands it on): the
 * declared variant's search names (#329, spec 3.6) — a name of the release's
 * object types list (`ADT_SEARCH_TYPES_ONPREM`, `ADT_SEARCH_TYPES_CLOUD`), or
 * an ADT type code, read as the name the search reads it as: the list item
 * whose `type` it is (`TABL/DS` → `STRU`; `PROG/P`, the type of `PROG` and
 * `REPO`, → its main type `PROG`), else the main type its entry in the type
 * tables states (`ENHO/XHH` → `ENHO`). Anything else is refused naming that
 * it takes the search names, and nothing is sent.
 *
 * Each case runs the handler over a recording connection declared the
 * variant — real adt-clients code, no SAP — and reads the `objectType` of
 * the one quickSearch on the wire.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import { handleHandlerSystem } from '../../../compact-readonly-entries/src/handlers/handleHandlerSystem';
import { handleSearchObject } from '../../handlers/search/readonly/handleSearchObject';
import { handleDescribeByList } from '../../handlers/system/readonly/handleDescribeByList';
import type { ProjectionVariant } from '../../lib/adtProjections';
import { createBatchAvailability } from '../../lib/batch/availability';
import { declareSystemKind } from '../../lib/systemKind';
import {
  type RecordedRequest,
  recordingConnection,
} from '../helpers/recordingConnection';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

/** A batch the system does not serve: DescribeByList searches one by one. */
function oneByOne() {
  const notServed = createBatchAvailability();
  notServed.noteOuterStatus(404);
  return notServed;
}

/**
 * The `objectType` of the first search on the wire; `null` for none. A PROG
 * search SAP answers empty is asked once more as LDBA (`searchObjectLogicalDatabase.test.ts`): that second request is
 * the one allowed beside it.
 */
function sentObjectType(requests: readonly RecordedRequest[]): string | null {
  const [request, again] = requests;
  if (request === undefined) throw new Error('no request was sent');
  const type = new URL(request.url, 'https://system.invalid').searchParams.get(
    'objectType',
  );
  assert.ok(
    requests.length === 1 || (type === 'PROG' && requests.length === 2),
    `${requests.length} requests`,
  );
  if (again !== undefined)
    assert.equal(
      new URL(again.url, 'https://system.invalid').searchParams.get(
        'objectType',
      ),
      'LDBA',
    );
  return type;
}

/** The text of a tool's answer. */
function textOf(result: { content: readonly { text?: string }[] }): string {
  return result.content.map((part) => part.text ?? '').join('\n');
}

async function search(
  variant: ProjectionVariant,
  objectType: string | undefined,
) {
  const connection = recordingConnection();
  declareSystemKind(connection, variant);
  const result = await handleSearchObject(
    { connection },
    {
      object_name: 'Z*',
      ...(objectType === undefined ? {} : { object_type: objectType }),
    },
  );
  return { result, requests: connection.requests };
}

/** The refusal of a filter value that names no search name. */
const refusal = (value: string) =>
  `object_type "${value}" is neither a name of this system's object types list nor an ADT type code or a name standing for one: it takes the search names (e.g. CLAS, DEVC, STRU), an ADT type code (e.g. TABL/DS) or a name standing for a code (e.g. class, structure); nothing was sent`;

/** A name only the other variant's list holds, per variant. */
const OTHERS_ONLY: { readonly [V in ProjectionVariant]: string } = {
  onprem: 'TXPA',
  cloud: 'BCCH',
};

/** A name only this variant's list holds. */
const OWN_ONLY: { readonly [V in ProjectionVariant]: string } = {
  onprem: 'BCCH',
  cloud: 'TXPA',
};

for (const variant of VARIANTS) {
  describe(format('SearchObject.object_type on %s', variant), () => {
    for (const [value, wire] of [
      ['STRU', 'STRU'],
      ['stru', 'STRU'],
      ['TABL', 'TABL'],
      ['DEVC', 'DEVC'],
      ['FUNC', 'FUNC'],
      ['abap_test_cockpit', 'ABAP_TEST_COCKPIT'],
    ]) {
      it(format('a search name, %s, is sent as %s', value, wire), async () => {
        const { result, requests } = await search(variant, value);
        assert.equal(result.isError, false);
        assert.equal(sentObjectType(requests), wire);
      });
    }

    it("a name only this variant's list holds is sent", async () => {
      const own = OWN_ONLY[variant];
      const { requests } = await search(variant, own);
      assert.equal(sentObjectType(requests), own);
    });

    for (const [value, wire] of [
      // The item whose `type` the code is.
      ['CLAS/OC', 'CLAS'],
      ['DEVC/K', 'DEVC'],
      ['TABL/DS', 'STRU'],
      ['tabl/dt', 'DTAB'],
      ['FUGR/FF', 'FUNC'],
      ['PROG/I', 'INCL'],
      // Two items list it (`PROG`, `REPO`): the one that is its main type.
      ['PROG/P', 'PROG'],
      // No item lists it: the main type its entry states.
      ['ENHO/XHH', 'ENHO'],
      ['ENHO/XHB', 'ENHO'],
      ['ENHS/XSB', 'ENHS'],
      ['MSAG/NN', 'MSAG'],
    ]) {
      it(
        format('a code, %s, stands for the name %s', value, wire),
        async () => {
          const { requests } = await search(variant, value);
          assert.equal(sentObjectType(requests), wire);
        },
      );
    }

    for (const [value, wire] of [
      // The code of the name is the item's type.
      ['class', 'CLAS'],
      ['structure', 'STRU'],
      ['table', 'DTAB'],
      ['FUNCTION', 'FUNC'],
      ['function_module', 'FUNC'],
      ['functiongroup', 'FUGR'],
      ['include', 'INCL'],
      ['package', 'DEVC'],
      // Two items list the code (`PROG`, `REPO`): the one that is its main type.
      ['program', 'PROG'],
      // A name is read as its code before the list: `view` is a CDS view
      // (`DDLS/DF`), in lower or mixed case; in upper case `VIEW` is the
      // search name of the dictionary views (`VIEW/DV`; caseRule.test.ts).
      ['view', 'DDLS'],
      ['View', 'DDLS'],
      ['VIEW/DV', 'VIEW'],
    ]) {
      it(
        format('a friendly name, %s, reaches the wire as %s', value, wire),
        async () => {
          const { requests } = await search(variant, value);
          assert.equal(sentObjectType(requests), wire);
        },
      );
    }

    for (const value of ['NOPE', 'NOPE/XX', 'classes', OTHERS_ONLY[variant]]) {
      it(
        format('%s names no search name: refused, nothing sent', value),
        async () => {
          const { result, requests } = await search(variant, value);
          assert.deepStrictEqual(requests, []);
          assert.equal(result.isError, true);
          assert.ok(textOf(result).includes(refusal(value)));
        },
      );
    }

    it('no filter sends none', async () => {
      const { requests } = await search(variant, undefined);
      assert.equal(sentObjectType(requests), null);
    });

    it('HandlerSystem search_object hands its object_type on to the same boundary', async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, variant);
      await handleHandlerSystem(
        { connection },
        {
          action: 'search_object',
          object_name: 'Z*',
          object_type: 'TABL/DS',
        },
      );
      assert.equal(sentObjectType(connection.requests), 'STRU');
      const refusedConnection = recordingConnection();
      declareSystemKind(refusedConnection, variant);
      // The target's schema on this variant refuses it, before its handler.
      const refused = await handleHandlerSystem(
        { connection: refusedConnection },
        { action: 'search_object', object_name: 'Z*', object_type: 'NOPE' },
      ).then(
        () => '',
        (error: Error) => error.message,
      );
      assert.deepStrictEqual(refusedConnection.requests, []);
      assert.ok(refused.includes(refusal('NOPE')));
    });

    it('DescribeByList searches an object whose type is no search name without one', async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, variant);
      await handleDescribeByList(
        { connection, batchAvailability: oneByOne() },
        { objects: [{ name: 'ZT', type: 'NOPE' }] },
      );
      assert.equal(sentObjectType(connection.requests), null);
    });

    it('DescribeByList sends a code as the search name it stands for', async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, variant);
      await handleDescribeByList(
        { connection, batchAvailability: oneByOne() },
        { objects: [{ name: 'ZT', type: 'TABL/DT' }] },
      );
      const types = connection.requests.map((request) =>
        new URL(request.url, 'https://system.invalid').searchParams.get(
          'objectType',
        ),
      );
      assert.deepStrictEqual(types, ['DTAB']);
    });
  });
}
