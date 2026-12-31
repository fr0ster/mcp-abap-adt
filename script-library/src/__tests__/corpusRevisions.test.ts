/**
 * The corpus over an include that changes while it runs, in each set: two
 * reports include one include, and SAP answers it in a new revision after
 * its first read. Each report's units and the code outside them come from
 * the one revision its units were read from.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, SAP played by a
 * connection in this process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type Answer,
  PartsConnection,
  type Traced,
} from '../../../src/__tests__/helpers/sourcePartsWorld';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { FixtureServer } from './fixtures/analysisCorpus';
import { codeOf, objectOf, SETS } from './parallelFixture';
import { runScript, summaryOf } from './quickjsRun';

const PROGRAMS = '/sap/bc/adt/programs/programs/';
const SHARED = '/sap/bc/adt/programs/includes/zshared/source/main';
const REL = 'http://www.sap.com/adt/relations/source';

/** The include's revisions: a declaration added before the FORM. */
const REVISIONS = [
  ['* shared', 'FORM f.', '  WRITE 1.', 'ENDFORM.'],
  ['* shared', 'DATA gv_new TYPE i.', 'FORM f.', '  WRITE 1.', 'ENDFORM.'],
] as const;

/** Two reports over ZSHARED; ZSHARED is answered in its second revision after its first read. */
function changingInclude(): PartsConnection {
  let reads = 0;
  const link = (href: string) =>
    `<atom:link rel="${REL}/definitionIdentifier" href="${href}"/>`;
  const respond = ({ method, url }: Traced): Answer | undefined => {
    const path = url.split('?')[0] ?? '';
    if (method === 'GET' && path === SHARED) {
      const revision = reads === 0 ? 0 : 1;
      reads += 1;
      return {
        status: 200,
        data: REVISIONS[revision].join('\n'),
        headers: { 'content-type': 'text/plain', etag: `revision-${revision}` },
      };
    }
    for (const name of ['ZRA', 'ZRB']) {
      const main = `${PROGRAMS}${name.toLowerCase()}`;
      if (path === `${main}/objectstructure`) {
        const form = `<abapsource:objectStructureElement adtcore:name="F" adtcore:type="PROG/PU">${link(`${SHARED}#type=PROG%2FPU;name=F`)}</abapsource:objectStructureElement>`;
        const include = `<abapsource:objectStructureElement adtcore:name="ZSHARED" adtcore:type="PROG/I">${link(SHARED)}</abapsource:objectStructureElement>`;
        return {
          status: 200,
          data: `<abapsource:objectStructureElement xml:base="${main}/source/main" adtcore:name="${name}" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:atom="http://www.w3.org/2005/Atom">${link(`${main}/source/main`)}${form}${include}</abapsource:objectStructureElement>`,
        };
      }
      if (path === main)
        return {
          status: 200,
          data: `<program:abapProgram adtcore:name="${name}" adtcore:type="PROG/P" xmlns:program="http://www.sap.com/adt/programs/programs" xmlns:adtcore="http://www.sap.com/adt/core"/>`,
        };
      if (method === 'GET' && path === `${main}/source/main`)
        return {
          status: 200,
          data: [`REPORT ${name.toLowerCase()}.`, 'INCLUDE zshared.'].join(
            '\n',
          ),
          headers: { 'content-type': 'text/plain', etag: `etag-${name}` },
        };
    }
    return undefined;
  };
  const connection = new PartsConnection((request) => {
    if (request.url === '/sap/bc/adt/communication/batch')
      return { status: 202 };
    const answer = respond(request);
    if (answer !== undefined) return answer;
    throw new Error(`no answer for ${request.method} ${request.url}`);
  });
  declareSystemKind(connection, 'onprem');
  return connection;
}

/** The code each unit of `program` stores from ZSHARED, by its numbered lines. */
function sharedLines(
  server: FixtureServer,
  program: string,
): readonly string[] {
  const lines: string[] = [];
  for (const { description, text } of server.resources.values()) {
    if (!String(description).startsWith(`PROG ${program} / `)) continue;
    if (String(description).includes(' / object ')) continue;
    let include = '';
    for (const line of text.split('\n')) {
      if (line.startsWith('## ')) include = line.slice(3);
      else if (include === 'ZSHARED') lines.push(line);
    }
  }
  return lines.sort();
}

for (const set of SETS) {
  describe(`analysis/${set}: an include that changes during the run`, () => {
    it('each report holds its units and the code outside them from one revision', async () => {
      const server = new FixtureServer(changingInclude());
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'corpus'),
          {
            objects: [
              { type: 'PROG', name: 'ZRA' },
              { type: 'PROG', name: 'ZRB' },
            ],
          },
          server,
          1,
        ),
      );
      assert.equal(answer.objects, 2, JSON.stringify(answer));
      assert.equal(answer.objects_unread, 0);
      assert.deepEqual(sharedLines(server, 'ZRA'), [
        '1: * shared',
        '2: FORM f.',
        '3:   WRITE 1.',
        '4: ENDFORM.',
      ]);
      assert.deepEqual(sharedLines(server, 'ZRB'), [
        '1: * shared',
        '2: DATA gv_new TYPE i.',
        '3: FORM f.',
        '4:   WRITE 1.',
        '5: ENDFORM.',
      ]);
    });
  });
}
