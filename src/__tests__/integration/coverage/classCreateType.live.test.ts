/**
 * Live: a class create sends the class type the system's discovery names
 * for `/sap/bc/adt/oo/classes` (`classCreatePair`). A current on-premise
 * discovery names `application/vnd.sap.adt.oo.classes.v4+xml`; a 7.40
 * discovery names none, and its classes resource takes only the unversioned
 * `application/vnd.sap.adt.oo.classes+xml` — `v4` was refused there
 * `ExceptionContentHandlerNotFound`.
 *
 * On premise, in `$TMP`: a class named free first, recorded for cleanup
 * before its create, created, its metadata read back (the class it is),
 * then deleted and read absent. Every step is a `livePrepare`, as in
 * `createLanguage.live.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  type LiveAnswer,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';

/** The answer, or the case fails naming the step and what was answered. */
function succeeded(step: string, answer: LiveAnswer): LiveAnswer {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return answer;
}

liveSuite(['onprem'], 'a class create sends the type discovery names', () => {
  const name = `ZCL_MCP_CTYPE_${randomBytes(3).toString('hex').toUpperCase()}`;
  const recorded: string[] = [];

  after(async () => {
    await deleteRecorded();
    for (const each of recorded) {
      await expectAbsent({ tool: 'GetClass', args: { class_name: each } });
    }
  });

  it('creates a class in $TMP and reads it back', async () => {
    await expectNameFree({ tool: 'GetClass', args: { class_name: name } });
    recordCreated('DeleteClass', { class_name: name });
    recorded.push(name);
    succeeded(
      `CreateClass ${name}`,
      await livePrepare('CreateClass', {
        class_name: name,
        package_name: '$TMP',
        description: 'MCP class create type',
      }),
    );
    const metadata = succeeded(
      `HandlerGet metadata ${name}`,
      await livePrepare('HandlerGet', {
        object_type: 'CLASS',
        class_name: name,
        part: 'metadata',
      }),
    );
    const payload: unknown = JSON.parse(metadata.text);
    const document =
      typeof payload === 'object' && payload !== null
        ? Reflect.get(payload, 'metadata')
        : undefined;
    assert.equal(typeof document, 'string');
    assert.ok(String(document).includes(`adtcore:name="${name}"`));
  });
});
