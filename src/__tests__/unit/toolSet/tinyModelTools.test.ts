/**
 * tiny's model tools are named from one place, the ceiling constants of lib
 * (`SCRIPT_MODEL_CEILING`, `SCRIPT_MODEL_CEILING_HTTP`): the help's TOOLS
 * line names exactly the ceiling's tools the set serves, and the image
 * checker's literal list (`scripts/ci/check-images.mjs`, `TINY_MODEL_*`,
 * which runs against images and does not import lib) equals them.
 *
 * Runs in the unit suite; it reads one file of the checkout and nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { ResourceHandlersGroup } from '../../../lib/resources/group';
import {
  registryOf,
  type ServedTransport,
  type ToolSet,
  tinyHttpReadOnlyToolSet,
  tinyHttpToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../../lib/toolSet';
import { repositoryRoot } from '../../helpers/repoRoot';

const REPO = repositoryRoot(__dirname);

/** The ceiling's tools a tiny set's launcher serves the model on `transport`. */
function servedModel(set: ToolSet, transport: ServedTransport): string[] {
  const names = [
    ...registryOf(set, transport, { dataTools: false }).getHandlerGroups(),
    new ResourceHandlersGroup(noConnectionContext()),
  ].flatMap((group) =>
    group.getHandlers().map((entry) => entry.toolDefinition.name),
  );
  return [...new Set(names)].sort();
}

const SETS = [
  ['tiny', tinyToolSet, 'stdio'],
  ['tiny-ro', tinyReadOnlyToolSet, 'stdio'],
  ['tiny-http', tinyHttpToolSet, 'http'],
  ['tiny-http-ro', tinyHttpReadOnlyToolSet, 'http'],
] as const;

const RUNS = 'RunScript, RunScripts, StopScript, GetScriptRun';
const RESOURCES =
  'ListResources, ReadResource, WriteResource, WriteScript, DiscardResource';

describe("tiny's help names the ceiling's tools the set serves", () => {
  it('stdio: the script runs and the resources', () => {
    for (const set of [tinyToolSet, tinyReadOnlyToolSet]) {
      assert.ok(
        set
          .toolsHelp('stdio')
          .includes(
            `the model's tools, fixed: the script runs (${RUNS}) and the resources (${RESOURCES}); no allow or deny list adds or removes one`,
          ),
        set.toolsHelp('stdio'),
      );
    }
  });

  it('Streamable HTTP: and the long session', () => {
    for (const set of [tinyHttpToolSet, tinyHttpReadOnlyToolSet]) {
      assert.ok(
        set
          .toolsHelp('http')
          .includes(
            `the model's tools, fixed: the script runs (${RUNS}) and the resources (${RESOURCES}), and the long session (SessionOpen, SessionClose); no allow or deny list adds or removes one`,
          ),
        set.toolsHelp('http'),
      );
    }
  });

  it('every name the help gives is one the set serves, and none is left out', () => {
    for (const [name, set, transport] of SETS) {
      const line = set
        .toolsHelp(transport)
        .split('\n')
        .find((text) => text.includes("the model's tools, fixed"));
      assert.ok(line !== undefined, name);
      const named = servedModel(set, transport).filter((tool) =>
        line.includes(tool),
      );
      assert.deepEqual(named, servedModel(set, transport), name);
      assert.equal(
        servedModel(set, transport).length,
        transport === 'stdio' ? 9 : 11,
      );
    }
  });
});

/** The quoted names of `text`, in order: `'A', 'B'` → `['A', 'B']`. */
function quotedNames(text: string): string[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.startsWith("'") && part.endsWith("'"))
    .map((part) => part.slice(1, -1));
}

describe("the image checker's literal tiny lists", () => {
  const source = readFileSync(
    path.join(REPO, 'scripts', 'ci', 'check-images.mjs'),
    'utf8',
  );

  it('TINY_MODEL equals what each tiny set serves, by transport', () => {
    const start = source.indexOf('const TINY_MODEL_STDIO = [');
    assert.notEqual(start, -1);
    const end = source.indexOf('];', start);
    const body = source.slice(start + 'const TINY_MODEL_STDIO = ['.length, end);
    const stdio = quotedNames(body.split('\n').join(','));
    assert.deepEqual([...stdio].sort(), servedModel(tinyToolSet, 'stdio'));
    assert.deepEqual(
      [...stdio].sort(),
      servedModel(tinyReadOnlyToolSet, 'stdio'),
    );

    const httpStart = source.indexOf('http: [...TINY_MODEL_STDIO,');
    assert.notEqual(httpStart, -1);
    const httpEnd = source.indexOf(']', httpStart + 'http: ['.length);
    const added = quotedNames(
      source.slice(httpStart + 'http: [...TINY_MODEL_STDIO,'.length, httpEnd),
    );
    const http = [...stdio, ...added].sort();
    assert.deepEqual(http, servedModel(tinyHttpToolSet, 'http'));
    assert.deepEqual(http, servedModel(tinyHttpReadOnlyToolSet, 'http'));
  });
});
