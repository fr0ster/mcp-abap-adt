/**
 * `workaround/adobe-form.js`, live, on premise: the stdio binaries of core
 * and compact, started from the build (`workaroundScripts.ts`), on forms of
 * the test's own in `$TMP` (`ZMCP_SFP_M_<4 hex digits>`, each made by the
 * script's own create or copy, which overwrites none, and deleted at the
 * end only where that was answered).
 *
 * Over any destination:
 * - a new form is created, read and deleted through the tools alone;
 * - a copy of a classic form is refused where the run has no RFC
 *   connection, naming the module, nothing written;
 * - a classic form of SAP's is read whole, its interface with it, by a
 *   temporary class.
 *
 * On an RFC destination (`environment.connection_type: rfc`), with the
 * config file the binary's `--init-conf` writes and ABAP4_CALL_TRANSACTION
 * allowed besides:
 * - a classic form (SAP's `FP_TEST_00`, layouts in D and E) is copied and
 *   activated, and read whole;
 * - the form tool refuses to write its layout, `CLASSIC_ADOBE_FORM`, naming
 *   the script, and the form read again is as it was;
 * - the script replaces the layout in E alone and activates: D is as it
 *   was, E holds the new text;
 * - a second copy to that name is refused, and the form is deleted.
 * Else these cases skip saying so.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member } from './ownObjects';
import {
  answered,
  type Binary,
  call,
  finished,
  NO_RFC_DESTINATION,
  ROUTE_FLAGS,
  rfcDestination,
  runOf,
  type ScriptServer,
  serverFor,
} from './workaroundScripts';

const SCRIPT = 'adobe-form';
const SOURCE = 'FP_TEST_00';
const MARK = 'Changed by the live test: ü Ж';

/** A name of the test's own, logged: a run cut off may leave the form under it. */
function ownName(): string {
  const name = `ZMCP_SFP_M_${randomBytes(2).toString('hex').toUpperCase()}`;
  console.log(`[${SCRIPT}] the test's form: ${name}`);
  return name;
}

/** The script's error in words; a run that finished fails the case. */
async function refusal(
  started: ScriptServer,
  args: Record<string, unknown>,
): Promise<string> {
  const run = await runOf(started, SCRIPT, args);
  assert.equal(member(run, 'state'), 'failed', JSON.stringify(run));
  return String(member(member(run, 'error'), 'message'));
}

/** Deletes `name` and fails where the script does not say it is gone. */
async function deleted(started: ScriptServer, name: string): Promise<void> {
  const answer = await finished(started, SCRIPT, { action: 'delete', name });
  assert.equal(member(member(answer, 'summary'), 'deleted'), true);
}

/** The classic form's layouts by language, read whole over RFC. */
async function layoutsOf(
  started: ScriptServer,
  name: string,
): Promise<Map<string, string>> {
  const answer = await finished(started, SCRIPT, { action: 'read', name });
  const { layouts } = Object(member(answer, 'data'));
  assert.ok(Array.isArray(layouts), JSON.stringify(member(answer, 'summary')));
  return new Map(
    layouts.map((each: unknown) => [
      String(member(each, 'language')),
      String(member(each, 'layout')),
    ]),
  );
}

/** The form tool's write of a layout of `name`; compact's under a lock taken and released here. */
async function toolWrite(started: ScriptServer, name: string, layout: string) {
  if (started.binary === 'core') {
    return call(started, 'UpdateAdobeForm', { adobe_form_name: name, layout });
  }
  const form = { object_type: 'ADOBE_FORM', object_name: name };
  const locked = answered(
    'lock',
    await call(started, 'HandlerWrite', { action: 'lock', ...form }),
  );
  const lock = { lock_handle: member(locked, 'lock_handle') };
  const written = await call(started, 'HandlerWrite', {
    action: 'update',
    ...form,
    ...lock,
    part: 'layout',
    layout,
  });
  const unlocked = await call(started, 'HandlerWrite', {
    action: 'unlock',
    ...form,
    ...lock,
  });
  assert.notEqual(unlocked.isError, true, unlocked.text);
  return written;
}

/** `layout` with a comment after its declaration: another document of the same form. */
function marked(layout: string): string {
  const end = layout.indexOf('?>') + '?>'.length;
  return `${layout.slice(0, end)}<!-- ${MARK} -->${layout.slice(end)}`;
}

function newFormCases(binary: Binary): void {
  let own: string | undefined;
  // Before the server's own hook, which closes it.
  after(async () => {
    if (own === undefined) return;
    const started = server();
    if (started !== undefined) await deleted(started, own);
  });
  const server = serverFor(binary, ROUTE_FLAGS.adt);

  it(`${binary}: a new form is created, read and deleted through the tools`, async () => {
    const started = server();
    if (started === undefined) return;
    const name = ownName();
    const created = await finished(started, SCRIPT, {
      action: 'create',
      kind: 'new',
      name,
      package: '$TMP',
      description: 'MCP live test',
    });
    own = name;
    assert.equal(member(member(created, 'summary'), 'kind'), 'new');
    const read = await finished(started, SCRIPT, {
      action: 'read',
      name,
      version: 'inactive',
    });
    assert.deepEqual(member(member(read, 'summary'), 'routes'), ['adt']);
    await deleted(started, name);
    own = undefined;
  });

  it(`${binary}: a copy with no RFC route names the module and writes nothing`, async () => {
    const started = server();
    if (started === undefined) return;
    const words = await refusal(started, {
      action: 'copy',
      name: ownName(),
      source: SOURCE,
      package: '$TMP',
    });
    assert.ok(words.includes('ABAP4_CALL_TRANSACTION'), words);
    assert.ok(words.endsWith('nothing was done'), words);
  });

  it(`${binary}: a classic form is read whole with its interface`, async () => {
    const started = server();
    if (started === undefined) return;
    const answer = await finished(started, SCRIPT, {
      action: 'read',
      name: SOURCE,
    });
    const summary = member(answer, 'summary');
    assert.equal(member(summary, 'unread'), undefined, JSON.stringify(summary));
    assert.equal(member(summary, 'class_deleted'), true);
    assert.deepEqual(member(summary, 'languages'), ['D', 'E']);
    const data = member(answer, 'data');
    assert.ok(String(member(data, 'document')).includes('<cls:CL_FP_CONTEXT'));
    const held = String(member(data, 'interface_document'));
    assert.ok(held.includes('<NAME>TEXTLINES</NAME>'), held);
    assert.ok(held.includes('<TYPENAME>TSFTEXT</TYPENAME>'), held);
  });
}

function classicFormCases(binary: Binary): void {
  if (!rfcDestination()) {
    it(`${binary}: a classic form's cycle`, () =>
      skipRunningTest(NO_RFC_DESTINATION));
    return;
  }
  let own: string | undefined;
  // Before the server's own hook, which closes it.
  after(async () => {
    if (own === undefined) return;
    const started = server();
    if (started !== undefined) await deleted(started, own);
  });
  const server = serverFor(binary, ROUTE_FLAGS['sql+temporary-class'], SCRIPT, {
    also: ['ABAP4_CALL_TRANSACTION'],
  });

  it(`${binary}: a classic form is copied, kept from the form tool, changed in one language, and deleted`, async () => {
    const started = server();
    if (started === undefined) return;
    const name = ownName();
    const copy = {
      action: 'copy',
      name,
      source: SOURCE,
      package: '$TMP',
      activate: true,
    };
    const copied = await finished(started, SCRIPT, copy);
    own = name;
    assert.equal(member(member(copied, 'summary'), 'kind'), 'classic');
    const before = await layoutsOf(started, name);
    assert.deepEqual([...before.keys()].sort(), ['D', 'E']);
    const changed = marked(before.get('E') ?? '');

    const written = await toolWrite(started, name, changed);
    assert.equal(written.isError, true, written.text);
    assert.ok(written.text.includes('CLASSIC_ADOBE_FORM'), written.text);
    assert.ok(written.text.includes(`workaround/${SCRIPT}.js`), written.text);
    assert.deepEqual(await layoutsOf(started, name), before);

    const updated = await finished(started, SCRIPT, {
      action: 'update',
      name,
      layouts: [{ language: 'E', layout: changed }],
      activate: true,
    });
    const summary = member(updated, 'summary');
    assert.deepEqual(member(summary, 'written'), ['E']);
    assert.deepEqual(member(summary, 'left'), ['D']);
    assert.equal(member(summary, 'class_deleted'), true);
    const later = await layoutsOf(started, name);
    assert.equal(later.get('D'), before.get('D'));
    assert.ok(later.get('E')?.includes(MARK), later.get('E')?.slice(0, 300));

    const taken = await refusal(started, copy);
    assert.ok(taken.includes('overwrites none'), taken);
    await deleted(started, name);
    own = undefined;
  });
}

liveSuite(['onprem'], 'workaround/adobe-form.js', () => {
  for (const binary of ['core', 'compact'] as const) {
    describe(`${binary}: a new form`, () => newFormCases(binary));
    describe(`${binary}: a classic form`, () => classicFormCases(binary));
  }
});
