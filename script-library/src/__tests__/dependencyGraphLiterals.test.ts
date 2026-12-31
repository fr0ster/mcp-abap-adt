/**
 * What the dependency graph says of a name in a string literal: no edge
 * (but a CALL FUNCTION's module), said first in the answer and in the
 * overview, with what finds it.
 *
 * Runs in the unit suite: the script in a real QuickJS, the store a fake in
 * this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analysisCorpus';
import { storedCode } from './fixtures/storedCode';
import { runScript, summaryOf } from './quickjsRun';

/** A program that names a class in a literal and calls a module by its name. */
const TEXT = ["lv_class = 'ZCL_HIDDEN'.", "CALL FUNCTION 'Z_NAMED'."];
const SEGMENTS = [
  { include: 'ZRUN', first_line: 1, last_line: 2, unit_line: 1 },
];
const INDEX = 'mcp-abap://resource/index';

/** A server holding a corpus of the program above. */
function corpusServer(): FixtureServer {
  const server = new FixtureServer();
  const put = (uri: string, text: string): void => {
    server.resources.set(uri, {
      uri,
      text,
      description: undefined,
      mimeType: undefined,
    });
  };
  const object = { object_type: 'PROG/P', object_name: 'ZRUN' };
  const unit = {
    ...object,
    uri: 'mcp-abap://resource/unit',
    unit: 'PROG ZRUN / program ZRUN',
    description: 'PROG ZRUN / program ZRUN: full code',
    level: 'program',
    part: 'ZRUN',
    name: 'ZRUN',
    complete: true,
    segments: SEGMENTS,
  };
  put(unit.uri, storedCode(TEXT, SEGMENTS));
  put(
    'mcp-abap://resource/object',
    JSON.stringify({ elements: [], declarations: [], units: [unit] }),
  );
  const listed = {
    ...object,
    uri: 'mcp-abap://resource/object',
    units: 1,
    in_development: true,
    boundary: false,
  };
  put(
    INDEX,
    JSON.stringify({ corpus: 'DEVC ZG', objects: [listed], gaps: [] }),
  );
  return server;
}

for (const set of ['core', 'compact'] as const) {
  describe(`analysis/${set}/dependency-graph.js: a name in a string literal`, () => {
    it('is no edge, and the answer and the overview say so', async () => {
      const script = shippedLibrary().scripts.find(
        (each) => each.set === set && each.name === 'dependency-graph',
      );
      assert.ok(script !== undefined);
      const server = corpusServer();
      const answer: {
        not_in_edges?: string;
        graph_uri?: string;
        overview_uri?: string;
      } = JSON.parse(
        JSON.stringify(
          summaryOf(await runScript(script.code, { index: INDEX }, server)),
        ),
      );
      const held = (uri: string | undefined): string =>
        server.resources.get(String(uri))?.text ?? '';
      const graph = held(answer.graph_uri);
      assert.ok(graph.includes('Z_NAMED'), graph);
      assert.equal(graph.includes('ZCL_HIDDEN'), false, graph);
      const said = answer.not_in_edges ?? '';
      assert.ok(said.includes('string literal'), said);
      assert.ok(said.includes('a search of the source'), said);
      const overview: { not_in_edges?: string } = JSON.parse(
        held(answer.overview_uri),
      );
      assert.equal(overview.not_in_edges, said);
    });
  });
}
