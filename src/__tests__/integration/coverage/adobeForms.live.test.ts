/**
 * Adobe forms (`SFPF/5F`), live, on premise only: the cloud's table does not
 * list the type.
 *
 * GetAdobeForm reads the four parts of an existing, activated form with a
 * data provider and a layout that the configuration names
 * (`adobe_form_read`, case `read_adobe_form`), read only: nothing is locked,
 * written or deleted. Its active version is read; the source names the data
 * provider, the layout is an XDP and the schema an XSD.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import { type LiveAnswer, liveCall, liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member, payloadOf, succeeded } from './ownObjects';

/** The form the configuration names; `undefined` when none. */
function formName(): string | undefined {
  const name = member(
    getTestCase('adobe_form_read', 'read_adobe_form')?.params,
    'adobe_form_name',
  );
  return typeof name === 'string' && name !== '' ? name : undefined;
}

const NOT_SET =
  'adobe_form_read.test_cases[name=read_adobe_form].params.adobe_form_name is not set';

/** The text member `key` of a GetAdobeForm answer. */
function textOf(step: string, answer: LiveAnswer, key: string): string {
  const value = member(payloadOf(answer), key);
  assert.equal(typeof value, 'string', `${step}: ${answer.text}`);
  return typeof value === 'string' ? value : '';
}

liveSuite(['onprem'], 'An Adobe form, read', () => {
  it('GetAdobeForm reads its source, metadata, layout and schema', async () => {
    const name = formName();
    if (name === undefined) {
      skipRunningTest(NOT_SET);
      return;
    }
    const source = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'source',
    });
    const json = textOf(
      'source',
      succeeded('GetAdobeForm source', source),
      'source',
    );
    const provider = member(
      member(JSON.parse(json), 'generalInformation'),
      'dataprovider',
    );
    assert.ok(
      typeof provider === 'string' && provider !== '',
      `no data provider: ${json}`,
    );

    const metadata = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'metadata',
    });
    assert.ok(
      textOf(
        'metadata',
        succeeded('GetAdobeForm metadata', metadata),
        'metadata',
      ).includes('blueSource'),
      metadata.text,
    );

    const layout = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'layout',
      version: 'active',
    });
    assert.ok(
      textOf(
        'layout',
        succeeded('GetAdobeForm layout', layout),
        'layout',
      ).includes('xdp'),
      layout.text,
    );

    const schema = await liveCall('GetAdobeForm', {
      adobe_form_name: name,
      part: 'schema',
    });
    assert.ok(
      textOf(
        'schema',
        succeeded('GetAdobeForm schema', schema),
        'schema',
      ).includes('schema'),
      schema.text,
    );
  });
});
