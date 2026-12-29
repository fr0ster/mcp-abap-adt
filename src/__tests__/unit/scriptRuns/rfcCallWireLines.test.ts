/**
 * A script's `mcp.rfcCall` is an exchange of its own on the wire log
 * (`wireTrace.ts`): with `DEBUG_RFC_WIRE`, its request and its answer are
 * logged on stderr as `[WIRE <prefix>] RFC CALL …` / `RFC ANSWER …`, both
 * with one prefix — the run's conversation as `conn`, the call's own `x`,
 * the run's handle and the script's call number — the module named, the
 * parameters and outputs clipped at `DEBUG_RFC_BODY_CHARS` (`0`: the size
 * alone). With `DEBUG_CONNECTORS`, the same two lines without the bodies, as
 * `[CONN <prefix>]`. Off, nothing.
 *
 * Runs on the run harness's fake children and a fake conversation; nothing
 * leaves the process.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { IRfcConversation } from '@mcp-abap-adt/connection';
import type { FakeChild, Stand } from './runHarness';
import { stand, until } from './runHarness';

/** A conversation answering every call with `{ ECHO: 'ok' }`; `RFC_READ_TEXT` fails. */
function conversation(): IRfcConversation {
  return {
    alive: true,
    async open() {},
    async close() {},
    async call(fm) {
      if (fm === 'RFC_READ_TEXT') throw new Error('refused by SAP');
      return { ECHO: 'ok' };
    },
  };
}

function rfcStand(): Stand {
  return stand({
    rfcModules: ['STFC_CONNECTION', 'RFC_READ_TEXT'],
    rfcOpener: async () => conversation(),
  });
}

async function running(s: Stand) {
  const at = s.runner.children.length;
  const pending = s.owner.start(s.input('return 1'));
  await until(() => s.runner.children.length > at);
  const child = s.runner.children[at];
  assert.ok(child !== undefined);
  child.ready();
  const started = await pending;
  assert.ok(!('refused' in started));
  return { handle: started.handle, child };
}

async function answered(child: FakeChild, id: number): Promise<void> {
  await until(() =>
    child.sent.some(
      (message) => message.type === 'rfc-answer' && message.id === id,
    ),
  );
}

let written: string[] = [];
const SWITCHES = [
  'DEBUG_RFC_WIRE',
  'DEBUG_CONNECTORS',
  'DEBUG_RFC_BODY_CHARS',
] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  written = [];
  for (const name of SWITCHES) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
  mock.method(process.stderr, 'write', (chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  });
});
afterEach(() => {
  mock.restoreAll();
  for (const name of SWITCHES) {
    const value = saved[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function tagged(tag: 'WIRE' | 'CONN'): string[] {
  return written
    .join('')
    .split('\n')
    .filter((line) => line.startsWith(`[${tag} `) && line.includes('] RFC '));
}

function fieldsOf(line: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const pair of line
    .slice(line.indexOf(' ') + 1, line.indexOf('] '))
    .split(' ')) {
    const at = pair.indexOf('=');
    fields[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return fields;
}

function messageOf(line: string): string {
  return line.slice(line.indexOf('] ') + 2);
}

describe('mcp.rfcCall on the wire log', () => {
  it('DEBUG_RFC_WIRE: two calls of one run, each its own x, both the run’s handle and call number', async () => {
    process.env.DEBUG_RFC_WIRE = 'true';
    const s = rfcStand();
    const { handle, child } = await running(s);
    child.rfc(1, 'STFC_CONNECTION', { REQUTEXT: 'hi' });
    await answered(child, 1);
    child.rfc(2, 'STFC_CONNECTION', { REQUTEXT: 'again' });
    await answered(child, 2);
    const lines = tagged('WIRE');
    assert.equal(lines.length, 4, written.join(''));
    const [call1, answer1, call2, answer2] = lines;
    assert.ok(
      call1 !== undefined &&
        answer1 !== undefined &&
        call2 !== undefined &&
        answer2 !== undefined,
    );
    const first = fieldsOf(call1);
    const second = fieldsOf(call2);
    assert.deepEqual(fieldsOf(answer1), first);
    assert.deepEqual(fieldsOf(answer2), second);
    assert.match(first.x ?? '', /^[1-9][0-9]*$/);
    assert.notEqual(first.x, second.x);
    assert.equal(first.conn, second.conn);
    assert.equal(first.run, JSON.stringify(handle));
    assert.equal(first.run_call, '1');
    assert.equal(second.run_call, '2');
    assert.equal(
      messageOf(call1),
      'RFC CALL STFC_CONNECTION (17 chars) {"REQUTEXT":"hi"}',
    );
    assert.equal(
      messageOf(answer1),
      'RFC ANSWER STFC_CONNECTION ok (13 chars) {"ECHO":"ok"}',
    );
    child.done();
  });

  it('DEBUG_RFC_BODY_CHARS=0: the sizes alone; a failed call names the failure, not its text', async () => {
    process.env.DEBUG_RFC_WIRE = 'true';
    process.env.DEBUG_RFC_BODY_CHARS = '0';
    const s = rfcStand();
    const { child } = await running(s);
    child.rfc(1, 'RFC_READ_TEXT', { ID: 'secret-ish' });
    await answered(child, 1);
    const lines = tagged('WIRE').map(messageOf);
    assert.deepEqual(lines, [
      'RFC CALL RFC_READ_TEXT (19 chars)',
      'RFC ANSWER RFC_READ_TEXT failed rfc_call_failed',
    ]);
    assert.equal(written.join('').includes('secret-ish'), false);
    child.done();
  });

  it('DEBUG_CONNECTORS: the two lines without bodies, as [CONN]', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    const s = rfcStand();
    const { child } = await running(s);
    child.rfc(1, 'STFC_CONNECTION', { REQUTEXT: 'hi' });
    await answered(child, 1);
    const lines = tagged('CONN');
    assert.deepEqual(lines.map(messageOf), [
      'RFC CALL STFC_CONNECTION (17 chars)',
      'RFC ANSWER STFC_CONNECTION ok (13 chars)',
    ]);
    assert.equal(tagged('WIRE').length, 0);
    child.done();
  });

  it('off: nothing', async () => {
    const s = rfcStand();
    const { child } = await running(s);
    child.rfc(1, 'STFC_CONNECTION', { REQUTEXT: 'hi' });
    await answered(child, 1);
    assert.equal(written.join('').includes('RFC '), false, written.join(''));
    child.done();
  });
});
