let toClient: unknown;

import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import { handleActivateObject } from '../../handlers/common/low/handleActivateObject';
import * as clients from '../../lib/clients';
import { RUNS_SERVED } from '../helpers/capabilities';
import { stateSystemKind } from '../helpers/systemKind';

{
  // A function module's metadata names the group the cases give (#2).
  const metadata =
    '<?xml version="1.0" encoding="utf-8"?><fmodule:abapFunctionModule adtcore:name="Z_AC_FM01" xmlns:fmodule="http://www.sap.com/adt/functions/fmodules" xmlns:adtcore="http://www.sap.com/adt/core">' +
    '<adtcore:containerRef adtcore:type="FUGR/F" adtcore:name="ZAC_FGR01"/></fmodule:abapFunctionModule>';
  const client = () => ({
    getFunctionModule: () => ({
      readMetadata: () =>
        Promise.resolve({
          ok: true,
          getResult: () => ({
            value: { value: metadata, raw: metadata, status: 200 },
          }),
        }),
    }),
    getUtils: () => ({
      // The repository search names a function module's group.
      search: () =>
        Promise.resolve({
          ok: true,
          getResult: () => ({
            value: [
              {
                name: 'Z_AC_FM01',
                type: 'FUGR/FF',
                uri: '/sap/bc/adt/functions/groups/zac_fgr01/fmodules/z_ac_fm01',
                description: '',
              },
            ],
          }),
        }),
      // The discovery a group activation reads first: runs are offered.
      discovery: () =>
        Promise.resolve({
          ok: true,
          getResult: () => ({
            value: new Set(['/sap/bc/adt/activation/runs']),
          }),
        }),
      activateObjectsGroup: (objects: unknown) => {
        toClient = objects;
        return Promise.resolve({
          ok: true,
          getResult: () => ({ value: 'RUN42' }),
        });
      },
    }),
  });
  // The declared variant the boundary checks a type argument against.
  stateSystemKind('onprem');
  mock.method(clients, 'createAdtClient', client);
  // An on-premise group activation is the on-premise client's.
  mock.method(clients, 'createOnPremAdtClient', client);
}

/**
 * What reaches the client for an object the caller names: its type, name and
 * parent. No uri is taken from the caller: the library builds the address
 * from them (fr0ster/mcp-abap-adt#500).
 */
const context = {
  connection: {},
  logger: undefined,
  capabilities: RUNS_SERVED,
} as never;

describe('ActivateObjectLow and the objects it was given', () => {
  beforeEach(() => {
    toClient = undefined;
  });

  it('carries a parentName through to the client', async () => {
    await handleActivateObject(context, {
      objects: [
        { name: 'Z_AC_FM01', type: 'FUGR/FF', parentName: 'ZAC_FGR01' },
      ],
    } as never);

    assert.deepStrictEqual(toClient, [
      { name: 'Z_AC_FM01', type: 'FUGR/FF', parentName: 'ZAC_FGR01' },
    ]);
  });

  it('names an object of its own by its type and name alone', async () => {
    await handleActivateObject(context, {
      objects: [
        { name: 'ZCL_A', type: 'CLAS/OC' },
        { name: 'ZCL_B', type: 'CLAS/OC' },
      ],
    } as never);

    assert.deepStrictEqual(toClient, [
      { name: 'ZCL_A', type: 'CLAS/OC' },
      { name: 'ZCL_B', type: 'CLAS/OC' },
    ]);
  });

  /**
   * A function module's reference names its group (`IAdtCodedReference`,
   * adt-clients 39): without `parentName` the group SAP's repository search names is its
   * parent.
   */
  it('activates a function module without its group under the group the search names', async () => {
    const result = await handleActivateObject(context, {
      objects: [
        { name: 'Z_AC_FM01', type: 'FUGR/FF' },
        { name: 'ZCL_B', type: 'CLAS/OC' },
      ],
    } as never);

    // What reaches the client: the module under the searched group (the run's
    // status read after it is not this fake's).
    assert.ok(result !== undefined);
    assert.deepStrictEqual(
      (toClient as { name: string; parentName?: string }[]).map((o) => [
        o.name,
        o.parentName,
      ]),
      [
        ['Z_AC_FM01', 'ZAC_FGR01'],
        ['ZCL_B', undefined],
      ],
    );
  });

  /** The name still goes up, as it always did. */
  it('upper-cases the name on the way', async () => {
    await handleActivateObject(context, {
      objects: [
        {
          name: 'z_ac_fm01',
          type: 'FUGR/FF',
          parentName: 'ZAC_FGR01',
        },
        { name: 'zcl_b', type: 'CLAS/OC' },
      ],
    } as never);

    assert.deepStrictEqual(
      (toClient as { name: string }[]).map((o) => o.name),
      ['Z_AC_FM01', 'ZCL_B'],
    );
  });
});
