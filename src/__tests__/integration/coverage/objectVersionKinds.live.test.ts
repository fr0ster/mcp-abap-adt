/**
 * The version tools' kinds added on 2026-12-14, live, read only: the
 * transformation, the access control, the service definition and the
 * enhancement (a source code plugin, `ENHO/XHH`) on both systems; the
 * include, the function group and the service binding on premise (the
 * on-premise table alone lists their versions) — each on an object the
 * configuration names (`object_versions_read`, case `read_version_kinds`).
 * A data element and a domain (adt-clients 49.3.0), on premise: their
 * versions listed, the list saying that SAP refuses their content, and a
 * version's source and a diff refused naming the guide;
 * a kind whose name is not set is skipped, naming the parameter. Each lists
 * its versions, reads the newest and compares the oldest with it.
 *
 * A class enhancement (`ENHO/XH`, `class_enhancement_name`) has no feed of
 * its own: on premise the listing answers the version lists of its two
 * includes (`…E`, `…EIMP`), each labelled, and a version of each is read
 * as an include; on ABAP cloud it answers an error naming the subtype and
 * the two includes.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import { type LiveAnswer, liveCall, liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member, payloadOf, succeeded } from './ownObjects';

/** The configured name of `param`; `undefined` when it is not set. */
function nameOf(param: string): string | undefined {
  const name = member(
    getTestCase('object_versions_read', 'read_version_kinds')?.params,
    param,
  );
  return typeof name === 'string' && name !== '' ? name : undefined;
}

const notSet = (param: string): string =>
  `object_versions_read.test_cases[name=read_version_kinds].params.${param} is not set`;

/** The versions a list answered (detail full): each one's number, and no address, newest first. */
function versionIds(answer: LiveAnswer): string[] {
  const versions = member(payloadOf(answer), 'versions');
  if (!Array.isArray(versions) || versions.length === 0) {
    throw new Error(`no versions: ${answer.text}`);
  }
  assert.ok(!answer.text.includes('/sap/bc/adt'), answer.text);
  return versions.map((version) => {
    const id = member(version, 'versionId');
    if (typeof id !== 'string' || id === '') {
      throw new Error(`a version without versionId: ${answer.text}`);
    }
    return id;
  });
}

/** The newest and the oldest of a listing's versions. */
function newestAndOldest(answer: LiveAnswer): { to: string; from: string } {
  const ids = versionIds(answer);
  return { to: ids[0] ?? '', from: ids[ids.length - 1] ?? '' };
}

/** The source a version read answered: present and not empty. */
function readSome(step: string, answer: LiveAnswer): void {
  const source = member(payloadOf(succeeded(step, answer)), 'source');
  assert.ok(typeof source === 'string' && source !== '', answer.text);
}

liveSuite(['onprem', 'cloud'], 'The version kinds added on 2026-12-14', () => {
  it('a transformation: its versions, one version, two compared', async () => {
    const name = nameOf('transformation_name');
    if (name === undefined) {
      skipRunningTest(notSet('transformation_name'));
      return;
    }
    const listed = await liveCall('GetObjectVersions', {
      object_type: 'transformation',
      object_name: name,
      detail: 'full',
    });
    const { to, from } = newestAndOldest(
      succeeded('GetObjectVersions transformation', listed),
    );
    const read = await liveCall('GetObjectVersionSource', {
      object_type: 'transformation',
      object_name: name,
      version_id: to,
    });
    readSome('GetObjectVersionSource transformation', read);
    const diff = await liveCall('GetObjectVersionDiff', {
      object_type: 'transformation',
      object_name: name,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('GetObjectVersionDiff transformation', diff);
  });

  it('an access control: its versions, one version, two compared', async () => {
    const name = nameOf('access_control_name');
    if (name === undefined) {
      skipRunningTest(notSet('access_control_name'));
      return;
    }
    const listed = await liveCall('GetObjectVersions', {
      object_type: 'access_control',
      object_name: name,
      detail: 'full',
    });
    const { to, from } = newestAndOldest(
      succeeded('GetObjectVersions access_control', listed),
    );
    const read = await liveCall('GetObjectVersionSource', {
      object_type: 'access_control',
      object_name: name,
      version_id: to,
    });
    readSome('GetObjectVersionSource access_control', read);
    const diff = await liveCall('GetObjectVersionDiff', {
      object_type: 'access_control',
      object_name: name,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('GetObjectVersionDiff access_control', diff);
  });

  it('a service definition: its versions, one version, two compared', async () => {
    const name = nameOf('service_definition_name');
    if (name === undefined) {
      skipRunningTest(notSet('service_definition_name'));
      return;
    }
    const listed = await liveCall('GetObjectVersions', {
      object_type: 'service_definition',
      object_name: name,
      detail: 'full',
    });
    const { to, from } = newestAndOldest(
      succeeded('GetObjectVersions service_definition', listed),
    );
    const read = await liveCall('GetObjectVersionSource', {
      object_type: 'service_definition',
      object_name: name,
      version_id: to,
    });
    readSome('GetObjectVersionSource service_definition', read);
    const diff = await liveCall('GetObjectVersionDiff', {
      object_type: 'service_definition',
      object_name: name,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('GetObjectVersionDiff service_definition', diff);
  });

  it('a source code plugin: its versions, one version, two compared', async () => {
    const name = nameOf('enhancement_name');
    if (name === undefined) {
      skipRunningTest(notSet('enhancement_name'));
      return;
    }
    const listed = await liveCall('GetObjectVersions', {
      object_type: 'enhancement',
      object_name: name,
      detail: 'full',
    });
    const { to, from } = newestAndOldest(
      succeeded('GetObjectVersions enhancement', listed),
    );
    const read = await liveCall('GetObjectVersionSource', {
      object_type: 'enhancement',
      object_name: name,
      version_id: to,
    });
    readSome('GetObjectVersionSource enhancement', read);
    const diff = await liveCall('GetObjectVersionDiff', {
      object_type: 'enhancement',
      object_name: name,
      version_id_from: from,
      version_id_to: to,
    });
    succeeded('GetObjectVersionDiff enhancement', diff);
  });
});

/** The answer that SAP refuses a list-only kind's version content, naming the guide. */
function refusesContent(answer: LiveAnswer, object: string): void {
  assert.equal(answer.isError, true, answer.text);
  assert.ok(
    answer.text.includes(`SAP serves the version list of ${object}`),
    answer.text,
  );
  assert.ok(
    answer.text.includes('guide workaround/version-history'),
    answer.text,
  );
}

/** The configured class enhancement and its two includes; `undefined` when not set. */
function classEnhancement():
  | { upper: string; declarations: string; implementations: string }
  | undefined {
  const name = nameOf('class_enhancement_name');
  if (name === undefined) return undefined;
  const upper = name.toUpperCase();
  return {
    upper,
    declarations: `${upper.padEnd(30, '=')}E`,
    implementations: `${upper.padEnd(30, '=')}EIMP`,
  };
}

liveSuite(
  ['onprem'],
  'The version kinds of the on-premise table, added on 2026-12-14',
  () => {
    it('an include: its versions, one version, two compared', async () => {
      const name = nameOf('include_name');
      if (name === undefined) {
        skipRunningTest(notSet('include_name'));
        return;
      }
      const listed = await liveCall('GetObjectVersions', {
        object_type: 'include',
        object_name: name,
        detail: 'full',
      });
      const { to, from } = newestAndOldest(
        succeeded('GetObjectVersions include', listed),
      );
      const read = await liveCall('GetObjectVersionSource', {
        object_type: 'include',
        object_name: name,
        version_id: to,
      });
      readSome('GetObjectVersionSource include', read);
      const diff = await liveCall('GetObjectVersionDiff', {
        object_type: 'include',
        object_name: name,
        version_id_from: from,
        version_id_to: to,
      });
      succeeded('GetObjectVersionDiff include', diff);
    });

    it('a function group: its versions, one version, two compared', async () => {
      const name = nameOf('function_group_name');
      if (name === undefined) {
        skipRunningTest(notSet('function_group_name'));
        return;
      }
      const listed = await liveCall('GetObjectVersions', {
        object_type: 'function_group',
        object_name: name,
        detail: 'full',
      });
      const { to, from } = newestAndOldest(
        succeeded('GetObjectVersions function_group', listed),
      );
      const read = await liveCall('GetObjectVersionSource', {
        object_type: 'function_group',
        object_name: name,
        version_id: to,
      });
      readSome('GetObjectVersionSource function_group', read);
      const diff = await liveCall('GetObjectVersionDiff', {
        object_type: 'function_group',
        object_name: name,
        version_id_from: from,
        version_id_to: to,
      });
      succeeded('GetObjectVersionDiff function_group', diff);
    });

    it('a service binding: its versions, one version, two compared', async () => {
      const name = nameOf('service_binding_name');
      if (name === undefined) {
        skipRunningTest(notSet('service_binding_name'));
        return;
      }
      const listed = await liveCall('GetObjectVersions', {
        object_type: 'service_binding',
        object_name: name,
        detail: 'full',
      });
      const { to, from } = newestAndOldest(
        succeeded('GetObjectVersions service_binding', listed),
      );
      const read = await liveCall('GetObjectVersionSource', {
        object_type: 'service_binding',
        object_name: name,
        version_id: to,
      });
      readSome('GetObjectVersionSource service_binding', read);
      const diff = await liveCall('GetObjectVersionDiff', {
        object_type: 'service_binding',
        object_name: name,
        version_id_from: from,
        version_id_to: to,
      });
      succeeded('GetObjectVersionDiff service_binding', diff);
    });

    it("a data element: its versions; a version's source is refused, naming the guide", async () => {
      const name = nameOf('data_element_name');
      if (name === undefined) {
        skipRunningTest(notSet('data_element_name'));
        return;
      }
      const listed = await liveCall('GetObjectVersions', {
        object_type: 'data_element',
        object_name: name,
        detail: 'full',
      });
      const { to, from } = newestAndOldest(
        succeeded('GetObjectVersions data_element', listed),
      );
      assert.ok(
        String(member(payloadOf(listed), 'note')).startsWith(
          'SAP refuses the content of the versions of a data element through ADT',
        ),
        listed.text,
      );
      const read = await liveCall('GetObjectVersionSource', {
        object_type: 'data_element',
        object_name: name,
        version_id: to,
      });
      refusesContent(read, 'a data element');
      const diff = await liveCall('GetObjectVersionDiff', {
        object_type: 'data_element',
        object_name: name,
        version_id_from: from,
        version_id_to: to,
      });
      refusesContent(diff, 'a data element');
    });

    it("a domain: its versions; a version's source is refused, naming the guide", async () => {
      const name = nameOf('domain_name');
      if (name === undefined) {
        skipRunningTest(notSet('domain_name'));
        return;
      }
      const listed = await liveCall('GetObjectVersions', {
        object_type: 'domain',
        object_name: name,
        detail: 'full',
      });
      const { to, from } = newestAndOldest(
        succeeded('GetObjectVersions domain', listed),
      );
      assert.ok(
        String(member(payloadOf(listed), 'note')).startsWith(
          'SAP refuses the content of the versions of a domain through ADT',
        ),
        listed.text,
      );
      const read = await liveCall('GetObjectVersionSource', {
        object_type: 'domain',
        object_name: name,
        version_id: to,
      });
      refusesContent(read, 'a domain');
      const diff = await liveCall('GetObjectVersionDiff', {
        object_type: 'domain',
        object_name: name,
        version_id_from: from,
        version_id_to: to,
      });
      refusesContent(diff, 'a domain');
    });

    it('a class enhancement: the version lists of its two includes, a version of each read as an include', async () => {
      const enhancement = classEnhancement();
      if (enhancement === undefined) {
        skipRunningTest(notSet('class_enhancement_name'));
        return;
      }
      const { upper, declarations, implementations } = enhancement;
      const listed = await liveCall('GetObjectVersions', {
        object_type: 'enhancement',
        object_name: upper,
        detail: 'full',
      });
      assert.equal(listed.isError, false, listed.text);
      const parts: unknown = JSON.parse(listed.text);
      assert.ok(Array.isArray(parts) && parts.length === 2, listed.text);
      assert.deepStrictEqual(
        parts.map((part) => [
          member(part, 'object_type'),
          member(part, 'object_name'),
        ]),
        [
          ['include', declarations],
          ['include', implementations],
        ],
      );
      // Each part labelled, and the newest version of each read as an include.
      const ids = parts.map((part) => {
        const label = member(part, 'part');
        assert.ok(
          typeof label === 'string' &&
            label.includes(`class enhancement ${upper} (ENHO/XH)`),
          listed.text,
        );
        const versions = member(part, 'versions');
        assert.ok(Array.isArray(versions) && versions.length > 0, listed.text);
        const id = member(versions[0], 'versionId');
        assert.ok(typeof id === 'string' && id !== '', listed.text);
        return id;
      });
      const readDeclarations = await liveCall('GetObjectVersionSource', {
        object_type: 'include',
        object_name: declarations,
        version_id: ids[0] ?? '',
      });
      readSome('GetObjectVersionSource declarations include', readDeclarations);
      const readBodies = await liveCall('GetObjectVersionSource', {
        object_type: 'include',
        object_name: implementations,
        version_id: ids[1] ?? '',
      });
      readSome('GetObjectVersionSource method bodies include', readBodies);
    });
  },
);

liveSuite(['cloud'], 'A class enhancement on ABAP cloud', () => {
  it('is named, with the includes that hold its code', async () => {
    const enhancement = classEnhancement();
    if (enhancement === undefined) {
      skipRunningTest(notSet('class_enhancement_name'));
      return;
    }
    const { upper, implementations } = enhancement;
    const refused = await liveCall('GetObjectVersions', {
      object_type: 'enhancement',
      object_name: upper,
    });
    assert.equal(refused.isError, true, refused.text);
    assert.ok(
      refused.text.includes(`${upper} is a class enhancement (ENHO/XH)`),
      refused.text,
    );
    assert.ok(refused.text.includes(implementations), refused.text);
  });
});
