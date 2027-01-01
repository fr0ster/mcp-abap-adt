/**
 * The where-used list of one message (S1): a message class type (`MSAG/N`,
 * `message class`) with a name `CLASS|NUMBER` — or, in HandlerSearch, the
 * number with its class in `parent_name` — names one message, not a class:
 * it is read as the message (`MSAG/NN`), the same requests and the same
 * answer, never a class of the name `CLASS|NUMBER` with an empty list.
 *
 * Over a recording connection: real adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleHandlerSearch } from '../../../../compact-readonly-entries/src/handlers/handleHandlerSearch';
import { handleGetWhereUsed } from '../../../handlers/system/readonly/handleGetWhereUsed';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../lib/batch/availability';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  type RecordedRequest,
  recordingConnection,
} from '../../helpers/recordingConnection';

function noBatch() {
  const availability = createBatchAvailability();
  availability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return availability;
}

/** What each request sent: its method, address and body. */
const sent = (requests: readonly RecordedRequest[]) =>
  requests.map(({ method, url, data }) => ({ method, url, data }));

/** The requests GetWhereUsed sends for `args`. */
async function sentBy(args: Parameters<typeof handleGetWhereUsed>[1]) {
  const connection = recordingConnection();
  declareSystemKind(connection, 'onprem');
  await handleGetWhereUsed(
    { connection, logger: undefined, batchAvailability: noBatch() },
    args,
  );
  return sent(connection.requests);
}

const MESSAGE = { object_type: 'MSAG/NN', object_name: 'ZMSG|752' };

describe('a message class type with a message number reads the message', () => {
  it('sends a request at all', async () => {
    assert.notDeepStrictEqual(await sentBy(MESSAGE), []);
  });

  for (const type of ['MSAG/N', 'msag/n', 'MESSAGE', 'message']) {
    it(`GetWhereUsed ${type} 'ZMSG|752' sends what MSAG/NN sends`, async () => {
      assert.deepStrictEqual(
        await sentBy({ object_type: type, object_name: 'ZMSG|752' }),
        await sentBy(MESSAGE),
      );
    });
  }

  it('GetWhereUsed objects: an MSAG/N item with a number is read as the message', async () => {
    assert.deepStrictEqual(
      await sentBy({
        objects: [{ object_type: 'MSAG/N', object_name: 'ZMSG|752' }],
      }),
      await sentBy({ objects: [MESSAGE] }),
    );
  });

  it('a message class by its name alone stays the class', async () => {
    assert.notDeepStrictEqual(
      await sentBy({ object_type: 'MSAG/N', object_name: 'ZMSG' }),
      await sentBy({ object_type: 'MSAG/NN', object_name: 'ZMSG' }),
    );
  });

  it('HandlerSearch where_used MSAG/N with parent_name sends what MSAG/NN sends', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    await handleHandlerSearch(
      { connection, batchAvailability: noBatch() },
      {
        action: 'where_used',
        object_type: 'MSAG/N',
        object_name: '752',
        parent_name: 'ZMSG',
      },
    );
    assert.deepStrictEqual(sent(connection.requests), await sentBy(MESSAGE));
  });
});

describe('TABL alone reads as a table', () => {
  for (const type of ['TABL', 'tabl']) {
    it(`GetWhereUsed ${type} sends what TABL/DT sends`, async () => {
      const asTable = await sentBy({
        object_type: 'TABL/DT',
        object_name: 'ZTAB',
      });
      assert.notDeepStrictEqual(asTable, []);
      assert.deepStrictEqual(
        await sentBy({ object_type: type, object_name: 'ZTAB' }),
        asTable,
      );
    });
  }
});
