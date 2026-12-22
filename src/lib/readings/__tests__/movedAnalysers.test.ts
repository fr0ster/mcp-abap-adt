import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtError } from '@mcp-abap-adt/interfaces-adt';
import {
  ADT_NO_FAILURE,
  AdtObjectErrorCodes,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  analyseCdsTestDoubles,
  analyseMessageClassMessage,
  analyseObjectProperties,
  analysePublication,
  analyseUnitTestStart,
  analyseUnsupportedStatus,
} from '../refusals/analyse';
import { unitTestRunId } from '../results/unitTest';
import { stepsOf } from './corpus';
import { assertContains } from './helpers/assertions';
import { each } from './helpers/eachTitle';

/**
 * The verdicts adt-clients applied on its own until it stopped reading answers
 * for its callers — each now a strategy a caller passes. Every one is asserted
 * both ways: what it refuses, and what it lets through.
 */
const answer = (data: string, extra: Partial<IAdtWireResponse> = {}) =>
  ({
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    ...extra,
  }) as IAdtWireResponse;

const severity = (sev: string, short = '') =>
  `<asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><SEVERITY>${sev}</SEVERITY><SHORT_TEXT>${short}</SHORT_TEXT></DATA></asx:values></asx:abap>`;

describe('analysePublication', () => {
  it('lets OK through, and silence too', () => {
    assert.equal(
      analysePublication(ADT_NO_FAILURE, answer(severity('OK', 'published'))),
      ADT_NO_FAILURE,
    );
    assert.equal(
      analysePublication(ADT_NO_FAILURE, answer('')),
      ADT_NO_FAILURE,
    );
  });
  it('refuses any other severity, quoting the short text', () => {
    const failure = analysePublication(
      ADT_NO_FAILURE,
      answer(severity('ERROR', 'no service')),
    );
    assert.notEqual(failure, ADT_NO_FAILURE);
    assertContains((failure as IAdtError).message, 'no service');
  });
});

describe('analyseCdsTestDoubles', () => {
  it('lets OK through', () => {
    assert.equal(
      analyseCdsTestDoubles(ADT_NO_FAILURE, answer(severity('OK'))),
      ADT_NO_FAILURE,
    );
  });
  it('refuses anything else, including no severity at all', () => {
    assert.notEqual(
      analyseCdsTestDoubles(
        ADT_NO_FAILURE,
        answer(severity('ERROR', 'not doubleable')),
      ),
      ADT_NO_FAILURE,
    );
    assert.notEqual(
      analyseCdsTestDoubles(ADT_NO_FAILURE, answer('')),
      ADT_NO_FAILURE,
    );
  });
});

describe('analyseMessageClassMessage', () => {
  const cls = `<mc:messageClass xmlns:mc="http://www.sap.com/adt/MessageClass" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZMSG"><mc:messages mc:msgno="001" mc:msgtext="one"/><mc:messages mc:msgno="002" mc:msgtext="two"/></mc:messageClass>`;
  it('lets a held message through', () => {
    assert.equal(
      analyseMessageClassMessage('002')(ADT_NO_FAILURE, answer(cls)),
      ADT_NO_FAILURE,
    );
  });
  it('refuses one the class does not hold, as OBJECT_NOT_FOUND', () => {
    const failure = analyseMessageClassMessage('003')(
      ADT_NO_FAILURE,
      answer(cls),
    );
    assert.notEqual(failure, ADT_NO_FAILURE);
    assert.equal(
      (failure as IAdtError).code,
      AdtObjectErrorCodes.OBJECT_NOT_FOUND,
    );
    assertContains((failure as IAdtError).message, '003');
  });
  each(it, [
    ['an empty body', ''],
    ['a body that is not XML', 'not xml'],
    [
      'another document',
      '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"/>',
    ],
  ])('refuses %s: the message is not shown to exist', (_label, body) => {
    const failure = analyseMessageClassMessage('001')(
      ADT_NO_FAILURE,
      answer(body),
    );
    assert.notEqual(failure, ADT_NO_FAILURE);
    assert.equal(
      (failure as IAdtError).code,
      AdtObjectErrorCodes.OBJECT_NOT_FOUND,
    );
    assert.equal(
      (failure as IAdtError).message,
      'Message 001: the answer is not a message class document',
    );
  });
});

describe('analyseObjectProperties', () => {
  const props =
    '<opr:objectProperties xmlns:opr="http://www.sap.com/adt/ris/objectProperties"><opr:object text="ABAP Editor" name="SE38" package="SEDT" type="TRAN/T"/><opr:property facet="APPL" name="BC"/></opr:objectProperties>';
  it('lets an object properties document holding the object through', () => {
    assert.equal(
      analyseObjectProperties(ADT_NO_FAILURE, answer(props)),
      ADT_NO_FAILURE,
    );
  });
  each(it, [
    ['an empty body', ''],
    ['a body that is not XML', 'not xml'],
    ['a sign-in page', '<html><head><title>Logon</title></head></html>'],
    [
      'a truncated document',
      '<opr:objectProperties xmlns:opr="http://www.sap.com/adt/ris/objectProperties"><opr:object name="SE38" type="TRAN/T">',
    ],
    ['two documents in one body', `${props}${props}`],
    [
      'the document without its object',
      '<opr:objectProperties xmlns:opr="http://www.sap.com/adt/ris/objectProperties"><opr:property facet="APPL" name="BC"/></opr:objectProperties>',
    ],
  ])('refuses %s as OBJECT_NOT_FOUND', (_label, body) => {
    const failure = analyseObjectProperties(ADT_NO_FAILURE, answer(body));
    assert.notEqual(failure, ADT_NO_FAILURE);
    assert.equal(
      (failure as IAdtError).code,
      AdtObjectErrorCodes.OBJECT_NOT_FOUND,
    );
    assert.equal(
      (failure as IAdtError).message,
      'The answer is not an object properties document',
    );
  });
});

describe('analyseUnitTestStart', () => {
  it('lets the recorded start through: 201, empty body, the id in Location', () => {
    const started = stepsOf('unittest-run-passing')[0];
    assert.equal(started.status, 201);
    assert.equal(analyseUnitTestStart(ADT_NO_FAILURE, started), ADT_NO_FAILURE);
  });
  it('refuses an answer carrying no run id, as CREATE_FAILED', () => {
    const failure = analyseUnitTestStart(
      ADT_NO_FAILURE,
      answer('', { status: 201 }),
    );
    assert.equal(
      (failure as IAdtError).code,
      AdtObjectErrorCodes.CREATE_FAILED,
    );
  });
});

describe('analyseUnsupportedStatus', () => {
  const notOffered = analyseUnsupportedStatus(
    [404, 405, 501],
    'scalar-function name validation',
  );
  const failed = (status: number): IAdtError => ({
    origin: 'refusal',
    message: 'x',
    response: answer('', { status }),
  });
  it('renames a listed status UNSUPPORTED_OPERATION', () => {
    const renamed = notOffered(failed(405)) as IAdtError;
    assert.equal(renamed.code, AdtObjectErrorCodes.UNSUPPORTED_OPERATION);
    assertContains(renamed.message, 'HTTP 405');
  });
  it('passes any other failure, and no failure, through as they came', () => {
    const other = failed(400);
    assert.equal(notOffered(other), other);
    assert.equal(notOffered(ADT_NO_FAILURE), ADT_NO_FAILURE);
  });
});

describe('unitTestRunId', () => {
  it('reads the id out of the recorded start, from Location', () => {
    const started = stepsOf('unittest-run-passing')[0];
    const id = unitTestRunId(started);
    assert.notEqual(id, '');
    assertContains(String(started.headers?.location), `/runs/${id}`);
  });
  it('answers empty rather than a guess when there is no id', () => {
    assert.equal(unitTestRunId(answer('', { status: 201 })), '');
  });
});
