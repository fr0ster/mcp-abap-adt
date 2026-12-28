/**
 * The links the prompts need beside the guides' own (prompt catalog spec
 * §3.1): `{ kind }`, served where the server states that system kind;
 * `{ caller, link }`, a link whose tools are checked for one caller only;
 * and a compact tool link's `compactPart`, served where the tool's `part`
 * enum lists it. A guide page states no caller, and renders as it did
 * before these links existed.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { afterEach, describe, it } from 'node:test';
import {
  type ProviderView,
  providerViewOf,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { guidesProvider } from '../index';
import type { Link } from '../pages';
import type { Links } from '../select';
import { PAGE_RENDERINGS } from './fixtures/pageRenderings';
import { renderPage } from './sourcePages';
import { compactSet, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

/** Where a one-link page looks up what it links to: nothing but the view. */
function linksOf(view: ProviderView): Links {
  return {
    view,
    hint: () => false,
    workaround: () => false,
    scriptsGuide: () => false,
    library: undefined,
  };
}

/** Whether `link` is served in `view`: a page requiring it alone renders. */
function served(view: ProviderView, link: Link): boolean {
  return (
    renderPage(linksOf(view), {
      name: 'probe',
      title: 'Probe',
      summary: 'A page requiring one link.',
      requires: [link],
      steps: [{ text: 'A step.' }],
    }) !== undefined
  );
}

/** A view's tools, `HandlerRead`'s `part` enum without `outline`. */
function withoutOutline(view: ProviderView): ProviderView {
  return withoutValue(view, 'HandlerRead', 'part', 'outline');
}

/** A view's tools, `name`'s `field` enum without `value`. */
function withoutValue(
  view: ProviderView,
  name: string,
  field: string,
  value: string,
): ProviderView {
  const cut = (tool: ViewTool): ViewTool => {
    if (tool.name !== name) return tool;
    const schema = structuredClone(tool.inputSchema);
    const part = Reflect.get(Reflect.get(Object(schema), 'properties'), field);
    const values = Reflect.get(Object(part), 'enum');
    assert.ok(Array.isArray(values), `${name} lists its ${field} values`);
    assert.ok(values.includes(value));
    Reflect.set(
      Object(part),
      'enum',
      values.filter((each) => each !== value),
    );
    return {
      name: tool.name,
      description: tool.description,
      inputSchema: schema,
    };
  };
  return providerViewOf({
    setKind: view.setKind,
    registered: {
      model: [...view.modelTools.values()].map(cut),
      script: [...view.scriptTools.values()].map(cut),
    },
    may: view.may,
    ceiling: view.ceiling,
    sessionKeys: view.sessionKeys,
    nestingDepth: view.nestingDepth,
    systemKind: view.systemKind,
    codeRuns: view.codeRuns,
  });
}

/** A program's events and its forms by name: on compact, a value of the field `list`. */
const listOf = (core: string, value: string) => ({
  tool: {
    core,
    compact: 'HandlerRead',
    compactValue: 'PROGRAM',
    compactPart: value,
    compactField: 'list' as const,
  },
});
const LIST_EVENTS = listOf('ListProgramEvents', 'EVENTS');
const LIST_FORMS = listOf('ListProgramForms', 'FORMS');
const TRANSPORTS = {
  tool: {
    core: 'ListTransports',
    compact: 'HandlerSearch',
    compactValue: 'transports',
  },
};

const CLASS_OUTLINE: Link = {
  tool: {
    compact: 'HandlerRead',
    compactValue: 'CLASS',
    compactPart: 'outline',
  },
};

describe('the prompt links', () => {
  it('{ kind }: served on the stated kind only, never where none is stated', async () => {
    const onprem = await viewOf(fullToolSet);
    const cloud = await viewOf(fullToolSet, {
      systemType: 'cloud',
    });
    const none = await viewOf(fullToolSet, {
      systemType: 'none',
    });
    assert.equal(served(onprem, { kind: 'onprem' }), true);
    assert.equal(served(cloud, { kind: 'onprem' }), false);
    assert.equal(served(none, { kind: 'onprem' }), false);
    assert.equal(served(cloud, { kind: 'cloud' }), true);
    assert.equal(served(onprem, { kind: 'cloud' }), false);
    assert.equal(served(none, { kind: 'cloud' }), false);
  });

  it('compactPart: served where the part enum lists it, not once it is cut', async () => {
    const compact = await viewOf(compactSet);
    assert.equal(served(compact, CLASS_OUTLINE), true);
    assert.equal(served(withoutOutline(compact), CLASS_OUTLINE), false);
    // The same link without the part stays served on the cut view.
    assert.equal(
      served(withoutOutline(compact), {
        tool: { compact: 'HandlerRead', compactValue: 'CLASS' },
      }),
      true,
    );
  });

  it('compactField: a granular read is served where that field’s enum lists its value, named with the field (granular reads, 2026-12-17)', async () => {
    const compact = await viewOf(compactSet);
    assert.equal(served(compact, LIST_EVENTS), true);
    const step = renderPage(linksOf(compact), {
      name: 'probe',
      title: 'Probe',
      summary: 'A page naming one link.',
      requires: [],
      steps: [{ text: 'A step.', see: [LIST_EVENTS] }],
    });
    assert.ok(step?.includes('`HandlerRead` `PROGRAM` list `EVENTS`'), step);
    // Its value cut from the list enum, the program type still offered: the
    // link is gone; the program's other list stays.
    const cut = withoutValue(compact, 'HandlerRead', 'list', 'EVENTS');
    assert.equal(served(cut, LIST_EVENTS), false);
    assert.equal(served(cut, LIST_FORMS), true);
    // Without the program type the list is not offered: neither is the link.
    const noProgram = await viewOf(compactSet, {
      denied: ['HandlerRead.PROGRAM'],
    });
    assert.equal(served(noProgram, LIST_EVENTS), false);
    // Core names its own tool.
    const core = await viewOf(fullToolSet);
    assert.equal(served(core, LIST_EVENTS), true);
    const denied = await viewOf(fullToolSet, { denied: ['ListProgramEvents'] });
    assert.equal(served(denied, LIST_EVENTS), false);
  });

  it('{ caller, link }: the model’s tools for the model, a script’s for a script', async () => {
    const core = await viewOf(fullToolSet);
    const tiny = await viewOf(tinyToolSet);
    assert.equal(served(tiny, { caller: 'model', link: TRANSPORTS }), false);
    assert.equal(served(core, { caller: 'model', link: TRANSPORTS }), true);
    assert.equal(served(tiny, { caller: 'script', link: TRANSPORTS }), true);
    assert.equal(served(core, { caller: 'script', link: TRANSPORTS }), true);
    // No caller: either, as a guide page checks it.
    assert.equal(served(tiny, TRANSPORTS), true);
  });

  it('{ caller, link }: a script-only tool is a script’s, not the model’s', async () => {
    const view = await viewOf(fullToolSet, {
      scriptOnly: ['ListTransports'],
    });
    assert.equal(view.modelTools.has('ListTransports'), false);
    assert.equal(served(view, { caller: 'model', link: TRANSPORTS }), false);
    assert.equal(served(view, { caller: 'script', link: TRANSPORTS }), true);
    // Through an `anyOf` too: the caller reaches every member.
    assert.equal(
      served(view, { caller: 'model', link: { anyOf: [TRANSPORTS] } }),
      false,
    );
  });

  it('{ caller, link }: a tool no script may call is the model’s alone', async () => {
    const view = await viewOf(fullToolSet);
    const modelOnly = [...view.modelTools.keys()].find(
      (name) => !view.scriptTools.has(name),
    );
    assert.ok(modelOnly !== undefined, 'the model sees a tool no script may');
    const link: Link = { tool: { core: modelOnly } };
    assert.equal(served(view, { caller: 'model', link }), true);
    assert.equal(served(view, { caller: 'script', link }), false);
  });

  it('version-history keeps the ADT limits visible when its direct tool route is unavailable', async () => {
    const provider = guidesProvider();
    const uri = 'mcp-abap://guide/workaround/version-history';
    for (const [set, systemType, direct] of [
      [fullToolSet, 'onprem', true],
      [fullToolSet, 'cloud', false],
      [compactSet, 'onprem', false],
      [compactSet, 'cloud', false],
      [tinyToolSet, 'onprem', true],
      [tinyToolSet, 'cloud', false],
    ] as const) {
      const view = await viewOf(set, { systemType });
      const label = `${view.setKind} ${systemType}`;
      const text = provider.read(uri, view)?.text;
      assert.ok(text, label);
      assert.ok(text.includes("SAP refuses those versions' content"), label);
      assert.ok(
        text.includes('SAP keeps only the active form of those includes'),
        label,
      );
      assert.equal(text.includes('`GetObjectVersionSource`'), direct, label);
    }
  });

  it('the CDS hint names the create of a CDS unit test only where HandlerWrite create is served', async () => {
    const provider = guidesProvider();
    const uri = 'mcp-abap://guide/tools/cds';
    const create: Link = {
      tool: { compact: 'HandlerWrite', compactValue: 'create' },
    };
    const named = (text: string) =>
      text.includes('`HandlerWrite` `create` of a `CDS_UNIT_TEST`');
    const seen: Record<string, boolean> = {};
    for (const [name, set] of Object.entries(TOOL_SETS)) {
      const view = await viewOf(set);
      const text = provider.read(uri, view)?.text;
      if (text === undefined) continue;
      assert.equal(named(text), served(view, create), name);
      seen[name] = named(text);
    }
    // Both ways seen: compact names it, compact-ro does not.
    assert.equal(seen.compact, true);
    assert.equal(seen['compact-ro'], false);
  });

  it('a guide page states no caller: every page of every set renders as before', async () => {
    const library = scriptLibraryProvider();
    const seen: Record<string, string> = {};
    for (const [name, set] of Object.entries(TOOL_SETS)) {
      const view = await viewOf(set);
      for (const [shown, provider] of [
        ['library', guidesProvider({ library })],
        ['alone', guidesProvider()],
      ] as const) {
        for (const entry of provider.list(view)) {
          const text = provider.read(entry.uri, view)?.text ?? '';
          seen[`${name} ${shown} ${entry.uri}`] = createHash('sha256')
            .update(text)
            .digest('hex');
        }
      }
    }
    assert.deepEqual(seen, PAGE_RENDERINGS);
  });
});
