/**
 * `GetApplicationLog`, live, on premise, read only: each committed
 * fixture (`tests/fixtures/clusters`) names a log the system never deletes —
 * one block, three blocks with short and long variables — and holds the
 * messages and their texts in E that `BAPI_APPLICATIONLOG_GETDETAIL` gave
 * for it (on premise, 2026-12-24 and 2026-12-31). The tool reads the log by its number
 * from `BALHDR` and `BALDAT`, decodes it here and fills the texts from
 * `T100`; its messages must be those, message for message, text for text.
 *
 * Compact `HandlerRead` reads the same log as `APPLICATION_LOG` through the
 * same handler.
 *
 * On premise only: the SQL read of these tables is served there; on ABAP
 * Cloud the ledger names the reason.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';
import { liveCall, liveSuite } from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

interface LogFixture {
  readonly lognumber: string;
  readonly expected: readonly Readonly<Record<string, string>>[];
  readonly texts_E: Readonly<Record<string, string>>;
}

function fixture(name: string): LogFixture {
  return JSON.parse(
    fs.readFileSync(
      path.join(
        repositoryRoot(__dirname),
        'tests',
        'fixtures',
        'clusters',
        name,
      ),
      'utf8',
    ),
  );
}

/** The answer read for `name` holds its one log, its messages and texts as the BAPI gave them. */
function readsAsBapi(name: string, raw: Parameters<typeof succeeded>[1]) {
  const f = fixture(name);
  const answer = succeeded(`GetApplicationLog ${name}`, raw);
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'unread'), undefined, answer.text.slice(0, 500));
  const logs = member(payload, 'logs');
  assert.ok(Array.isArray(logs), answer.text.slice(0, 500));
  // The fixtures were recorded on the on-premise system the suite runs on:
  // a log not returned is a selection that went wrong, never skipped.
  assert.equal(logs.length, 1, answer.text.slice(0, 500));
  const [log] = logs;
  assert.equal(member(log, 'log_number'), f.lognumber);
  const messages = member(log, 'messages');
  assert.ok(Array.isArray(messages));
  const read = messages.map((m) => {
    const variables = member(m, 'variables');
    assert.ok(Array.isArray(variables));
    return {
      MSGNUMBER: member(m, 'number'),
      TYPE: member(m, 'type'),
      ID: member(m, 'id'),
      NUMBER: member(m, 'msgno'),
      V1: variables[0],
      V2: variables[1],
      V3: variables[2],
      V4: variables[3],
    };
  });
  const byNumber = (
    a: Readonly<Record<string, unknown>>,
    b: Readonly<Record<string, unknown>>,
  ) => (String(a.MSGNUMBER) < String(b.MSGNUMBER) ? -1 : 1);
  assert.deepEqual(read, [...f.expected].sort(byNumber));
  assert.deepEqual(
    Object.fromEntries(
      messages.map((m) => [member(m, 'number'), member(m, 'text')]),
    ),
    f.texts_E,
  );
}

liveSuite(['onprem'], 'application logs read from their tables', () => {
  it('a log of one block is read as the BAPI gave it', async () => {
    const raw = await liveCall('GetApplicationLog', {
      log_number: '00000000000003982721',
      language: 'E',
    });
    readsAsBapi('APPLICATION_LOG_00000000000003982721.json', raw);
  });

  it('a log of three blocks, short and long variables, is read as the BAPI gave it', async () => {
    const raw = await liveCall('GetApplicationLog', {
      log_number: '7697093',
      language: 'E',
    });
    readsAsBapi('BALDAT_00000000000007697093.json', raw);
  });

  it('compact HandlerRead APPLICATION_LOG reads the log as the BAPI gave it', async () => {
    const raw = await liveCall('HandlerRead', {
      part: 'source',
      object_type: 'APPLICATION_LOG',
      object_name: '00000000000003982721',
      log_language: 'E',
    });
    readsAsBapi('APPLICATION_LOG_00000000000003982721.json', raw);
  });

  it('messages false answers the header alone', async () => {
    const raw = await liveCall('GetApplicationLog', {
      log_number: '00000000000003982721',
      messages: false,
    });
    const answer = succeeded('GetApplicationLog headers', raw);
    const logs = member(payloadOf(answer), 'logs');
    assert.ok(Array.isArray(logs), answer.text.slice(0, 500));
    assert.equal(logs.length, 1);
    assert.equal(member(logs[0], 'messages'), undefined);
    assert.equal(member(member(logs[0], 'counts'), 'all'), 3);
  });
});
