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
  assertMediumText,
  assertTerseText,
  checkedAnswer,
  checkedPublishedAnswer,
  typedArm,
} from '../../unit/structuredAnswers/checkAnswer';
import {
  configuredSystemKind,
  getTestCase,
  loadTestConfig,
} from '../helpers/configHelpers';
import {
  type LiveAnswer,
  liveCall,
  liveConnection,
  liveSuite,
  type ToolArgs,
} from '../helpers/live';
import { createHardModeClient } from '../helpers/testers/hardMode';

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

async function checkRead<S extends z.ZodObject>(
  definition: Definition<S>,
  result: LiveAnswer,
  args: ToolArgs,
) {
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

liveSuite(
  ['onprem', 'cloud'],
  'Structured answers',
  () => {
    it('GetWhereUsed at every detail preserves each owner field SAP supplies', async () => {
      const object_name = configured('where_used_name');
      assert.equal(
        configured('where_used_type'),
        'CLAS/OC',
        'Use a class with usages',
      );
      const raw = await liveCall('GetWhereUsed', {
        object_name,
        object_type: 'CLAS/OC',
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
      const terse = await liveCall('GetWhereUsed', {
        object_name,
        object_type: 'CLAS/OC',
        detail: 'terse',
      });
      const medium = await liveCall('GetWhereUsed', {
        object_name,
        object_type: 'CLAS/OC',
        detail: 'medium',
      });
      const full = await liveCall('GetWhereUsed', {
        object_name,
        object_type: 'CLAS/OC',
        detail: 'full',
      });
      for (const [detail, result] of [
        ['terse', terse],
        ['medium', medium],
        ['full', full],
      ] as const) {
        const { answer } = await checkRead(GetWhereUsed, result, {
          object_name,
          object_type: 'CLAS/OC',
          detail,
        });
        if (detail === 'terse') {
          // At terse the structured answer is the terse text, nothing more.
          assertTerseText(result);
          continue;
        }
        if (detail === 'medium') {
          // At medium the structured answer is the medium text's answer.
          assertMediumText(result);
          continue;
        }
        assert.ok(answer.kind === 'answer' && answer.detail === 'full');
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
          assert.ok(row.reference_uri, `${detail}: reference address retained`);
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
        assert.ok(
          containers.length > 0,
          'Medium/full retain container records',
        );
      }
    });

    it('GetPackageContents lists the configured class in its package', async () => {
      const package_name = await classPackage();
      const result = await liveCall('GetPackageContents', {
        package_name,
        detail: 'full',
      });
      const { answer } = await checkRead(GetPackageContents, result, {
        package_name,
        detail: 'full',
      });
      assert.ok(answer.kind === 'answer' && answer.detail === 'full');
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
      const result = await liveCall('SearchObject', {
        object_name: configured('class_name'),
        object_type: 'CLAS/OC',
        detail: 'full',
      });
      const { answer } = await checkRead(SearchObject, result, {
        object_name: configured('class_name'),
        object_type: 'CLAS/OC',
        detail: 'full',
      });
      assert.ok(answer.kind === 'answer' && answer.detail === 'full');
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
          { parent_name, parent_type, detail: 'full' },
        ),
      );
      assert.ok(root.kind === 'answer' && root.detail === 'full');
      const folder = root.data.items.find(
        (item) => item.object_type === 'CLAS/OC' && item.node_id !== undefined,
      );
      assert.ok(folder?.node_id, 'The package must have a class folder');
      const result = await liveCall('GetObjectsByType', {
        parent_name,
        parent_tech_name: parent_name,
        parent_type,
        node_id: folder.node_id,
      });
      const { answer } = await checkRead(GetObjectsByType, result, {
        parent_name,
        parent_tech_name: parent_name,
        parent_type,
        node_id: folder.node_id,
      });
      // It answers its terse list alone: the structured answer is that text.
      assert.equal(answer.kind, 'answer');
      assert.ok(assertTerseText(result).includes(configured('class_name')));
    });

    it('GetTable source, metadata and size', async () => {
      const table_name = configured('table_name');
      const sourceResult = await liveCall('GetTable', {
        table_name,
        part: 'source',
      });
      const { answer: source } = await checkRead(GetTable, sourceResult, {
        table_name,
        part: 'source',
      });
      const metadataResult = await liveCall('GetTable', {
        table_name,
        part: 'metadata',
      });
      const { answer: metadata } = await checkRead(GetTable, metadataResult, {
        table_name,
        part: 'metadata',
      });
      const sizeResult = await liveCall('GetTable', {
        table_name,
        part: 'size',
      });
      const { answer: size } = await checkRead(GetTable, sizeResult, {
        table_name,
        part: 'size',
      });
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
      assert.equal(size.data.source_hash, source.data.source_part.source_hash);
      assert.equal(size.data.lines, source.data.line_count);
    });

    it('GetClass source, metadata and size', async () => {
      const class_name = configured('class_name');
      const sourceResult = await liveCall('GetClass', {
        class_name,
        part: 'source',
      });
      const { answer: source } = await checkRead(GetClass, sourceResult, {
        class_name,
        part: 'source',
      });
      const metadataResult = await liveCall('GetClass', {
        class_name,
        part: 'metadata',
      });
      const { answer: metadata } = await checkRead(GetClass, metadataResult, {
        class_name,
        part: 'metadata',
      });
      const sizeResult = await liveCall('GetClass', {
        class_name,
        part: 'size',
      });
      const { answer: size } = await checkRead(GetClass, sizeResult, {
        class_name,
        part: 'size',
      });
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
      assert.equal(size.data.source_hash, source.data.source_part.source_hash);
      assert.equal(size.data.lines, source.data.line_count);
    });

    it('GetObjectOutline standard/kinds/parts and GetSourcePart round-trip', async () => {
      const class_name = configured('class_name');
      const object = { object_type: 'CLAS/OC', object_name: class_name };
      const sourceResult = await liveCall('GetClass', {
        class_name,
        part: 'source',
      });
      const { answer: source } = await checkRead(GetClass, sourceResult, {
        class_name,
        part: 'source',
      });
      assert.equal(source.kind, 'answer');
      assert.equal(source.data.part, 'source');
      const whole = source.data.source_part;
      const standardResult = await liveCall('GetObjectOutline', {
        object_type: 'CLAS/OC',
        object_name: class_name,
        detail: 'full',
      });
      const { answer: standard } = await checkRead(
        GetObjectOutline,
        standardResult,
        { ...object, detail: 'full' },
      );
      assert.ok(
        standard.kind === 'answer' &&
          typedArm(standard) &&
          'view' in standard.data,
      );
      assert.equal(standard.data.view, 'standard');
      assert.ok(standard.data.items.length > 0);
      const kindsResult = await liveCall('GetObjectOutline', {
        object_type: 'CLAS/OC',
        object_name: class_name,
        view: 'kinds',
      });
      const { answer: kinds } = await checkRead(GetObjectOutline, kindsResult, {
        ...object,
        view: 'kinds',
      });
      assert.ok(
        kinds.kind === 'answer' && typedArm(kinds) && 'view' in kinds.data,
      );
      assert.equal(kinds.data.view, 'kinds');
      assert.ok(kinds.data.kinds.length > 0);
      const partsResult = await liveCall('GetObjectOutline', {
        object_type: 'CLAS/OC',
        object_name: class_name,
        view: 'parts',
      });
      const { answer: parts } = await checkRead(GetObjectOutline, partsResult, {
        ...object,
        view: 'parts',
      });
      assert.ok(
        parts.kind === 'answer' && typedArm(parts) && 'view' in parts.data,
      );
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
      const result = await liveCall('GetSourcePart', {
        object_type: 'CLAS/OC',
        object_name: class_name,
        targets: [{ ref: member.ref }],
        detail: 'full',
      });
      const { answer } = await checkRead(GetSourcePart, result, {
        ...object,
        targets: [{ ref: member.ref }],
        detail: 'full',
      });
      assert.ok(
        answer.kind === 'answer' && typedArm(answer) && 'parts' in answer.data,
      );
      assert.equal(answer.data.errors.length, 0);
      assert.equal(answer.data.parts.length, 1);
      const located = answer.data.parts[0];
      assert.ok(located?.kind === 'part');
      assert.deepEqual(located.address, member.address);
      assert.equal(located.include, whole.include);
      assert.equal(located.source_hash, whole.source_hash);
    });

    it('stdio publishes structured answers only with --structured-content', async () => {
      const cfg = loadTestConfig();
      const args = { class_name: configured('class_name'), part: 'source' };
      const content = await handlerContent(GetClass.name, args);
      for (const enabled of [false, true]) {
        const server = await createHardModeClient(
          'full',
          cfg,
          enabled ? ['--structured-content'] : [],
          'stdio',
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
  { structuredStdio: true },
);
