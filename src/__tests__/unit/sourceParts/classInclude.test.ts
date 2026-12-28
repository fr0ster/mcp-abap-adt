/**
 * `HandlerRead` of a CLASS with `include`: the class's own include read in
 * place of its main source, its lines counted in that include, the include
 * named in the answer — the read and the answer of the full set's
 * `GetLocal*` tool, whose member the access rules keep or deny.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CLASS_INCLUDE_MEMBERS,
  type CompactObjectType,
} from '../../../lib/compact';
import {
  fullReadLeft,
  handlerReadSchemaFor,
  type ReadType,
} from '../../../lib/compact/readGroup';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { jsonFind, listedJson } from '../../helpers/listedJson';
import { servedEntries } from '../../helpers/servedEntries';

// The process declares its system type, as every launcher requires.
process.env.SAP_SYSTEM_TYPE = 'onprem';

const INCLUDES = [
  ['definitions', 'GetLocalDefinitions'],
  ['implementations', 'GetLocalTypes'],
  ['macros', 'GetLocalMacros'],
  ['testclasses', 'GetLocalTestClass'],
] as const;

/** A class whose sources each name themselves on every line. */
function classWorld() {
  const urls: string[] = [];
  return {
    urls,
    async makeAdtRequest({ url }: { url: string }) {
      urls.push(url);
      const path = url.split('?')[0] ?? '';
      const name = path.slice(path.lastIndexOf('/') + 1);
      const data = [1, 2, 3, 4].map((line) => `* ${name} ${line}`).join('\r\n');
      return { status: 200, data, headers: {} };
    },
  };
}

async function run(tool: string, args: ToolArgs) {
  const connection = classWorld();
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  // The stand-in answers the one method the reads call.
  const answer = await entry.call({ connection } as never, args);
  const text = answer.content?.map((part) => part.text).join('\n') ?? '';
  return { isError: answer.isError === true, text, urls: connection.urls };
}

describe('HandlerRead CLASS with include', () => {
  for (const [include, full] of INCLUDES) {
    const range = { start_line: 2, end_line: 3 };

    it(`${include}: the lines asked, counted in that include, as ${full}`, async () => {
      const read = await run('HandlerRead', {
        object_type: 'CLASS',
        object_name: 'ZCL_DEMO',
        include,
        ...range,
      });
      assert.equal(read.isError, false, read.text);
      const answer = JSON.parse(read.text);
      assert.equal(answer.include, include);
      assert.equal(answer.source, `2: * ${include} 2\n3: * ${include} 3`);
      assert.equal(answer.line_count, 4);
      assert.deepEqual(read.urls, [
        `/sap/bc/adt/oo/classes/zcl_demo/includes/${include}?version=active`,
      ]);
      assert.deepEqual(
        await run(full, { class_name: 'ZCL_DEMO', ...range }),
        read,
      );
    });

    it(`${include}: its size, naming the include`, async () => {
      const read = await run('HandlerRead', {
        object_type: 'CLASS',
        object_name: 'ZCL_DEMO',
        include,
        part: 'size',
      });
      assert.equal(read.isError, false, read.text);
      assert.equal(JSON.parse(read.text).include, include);
      assert.deepEqual(
        await run(full, { class_name: 'ZCL_DEMO', part: 'size' }),
        read,
      );
    });
  }

  for (const args of [
    { object_type: 'CLASS', object_name: 'ZCL_DEMO', part: 'metadata' },
    { object_type: 'CLASS', object_name: 'ZCL_DEMO', part: 'enhancements' },
    { object_type: 'CLASS', object_name: 'ZCL_DEMO', part: 'draft' },
    { object_type: 'PROGRAM', object_name: 'ZDEMO' },
  ]) {
    it(`is refused by the schema, nothing sent: ${JSON.stringify(args)}`, async () => {
      await assert.rejects(
        run('HandlerRead', { ...args, include: 'macros' }),
        /include (names an include of a class|is not an argument of part)/,
      );
    });
  }

  it('offers the includes of a class where a class is read, and none where none is', () => {
    const offered = (types: readonly ReadType[]) =>
      jsonFind(
        listedJson(
          handlerReadSchemaFor({ ...fullReadLeft('onprem', []), types }),
        ),
        'include',
      );
    assert.deepEqual(offered(['CLASS', 'PROGRAM'])?.enum, [
      'definitions',
      'implementations',
      'macros',
      'testclasses',
    ]);
    assert.equal(offered(['PROGRAM']), undefined);
    const all: CompactObjectType[] = Object.values(CLASS_INCLUDE_MEMBERS);
    assert.deepEqual(
      all.map((member) => member),
      ['LOCAL_DEFINITIONS', 'LOCAL_TYPES', 'LOCAL_MACROS', 'LOCAL_TEST_CLASS'],
    );
  });
});
