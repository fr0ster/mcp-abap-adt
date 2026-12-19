/**
 * `HandlerRepository`, live, on both systems, read only: each action beside
 * its core tool with the same arguments, the two answers the same. The
 * objects are the shared ones (`shared_dependencies`, and the structure and
 * the include the configuration names), and the transaction `SE80`, which
 * every system has. What is read is asserted on the compact answer, so two
 * empty answers do not pass as equal.
 *
 * The inactive objects are every user's and may change between two reads:
 * the compact read stands between two core reads and is compared with both.
 *
 * Nothing is created, changed or deleted.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getSharedDependenciesConfig,
  getTestCase,
} from '../helpers/configHelpers';
import {
  type LiveAnswer,
  liveCall,
  livePrepare,
  liveSuite,
  throughServer,
} from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

/** A name the configuration states, in upper case. */
function named(value: unknown, what: string): string {
  if (typeof value !== 'string' || value === '') {
    throw new Error(`the test config names no ${what}`);
  }
  return value.toUpperCase();
}

/** The shared package the configuration names. */
const sharedPackage = (): string =>
  named(member(getSharedDependenciesConfig(), 'package'), 'shared package');

/** `param` of the configuration's case `name` under `section`. */
const configured = (section: string, name: string, param: string): string =>
  named(
    member(getTestCase(section, name)?.params, param),
    `${section}.${name}.${param}`,
  );

/** Both succeeded with the same text; answers it. */
function same(action: string, compact: LiveAnswer, core: LiveAnswer): string {
  succeeded(`${action} on core`, core);
  const { text } = succeeded(`HandlerRepository ${action}`, compact);
  assert.equal(text, core.text);
  return text;
}

/** The text names `name`. */
const names = (text: string, name: string): void =>
  assert.ok(text.toUpperCase().includes(name), `${name} is not in: ${text}`);

liveSuite(['onprem', 'cloud'], 'HandlerRepository answers as core', () => {
  it('inactive_objects answers what GetInactiveObjects answers', async () => {
    const before = await livePrepare('GetInactiveObjects', {});
    const read = await liveCall('HandlerRepository', {
      action: 'inactive_objects',
    });
    const after = await livePrepare('GetInactiveObjects', {});
    const rowsOf = (step: string, answer: LiveAnswer) => {
      const [count, header, ...rows] = succeeded(step, answer).text.split('\n');
      assert.equal(count, `# count ${rows.length}`, answer.text);
      assert.equal(header, 'type\tname\tparent', answer.text);
      return rows;
    };
    const first = rowsOf('GetInactiveObjects', before);
    const rows = rowsOf('HandlerRepository inactive_objects', read);
    const last = rowsOf('GetInactiveObjects again', after);
    // What stayed inactive throughout is in it, and nothing neither core read has.
    assert.deepEqual(
      first.filter((row) => last.includes(row) && !rows.includes(row)),
      [],
    );
    assert.deepEqual(
      rows.filter((row) => !first.includes(row) && !last.includes(row)),
      [],
    );
  });

  it('transaction answers what GetTransaction answers', async () => {
    const read = await liveCall('HandlerRepository', {
      action: 'transaction',
      transaction_name: 'SE80',
    });
    const core = await livePrepare('GetTransaction', {
      transaction_name: 'SE80',
    });
    names(same('transaction', read, core), '# TRANSACTION SE80');
  });

  it('adt_types answers what GetAdtTypes answers', async () => {
    const read = await liveCall('HandlerRepository', { action: 'adt_types' });
    const core = await livePrepare('GetAdtTypes', {});
    names(same('adt_types', read, core), '\nCLAS\t');
  });

  it('describe answers what DescribeByList answers', async () => {
    const objects = [
      { name: 'ZCL_MCP_SHARED_CLS', type: 'class' },
      { name: 'ZMCP_SHR_RTABL' },
      { name: sharedPackage(), type: 'package' },
    ];
    const read = await liveCall('HandlerRepository', {
      action: 'describe',
      objects,
    });
    const core = await livePrepare('DescribeByList', { objects });
    const text = same('describe', read, core);
    for (const { name } of objects) names(text, name);
  });

  it('object_list answers what GetObjectsList answers, for one parent and for several', async () => {
    const include = configured(
      'read_function_include_readonly',
      'read_top_include',
      'include_name',
    );
    const read = await liveCall('HandlerRepository', {
      action: 'object_list',
      parent_type: 'FUGR/F',
      parent_name: 'ZMCP_SHR_FGRP',
    });
    const core = await livePrepare('GetObjectsList', {
      parent_type: 'FUGR/F',
      parent_name: 'ZMCP_SHR_FGRP',
      parent_tech_name: 'ZMCP_SHR_FGRP',
    });
    names(same('object_list', read, core), include);
    const objects = [
      { parent_type: 'FUGR/F', parent_name: 'ZMCP_SHR_FGRP' },
      { parent_type: 'class', parent_name: 'ZCL_MCP_SHARED_CLS' },
    ];
    const several = await liveCall('HandlerRepository', {
      action: 'object_list',
      objects,
    });
    const text = same(
      'object_list of several',
      several,
      await livePrepare('GetObjectsList', { objects }),
    );
    names(text, include);
    names(text, 'ZCL_MCP_SHARED_CLS');
  });

  it('include_tree answers what GetIncludesList answers', async () => {
    const asked = { object_type: 'FUGR/F', object_name: 'ZMCP_SHR_FGRP' };
    const read = await liveCall('HandlerRepository', {
      action: 'include_tree',
      object_type: 'FUGR/F',
      object_name: 'ZMCP_SHR_FGRP',
    });
    const text = same(
      'include_tree',
      read,
      await livePrepare('GetIncludesList', asked),
    );
    names(
      text,
      configured(
        'read_function_include_readonly',
        'read_top_include',
        'include_name',
      ),
    );
  });

  it('structures answers what GetStructuresList answers', async () => {
    const param = (name: string) =>
      configured(
        'get_structures_list_readonly',
        'list_embedded_structures',
        name,
      );
    const read = await liveCall('HandlerRepository', {
      action: 'structures',
      structure_name: param('structure_name'),
    });
    const core = await livePrepare('GetStructuresList', {
      structure_name: param('structure_name'),
    });
    const text = same('structures', read, core);
    names(text, param('expected_include'));
    names(text, param('expected_append'));
  });

  // The lookup answers a JSON item, which the server's registration serialises.
  describe('through the server', () => {
    throughServer();

    it('type_info answers what GetTypeInfo answers', async () => {
      const entries = member(getSharedDependenciesConfig(), 'data_elements');
      const type = named(
        member(Array.isArray(entries) ? entries[0] : undefined, 'name'),
        'shared data element',
      );
      const read = await liveCall('HandlerRepository', {
        action: 'type_info',
        type_name: type,
      });
      const core = await livePrepare('GetTypeInfo', { type_name: type });
      const text = same('type_info', read, core);
      names(text, type);
      names(text, 'DATA_ELEMENT');
      assert.ok(payloadOf(read), text);
    });
  });
});
