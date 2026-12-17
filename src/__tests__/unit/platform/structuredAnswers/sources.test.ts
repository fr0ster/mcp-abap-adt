/**
 * The platform part of the source structured answers (the rest:
 * `unit/structuredAnswers/sources.test.ts`): a script run on the real
 * QuickJS runner, which forks a child process.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { HandlerExporter } from '../../../../lib/handlers/HandlerExporter';
import type { ToolArgs } from '../../../../lib/handlers/interfaces';
import { jsonAt, parseJson } from '../../../../lib/json';
import { defaultScriptTools } from '../../../../lib/scriptRuns/scriptTools';
import { sourceHash } from '../../../../lib/sourceParts/sourceHash';
import { CLASS_MAIN, fixture, world } from '../../../helpers/sourcePartsWorld';
import { realRunner, sapConnection, stand } from '../../scriptRuns/runHarness';

const classObject = {
  object_type: 'CLAS/OC',
  object_name: 'ZMCP_D1_276D_CL',
} as const;

it('a real QuickJS script hands an outline ref to GetSourcePart with either MCP delivery setting', async () => {
  for (const structuredContent of [false, true]) {
    const run = stand({ runner: realRunner() });
    const fresh = async () => {
      const connection = sapConnection('source-run', 'RUN_USER');
      const initial = connection.makeAdtRequest.bind(connection);
      const fixtureConnection = world();
      connection.makeAdtRequest = (options) =>
        options.url.includes('systeminformation')
          ? initial(options)
          : fixtureConnection.makeAdtRequest(options);
      return connection;
    };
    const finished = new Promise<void>((resolve) => {
      const finish = run.store.finish.bind(run.store);
      run.store.finish = (key, handle, answer) => {
        const kept = finish(key, handle, answer);
        resolve();
        return kept;
      };
    });
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      structuredContent,
      scriptRuns: {
        owner: run.owner,
        tools: defaultScriptTools(),
        freshConnection: fresh,
      },
    });
    const entries = exporter.getHandlerEntries();
    const starting = sapConnection('source-start', 'RUN_USER');
    const call = async (name: string, args: ToolArgs) => {
      const entry = entries.find((each) => each.toolDefinition.name === name);
      assert.ok(entry);
      const result = await entry.call({ connection: starting }, args);
      assert.notEqual(result.isError, true, JSON.stringify(result));
      return parseJson(result.content?.[0]?.text ?? '');
    };
    const started = await call('RunScript', {
      script: [
        'const outline = await mcp.call("GetObjectOutline", { ...args.object, view: "parts", element_types: args.types });',
        'const element = outline.structuredContent.answer.data.elements.find(e => e.address?.include === args.include && e.address.side === "implementation");',
        'const part = await mcp.call("GetSourcePart", { ...args.object, targets: [{ ref: element.ref }], detail: "full" });',
        'return { address: element.address, part: part.structuredContent.answer.data.parts[0] };',
      ].join('\n'),
      args: { object: classObject, types: ['CLAS/OM'], include: CLASS_MAIN },
    });
    const handle = jsonAt(started, 'handle');
    assert.equal(typeof handle, 'string');
    await finished;
    const read = await call('GetScriptRun', { handle });
    assert.equal(jsonAt(read, 'state'), 'finished', JSON.stringify(read));
    const result = jsonAt(read, 'result');
    assert.deepEqual(
      jsonAt(result, 'address'),
      jsonAt(result, 'part', 'address'),
    );
    assert.equal(
      jsonAt(result, 'part', 'source_hash'),
      sourceHash(fixture('zcl_main.abap.txt')),
    );
  }
});
