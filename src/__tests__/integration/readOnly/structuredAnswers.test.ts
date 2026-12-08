/** Live checks for the structured answer contract, over configured read-only objects. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import type * as z from 'zod';
import {
  TOOL_DEFINITION as GetClass,
  handleGetClass,
} from '../../../handlers/class/high/handleGetClass';
import { TOOL_DEFINITION as GetPackageContents } from '../../../handlers/package/readonly/handleGetPackageContents';
import { TOOL_DEFINITION as GetObjectsByType } from '../../../handlers/search/readonly/handleGetObjectsByType';
import { TOOL_DEFINITION as SearchObject } from '../../../handlers/search/readonly/handleSearchObject';
import { TOOL_DEFINITION as GetSourcePart } from '../../../handlers/source/readonly/handleGetSourcePart';
import {
  TOOL_DEFINITION as GetNodeStructure,
  handleGetNodeStructure,
} from '../../../handlers/system/low/handleGetNodeStructure';
import { TOOL_DEFINITION as GetObjectOutline } from '../../../handlers/system/readonly/handleGetObjectOutline';
import { TOOL_DEFINITION as GetWhereUsed } from '../../../handlers/system/readonly/handleGetWhereUsed';
import { TOOL_DEFINITION as GetTable } from '../../../handlers/table/high/handleGetTable';
import {
  attributeOf,
  parseStructure,
  walkStructure,
} from '../../../lib/strategies/reading';
import { child, localName } from '../../../lib/xml/tree';
import { servedEntries } from '../../helpers/servedEntries';
import { toolAnswer } from '../../helpers/toolAnswer';
import {
  checkedAnswer,
  checkedPublishedAnswer,
} from '../../unit/structuredAnswers/checkAnswer';
import {
  configuredSystemKind,
  getTestCase,
  loadTestConfig,
} from '../helpers/configHelpers';
import {
  liveCall,
  liveConnection,
  liveSuite,
  type ToolArgs,
} from '../helpers/live';
import { servedSuite } from '../helpers/servedHere';
import {
  createHardModeClient,
  getHardModeConfig,
} from '../helpers/testers/hardMode';

function configured(key: string): string {
  const value = getTestCase('structured_answers', 'read_objects')?.params?.[
    key
  ];
  assert.ok(
    typeof value === 'string' && value.trim() !== '',
    `Configure structured_answers.read_objects.${key}`,
  );
  return value;
}

type Definition<S extends z.ZodObject> = { name: string; outputSchema: S };

/** Compare the legacy channel to the handler itself, independently of its typed projection. */
async function handlerContent(tool: string, args: ToolArgs) {
  const kind = configuredSystemKind();
  assert.ok(kind === 'onprem' || kind === 'cloud');
  const entry = servedEntries(kind).get(tool);
  assert.ok(entry, `${tool} must be served`);
  const result = toolAnswer(
    await entry.call({ connection: liveConnection() }, args),
  );
  assert.equal(result.isError === true, false, `${tool}: handler refused`);
  return result.content;
}

async function read<S extends z.ZodObject>(
  definition: Definition<S>,
  args: ToolArgs,
) {
  const result = await liveCall(definition.name, args);
  assert.equal(result.isError, false, `${definition.name}: live read failed`);
  const parsed = await checkedAnswer(definition.outputSchema, result);
  assert.deepEqual(
    result.content,
    await handlerContent(definition.name, args),
    `${definition.name}: legacy content unchanged`,
  );
  return parsed;
}

/** Use the actual containing package, independently of the package listing. */
async function classPackage(): Promise<string> {
  const { answer } = await checkedAnswer(
    GetClass.outputSchema,
    await handleGetClass(
      { connection: liveConnection() },
      { class_name: configured('class_name'), part: 'metadata' },
    ),
  );
  assert.equal(answer.kind, 'answer');
  assert.equal(answer.data.part, 'metadata');
  const owner = answer.data.object.package;
  assert.ok(owner, 'The configured class metadata must name its package');
  assert.equal(owner, configured('package_name'), 'Configured class package');
  return owner;
}

const tools = [
  GetWhereUsed,
  GetPackageContents,
  SearchObject,
  GetObjectsByType,
  GetTable,
  GetClass,
  GetObjectOutline,
  GetSourcePart,
];

/** Wire attributes, read independently of the where-used projection. */
function rawReferences(document: string) {
  return walkStructure(parseStructure(document))
    .filter((entry) => localName(entry.name) === 'referencedObject')
    .map(({ node }) => {
      const object = child(node, 'usagereferences:adtObject');
      return {
        uri: attributeOf(node, 'uri'),
        parent: attributeOf(node, 'parentUri'),
        type: attributeOf(object, 'adtcore:type') || null,
        name: attributeOf(object, 'adtcore:name') || null,
        package:
          attributeOf(child(object, 'adtcore:packageRef'), 'adtcore:name') ||
          null,
        usage: attributeOf(node, 'usageInformation') !== undefined,
      };
    });
}

/** Derive field expectations from SAP's attributes and explicitly linked nodes. */
function rawOwners(documents: readonly string[]) {
  const nodes = documents.flatMap(rawReferences);
  const byUri = new Map<string, (typeof nodes)[number]>();
  for (const node of nodes) {
    if (node.uri && !byUri.has(node.uri)) byUri.set(node.uri, node);
  }
  return nodes
    .filter((node) => node.usage)
    .map((node) => {
      assert.ok(node.uri, 'SAP usage must have a reference address');
      const chain = [];
      const visited = new Set<string>();
      let parent = node.parent;
      while (parent && !visited.has(parent)) {
        visited.add(parent);
        const ancestor = byUri.get(parent);
        if (!ancestor) break;
        chain.push(ancestor);
        parent = ancestor.parent;
      }
      // Untyped element usages name their repository object through parentUri.
      // A typed reference without a name (e.g. an unmapped reference) is not
      // renamed to its container.
      const owner =
        node.type === null
          ? chain
              .slice(
                0,
                chain.findIndex((item) => item.type === 'DEVC/K') < 0
                  ? chain.length
                  : chain.findIndex((item) => item.type === 'DEVC/K'),
              )
              .find((item) => item.type && item.name)
          : undefined;
      const inheritedPackage = chain
        .map((item) =>
          item.type === 'DEVC/K' ? item.name || item.package : item.package,
        )
        .find((name) => name !== null);
      return {
        uri: node.uri,
        object_type: owner?.type ?? node.type,
        object_name: owner?.name ?? node.name,
        package: owner?.package ?? node.package ?? inheritedPackage ?? null,
      };
    });
}

liveSuite(['onprem', 'cloud'], 'Structured answers', () => {
  servedSuite(tools.map((tool) => tool.name))(
    'Read-only structured contracts',
    () => {
      it('GetWhereUsed at every detail preserves each owner field SAP supplies', async () => {
        const args = {
          object_name: configured('where_used_name'),
          object_type: configured('where_used_type'),
        };
        const raw = await liveCall(GetWhereUsed.name, {
          ...args,
          detail: 'raw',
        });
        assert.equal(raw.isError, false);
        const { answer: wire } = await checkedAnswer(
          GetWhereUsed.outputSchema,
          raw,
        );
        assert.equal(wire.kind, 'raw');
        const expected = rawOwners(
          wire.data.responses.map((response) => response.body),
        );
        assert.ok(
          expected.length > 0,
          'The configured target must have references',
        );
        for (const detail of ['terse', 'medium', 'full'] as const) {
          const { answer } = await read(GetWhereUsed, { ...args, detail });
          assert.equal(answer.kind, 'answer');
          assert.equal(answer.detail, detail);
          assert.equal(answer.data.queries.length, 1);
          const query = answer.data.queries[0];
          assert.ok(query);
          const usage = query.items.filter((row) => row.role === 'result');
          const containers = query.items.filter(
            (row) => row.role === 'container',
          );
          assert.ok(
            usage.length > 0,
            'The configured target must have references',
          );
          assert.equal(
            usage.length,
            expected.length,
            `${detail}: all SAP usages retained`,
          );
          const byUri = new Map<string, typeof expected>();
          for (const owner of expected) {
            const matches = byUri.get(owner.uri);
            if (matches) matches.push(owner);
            else byUri.set(owner.uri, [owner]);
          }
          for (const row of usage) {
            assert.notEqual(row.usage_information, undefined);
            assert.ok(
              row.reference_uri,
              `${detail}: reference address retained`,
            );
            const owner = byUri.get(row.reference_uri)?.shift();
            assert.ok(owner, `${detail}: no SAP usage at ${row.reference_uri}`);
            for (const field of [
              'object_type',
              'object_name',
              'package',
            ] as const)
              assert.equal(
                row[field],
                owner[field],
                `${detail}: ${field} at ${row.reference_uri}`,
              );
          }
          for (const matches of byUri.values()) assert.equal(matches.length, 0);
          assert.equal(query.totals.items, usage.length);
          assert.equal(query.totals.usage_rows, usage.length);
          assert.equal(query.totals.containers, containers.length);
          assert.equal(typeof query.totals.references_sap, 'number');
          assert.equal(typeof query.totals.references_returned, 'number');
          if (detail === 'terse') assert.equal(containers.length, 0);
          else
            assert.ok(
              containers.length > 0,
              'Medium/full retain container records',
            );
        }
      });

      it('GetPackageContents lists the configured class in its package', async () => {
        const package_name = await classPackage();
        const { answer } = await read(GetPackageContents, {
          package_name,
          detail: 'terse',
        });
        assert.equal(answer.kind, 'answer');
        const pkg = answer.data.packages.find(
          (item) => item.package_name === package_name,
        );
        assert.ok(pkg);
        assert.ok(
          pkg.items.some(
            (item) =>
              item.object_name === configured('class_name') &&
              item.package === package_name,
          ),
        );
      });

      it('SearchObject returns the named class', async () => {
        const { answer } = await read(SearchObject, {
          object_name: configured('class_name'),
          object_type: 'CLAS/OC',
          detail: 'terse',
        });
        assert.equal(answer.kind, 'answer');
        assert.ok(
          answer.data.items.some(
            (item) => item.object_name === configured('class_name'),
          ),
        );
      });

      it('GetObjectsByType returns the class folder items', async () => {
        const parent_name = await classPackage();
        const parent_type = 'DEVC/K';
        // The low-level root reader is not a served core tool. Discover the
        // node ID through the suite's own connection, then call the served tool.
        const { answer: root } = await checkedAnswer(
          GetNodeStructure.outputSchema,
          await handleGetNodeStructure(
            { connection: liveConnection() },
            { parent_name, parent_type, detail: 'terse' },
          ),
        );
        assert.equal(root.kind, 'answer');
        const folder = root.data.items.find(
          (item) =>
            item.object_type === 'CLAS/OC' && item.node_id !== undefined,
        );
        assert.ok(folder?.node_id, 'The package must have a class folder');
        const { answer } = await read(GetObjectsByType, {
          parent_name,
          parent_tech_name: parent_name,
          parent_type,
          node_id: folder.node_id,
        });
        assert.equal(answer.kind, 'answer');
        assert.ok(
          answer.data.items.some(
            (item) =>
              item.object_name === configured('class_name') &&
              item.role === 'result',
          ),
        );
      });

      for (const [definition, key] of [
        [GetTable, 'table_name'],
        [GetClass, 'class_name'],
      ] as const) {
        it(`${definition.name} source, metadata and size`, async () => {
          const args = { [key]: configured(key) };
          // The two schemas have identical source/metadata/size discriminants.
          const source =
            definition.name === 'GetClass'
              ? (await read(GetClass, { ...args, part: 'source' })).answer
              : (await read(GetTable, { ...args, part: 'source' })).answer;
          const metadata =
            definition.name === 'GetClass'
              ? (await read(GetClass, { ...args, part: 'metadata' })).answer
              : (await read(GetTable, { ...args, part: 'metadata' })).answer;
          const size =
            definition.name === 'GetClass'
              ? (await read(GetClass, { ...args, part: 'size' })).answer
              : (await read(GetTable, { ...args, part: 'size' })).answer;
          assert.equal(source.kind, 'answer');
          assert.equal(source.data.part, 'source');
          assert.equal(metadata.kind, 'answer');
          assert.equal(metadata.data.part, 'metadata');
          assert.ok(metadata.data.metadata.length > 0);
          assert.equal(size.kind, 'answer');
          assert.equal(size.data.part, 'size');
          assert.equal(
            size.data.bytes,
            Buffer.byteLength(source.data.source_part.text, 'utf8'),
          );
          assert.equal(
            size.data.source_hash,
            source.data.source_part.source_hash,
          );
          assert.equal(size.data.lines, source.data.line_count);
        });
      }

      it('GetObjectOutline standard/kinds/parts and GetSourcePart round-trip', async () => {
        const class_name = configured('class_name');
        const object = { object_type: 'CLAS/OC', object_name: class_name };
        const { answer: source } = await read(GetClass, { class_name });
        assert.equal(source.kind, 'answer');
        assert.equal(source.data.part, 'source');
        const whole = source.data.source_part;
        const { answer: standard } = await read(GetObjectOutline, object);
        assert.equal(standard.kind, 'answer');
        assert.equal(standard.data.view, 'standard');
        assert.ok(standard.data.items.length > 0);
        const { answer: kinds } = await read(GetObjectOutline, {
          ...object,
          view: 'kinds',
        });
        assert.equal(kinds.kind, 'answer');
        assert.equal(kinds.data.view, 'kinds');
        assert.ok(kinds.data.kinds.length > 0);
        const { answer: parts } = await read(GetObjectOutline, {
          ...object,
          view: 'parts',
        });
        assert.equal(parts.kind, 'answer');
        assert.equal(parts.data.view, 'parts');
        const member = parts.data.elements.find(
          (item) =>
            item.readable &&
            item.ref !== undefined &&
            item.address?.side === 'implementation' &&
            item.include === whole.include,
        );
        assert.ok(
          member?.ref && member.address,
          'A readable implementation in the main source is required',
        );
        const { answer } = await read(GetSourcePart, {
          ...object,
          targets: [{ ref: member.ref }],
        });
        assert.equal(answer.kind, 'answer');
        assert.equal(answer.data.errors.length, 0);
        assert.equal(answer.data.parts.length, 1);
        const located = answer.data.parts[0];
        assert.ok(located);
        assert.deepEqual(located.address, member.address);
        assert.equal(located.include, whole.include);
        assert.equal(located.source_hash, whole.source_hash);
      });

      it('stdio publishes structured answers only with --structured-content', async (t) => {
        const cfg = loadTestConfig();
        if (getHardModeConfig(cfg).transport !== 'stdio') {
          t.skip('Structured-content launch flag requires stdio hard mode');
          return;
        }
        const args = { class_name: configured('class_name'), part: 'source' };
        const content = await handlerContent(GetClass.name, args);
        for (const enabled of [false, true]) {
          const server = await createHardModeClient(
            'full',
            cfg,
            enabled ? ['--structured-content'] : [],
          );
          try {
            const tool = (await server.listTools()).find(
              (item) => item.name === GetClass.name,
            );
            assert.ok(tool);
            assert.equal(tool.outputSchema !== undefined, enabled);
            const result = await server.call(GetClass.name, args);
            assert.equal(result.isError, false);
            assert.deepEqual(result.content, content);
            assert.equal(result.structuredContent !== undefined, enabled);
            if (enabled) {
              // The actual listing may additionally include deferred-answer arms.
              assert.ok(tool.outputSchema);
              await checkedAnswer(GetClass.outputSchema, result);
              await checkedPublishedAnswer(tool, result);
            }
          } finally {
            await server.close();
          }
        }
      });
    },
  );
});
