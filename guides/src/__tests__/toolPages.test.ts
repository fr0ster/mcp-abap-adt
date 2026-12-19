/**
 * The tool schema pages (owner, 2026-12-13): on tiny the model does not see
 * the schemas of the tools only scripts call, so each such tool gets a
 * page, `mcp-abap://guide/tool/<name>`, generated from its registered
 * schema: its arguments and, where it has one, its output schema. Core and
 * compact list the schemas in `tools/list` and get no such page.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { GUIDE_PREFIX, guidesProvider } from '../index';
import { compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const provider = guidesProvider();
const pageOf = (name: string) => `${GUIDE_PREFIX}tool/${name}`;

/** The tools only a script reaches in `view`. */
function scriptOnly(view: ProviderView): string[] {
  return [...view.scriptTools.keys()].filter(
    (name) => !view.modelTools.has(name),
  );
}

/** The argument names a page lists under `## Arguments`. */
function argumentsOf(text: string): string[] {
  const start = text.indexOf('## Arguments\n');
  if (start === -1) return [];
  const end = text.indexOf('\n## ', start + 1);
  return text
    .slice(start, end === -1 ? undefined : end)
    .split('\n')
    .filter((line) => line.startsWith('- `'))
    .map((line) => line.slice(3, line.indexOf('`', 3)));
}

function propertiesOf(schema: unknown): string[] {
  if (typeof schema !== 'object' || schema === null) return [];
  const properties: unknown = Reflect.get(schema, 'properties');
  return typeof properties === 'object' && properties !== null
    ? Object.keys(properties)
    : [];
}

describe('the tool schema pages', () => {
  it('give every tool only a script reaches on tiny a page with its registered arguments', async () => {
    const view = await viewOf(tinyToolSet);
    const names = scriptOnly(view);
    assert.ok(names.length > 0);
    for (const name of names) {
      const read = provider.read(pageOf(name), view);
      assert.ok(read !== undefined, name);
      assert.deepEqual(
        argumentsOf(read.text),
        propertiesOf(view.scriptTools.get(name)?.inputSchema),
        name,
      );
      assert.ok(read.text.includes(`mcp.call('${name}', `), name);
    }
  });

  it('carry the output schema where the tool has one', async () => {
    const view = await viewOf(tinyToolSet);
    const text = provider.read(pageOf('GetWhereUsed'), view)?.text ?? '';
    assert.ok(text.includes('## Result'), text);
    for (const field of propertiesOf(
      view.scriptTools.get('GetWhereUsed')?.outputSchema,
    )) {
      assert.ok(text.includes(`\`${field}\``), `${field}\n${text}`);
    }
  });

  it('give a denied tool no page', async () => {
    const view = await viewOf(tinyToolSet, { denied: ['GetClass'] });
    assert.equal(provider.read(pageOf('GetClass'), view), undefined);
  });

  it('do not exist on core or compact', async () => {
    for (const view of [await viewOf(fullToolSet), await viewOf(compactSet)]) {
      const uris = provider.list(view).map((entry) => entry.uri);
      assert.equal(
        uris.some((uri) => uri.startsWith(`${GUIDE_PREFIX}tool/`)),
        false,
      );
      assert.equal(provider.read(pageOf('GetClass'), view), undefined);
    }
  });

  it('are linked from the tiny tool hints, which carry no schema themselves', async () => {
    const view = await viewOf(tinyToolSet);
    const text =
      provider.read(`${GUIDE_PREFIX}tools/class-interface`, view)?.text ?? '';
    const line = text
      .split('\n')
      .find((each) => each.startsWith('- **GetClass**'));
    assert.ok(line?.includes(`\`${pageOf('GetClass')}\``), line);
    assert.equal(text.includes('## Arguments'), false);
  });
});
