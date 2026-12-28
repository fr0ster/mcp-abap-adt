/**
 * What the facts reducer refuses (review of #326): a document that is not
 * well-formed XML, an R7 answer that is not SAP's fixed text, an R12 answer
 * that is not a text body, a T100 number that is not three digits, a git
 * host's status outside R11, and an `appLogKey` left encoded.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ABAPGIT_ERROR_MESSAGES } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  abapGitModifiedObjects,
  abapGitRepoRunStates,
  abapGitStaging,
} from '../results/abapGit';
import { abapGitErrorFacts, abapGitFacts } from '../results/abapGitFacts';
import {
  answer,
  CANARIES,
  cloudRepos,
  exception,
  externalRepo,
  modifiedObjects,
  objectResults,
  staging,
} from './abapGitDocuments';
import { assertEqual, assertThrows } from './helpers/assertions';
import { each } from './helpers/eachTitle';

const UNREADABLE = ABAPGIT_ERROR_MESSAGES.unreadableAnswer;
const HTML = `<html><body>Sign in ${CANARIES.user} ${CANARIES.token}</body></html>`;
const OBJECT = { page: HTML, token: CANARIES.token };

const withData = (data: unknown, headers: Record<string, string> = {}) =>
  ({ ...answer(''), data, headers }) as IAdtWireResponse;

/** The document with its first closing tag of `name` misspelled. */
function mismatched(document: string, name: string): string {
  const close = `</${name}>`;
  const at = document.indexOf(close);
  if (at < 0) throw new Error(`no ${close}`);
  return `${document.slice(0, at)}</${name}X>${document.slice(at + close.length)}`;
}

describe('a document that is not well-formed XML is unreadable', () => {
  each(it, [
    [
      'R1 reposFacts',
      () =>
        abapGitFacts.reposFacts(
          answer(mismatched(cloudRepos('E', 'L1'), 'abapgitrepo:url')),
        ),
    ],
    [
      'R1 run states',
      () =>
        abapGitRepoRunStates(
          answer(mismatched(cloudRepos('E', 'L1'), 'abapgitrepo:url')),
        ),
    ],
    [
      'R2/R4/R8 objects',
      () =>
        abapGitFacts.runLog(
          answer(mismatched(objectResults, 'abapObjects:name')),
        ),
    ],
    [
      'R6 modified objects',
      () =>
        abapGitModifiedObjects(
          answer(
            mismatched(
              modifiedObjects,
              'agitpullmodifiedobjects:overwriteObjects',
            ),
          ),
        ),
    ],
    [
      'R9 staging',
      () =>
        abapGitStaging(
          answer(mismatched(staging, 'abapgitstaging:unstaged_objects')),
        ),
    ],
    [
      'R13 external repo',
      () =>
        abapGitFacts.externalRepoFacts(
          answer(mismatched(externalRepo('sha1'), 'abapgitexternalrepo:name')),
        ),
    ],
    [
      'R13 external repo, the sha form with folder logic',
      () =>
        abapGitFacts.externalRepoFacts(
          answer(
            mismatched(
              externalRepo('sha', { folderLogic: true }),
              'abapgitexternalrepo:name',
            ),
          ),
        ),
    ],
  ])('%s', (_name, read) => {
    assertThrows(read, UNREADABLE);
  });

  it('an exception document that is not well-formed yields the status alone', () => {
    assertEqual(
      abapGitErrorFacts(answer(mismatched(exception(), 'message'), 500)),
      {
        status: 500,
        messageClass: undefined,
        messageNumber: undefined,
        gitHttpStatus: undefined,
      },
    );
  });
});

describe('R7 status: SAP’s fixed text and nothing else', () => {
  it('reads DEMO STATUS', () => {
    assertEqual(abapGitFacts.status(answer('DEMO STATUS')), {
      status: 200,
      facts: { text: 'DEMO STATUS' },
    });
  });

  each(it, [
    ['an HTML page', HTML],
    ['an object', OBJECT],
    ['another text', `STATUS ${CANARIES.token}`],
  ])('%s is unreadable', (_name, data) => {
    assertThrows(() => abapGitFacts.status(withData(data)), UNREADABLE);
  });
});

describe('R12 file: a text body', () => {
  const args = { filename: 'zcl_demo.clas.abap', version: 'remote' } as const;

  each(it, [
    'text/plain',
    'TEXT/PLAIN',
    'text/plain;charset=utf-8',
    'text/plain ; charset=utf-8',
  ])('reads a %s body', (type) => {
    assert.equal(
      abapGitFacts.file(withData('x', { 'Content-Type': type }), args).facts
        .content,
      'x',
    );
  });

  it('reads a text/plain body', () => {
    assert.equal(
      abapGitFacts.file(
        withData('CLASS zcl_demo.', {
          'content-type': 'text/plain; charset=utf-8',
        }),
        args,
      ).facts.content,
      'CLASS zcl_demo.',
    );
  });

  each(it, [
    [
      'an HTML page',
      withData(HTML, { 'content-type': 'text/html; charset=utf-8' }),
    ],
    ['an object', withData(OBJECT)],
    ['a number', withData(42)],
    ['text/plain+xml', withData('x', { 'content-type': 'text/plain+xml' })],
    ['text/plainx', withData('x', { 'content-type': 'text/plainx' })],
    [
      'an array-valued Content-Type',
      {
        ...withData('x'),
        headers: { 'content-type': ['text/html'] },
      } as unknown as IAdtWireResponse,
    ],
  ])('%s is unreadable', (_name, wire) => {
    assertThrows(() => abapGitFacts.file(wire, args), UNREADABLE);
  });
});

describe('abapGitErrorFacts: the T100 number and the git host', () => {
  /** An exception document whose T100 number is `number`. */
  const numbered = (number: string) =>
    exception().replace(
      '<entry key="T100KEY-NO">017</entry>',
      `<entry key="T100KEY-NO">${number}</entry>`,
    );

  each(it, ['17', '0170', '01a', ' 17', ''])(
    'a T100 number %j is not three digits: absent',
    (number) => {
      assert.equal(
        abapGitErrorFacts(answer(numbered(number), 500)).messageNumber,
        undefined,
      );
    },
  );

  it('three digits are kept as SAP writes them', () => {
    assert.equal(
      abapGitErrorFacts(answer(numbered('007'), 500)).messageNumber,
      '007',
    );
  });

  it('the git host’s status is read for R11 only', () => {
    const wire = answer(exception({ httpStatus: '401' }), 500);
    assert.equal(abapGitErrorFacts(wire, 'checked').gitHttpStatus, 401);
    assert.equal(abapGitErrorFacts(wire, 'staging').gitHttpStatus, undefined);
    assert.equal(abapGitErrorFacts(wire).gitHttpStatus, undefined);
  });
});

describe('appLogKey: decoded from the log link once', () => {
  const repos = (id: string) =>
    cloudRepos('E', 'L1').replace(
      '/sap/bc/adt/abapgit/repos/000001/log/L1',
      `/sap/bc/adt/abapgit/repos/000001/log/${id}`,
    );

  it('an encoded segment is decoded: A%2FB is A/B', () => {
    assert.equal(
      abapGitRepoRunStates(answer(repos('A%2FB')))[0]?.appLogKey,
      'A/B',
    );
  });

  each(it, ['%2E%2E', '.', '%E0%A4%A', ''])(
    'a segment %j that decodes to nothing usable yields none',
    (id) => {
      assert.equal(
        abapGitRepoRunStates(answer(repos(id)))[0]?.appLogKey,
        undefined,
      );
    },
  );
});
