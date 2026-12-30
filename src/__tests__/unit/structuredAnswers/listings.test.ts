import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  handleGetPackageContents,
  TOOL_DEFINITION as PackageContents,
} from '../../../handlers/package/readonly/handleGetPackageContents';
import {
  handleGetObjectsByType,
  TOOL_DEFINITION as ObjectsByType,
} from '../../../handlers/search/readonly/handleGetObjectsByType';
import {
  handleSearchObject,
  TOOL_DEFINITION as SearchObject,
} from '../../../handlers/search/readonly/handleSearchObject';
import {
  handleGetWhereUsed,
  TOOL_DEFINITION as WhereUsed,
} from '../../../handlers/system/readonly/handleGetWhereUsed';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../lib/batch/availability';
import { BaseHandlerGroup, defineTool } from '../../../lib/handlers';
import type {
  HandlerContext,
  HandlerEntry,
} from '../../../lib/handlers/interfaces';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { recordingConnection } from '../../helpers/recordingConnection';
import {
  assertMediumText,
  assertTerseText,
  checkedAnswer,
  rejectsAnswer,
} from './checkAnswer';

function context(answers: { data: string; status?: number }[]) {
  const connection = recordingConnection(answers);
  declareSystemKind(connection, 'onprem');
  const batchAvailability = createBatchAvailability();
  batchAvailability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return { connection, logger: undefined, batchAvailability };
}

const searchDocument = corpusBody(
  'read-package-quick-search-mask--01-quick-search',
);
const references = corpusBody(
  'read-where-used-list-structure--01-informationsystem-usagereferences',
);
const refused = {
  status: 403,
  data: '<exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionNotAuthorized"/><message lang="EN">no authorization</message></exc:exception>',
};
const nodeArgs = {
  parent_name: 'PACKAGE',
  parent_tech_name: 'PACKAGE',
  parent_type: 'DEVC/K',
  node_id: '29',
};
const nodeDocument =
  '<?xml version="1.0"?><asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT/></DATA></asx:values></asx:abap>';

describe('structured listing contracts', () => {
  it('where-used resolves owners and packages from SAP nodes, retaining only genuinely absent fields as null', async () => {
    // Sanitized shapes measured on premise: methods with no type, typed
    // references without packageRef, and a WEBI mapping error without a name
    // or package. Additional linked nodes exercise transitive recovery.
    const rows: Array<{
      uri: string;
      parent?: string;
      type?: string;
      name?: string;
      pkg?: string;
      usage?: boolean;
    }> = [
      { uri: '/package', type: 'DEVC/K', name: 'PACKAGE', pkg: 'PACKAGE' },
      {
        uri: '/class',
        parent: '/package',
        type: 'CLAS/OC',
        name: 'CLASS',
        pkg: 'PACKAGE',
      },
      {
        uri: '/class#method',
        parent: '/class',
        name: 'METHOD',
        pkg: 'PACKAGE',
        usage: true,
      },
      { uri: '/interface', type: 'INTF/OI', name: 'INTERFACE', pkg: 'PACKAGE' },
      {
        uri: '/interface#method',
        parent: '/interface',
        name: 'METHOD',
        usage: true,
      },
      { uri: '/group', type: 'FUGR/F', name: 'GROUP' },
      {
        uri: '/group/module',
        parent: '/group',
        type: 'FUGR/FF',
        name: 'MODULE',
        usage: true,
      },
      { uri: '/program', type: 'PROG/P', name: 'PROGRAM', usage: true },
      { uri: '/doc', type: 'SE61/DC', name: 'DOCUMENT', usage: true },
      { uri: '/application', type: 'WAPA/WO', name: 'APPLICATION' },
      {
        uri: '/application/page',
        parent: '/application',
        type: 'WAPA/WG',
        name: 'PAGE',
        usage: true,
      },
      { uri: '/test', type: 'ECAT/GE', name: 'TEST', usage: true },
      { uri: '/uri/mapping/error/WEBI/3I/', type: 'WEBI/3I', usage: true },
      {
        uri: '/linked-group',
        parent: '/package',
        type: 'FUGR/F',
        name: 'LINKED_GROUP',
      },
      {
        uri: '/linked-group/module',
        parent: '/linked-group',
        type: 'FUGR/FF',
        name: 'LINKED_MODULE',
        usage: true,
      },
      {
        uri: '/linked-class',
        parent: '/package',
        type: 'CLAS/OC',
        name: 'LINKED_CLASS',
      },
      {
        uri: '/linked-class/section',
        parent: '/linked-class',
        name: 'SECTION',
      },
      {
        uri: '/linked-class#method',
        parent: '/linked-class/section',
        name: 'METHOD',
        usage: true,
      },
    ];
    const document = `<usagereferences:usageReferenceResult numberOfResults="10" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects>${rows
      .map(
        (row) =>
          `<usagereferences:referencedObject uri="${row.uri}"${row.parent ? ` parentUri="${row.parent}"` : ''}${row.usage ? ' usageInformation="gradeDirect,includeProductive"' : ''}><usagereferences:adtObject xmlns:adtcore="http://www.sap.com/adt/core"${row.type ? ` adtcore:type="${row.type}"` : ''}${row.name ? ` adtcore:name="${row.name}"` : ''}>${row.pkg ? `<adtcore:packageRef adtcore:name="${row.pkg}" adtcore:type="DEVC/K"/>` : ''}</usagereferences:adtObject></usagereferences:referencedObject>`,
      )
      .join(
        '',
      )}</usagereferences:referencedObjects></usagereferences:usageReferenceResult>`;
    const expected = [
      ['/class#method', 'CLAS/OC', 'CLASS', 'PACKAGE'],
      ['/interface#method', 'INTF/OI', 'INTERFACE', 'PACKAGE'],
      ['/group/module', 'FUGR/FF', 'MODULE', null],
      ['/program', 'PROG/P', 'PROGRAM', null],
      ['/doc', 'SE61/DC', 'DOCUMENT', null],
      ['/application/page', 'WAPA/WG', 'PAGE', null],
      ['/test', 'ECAT/GE', 'TEST', null],
      ['/uri/mapping/error/WEBI/3I/', 'WEBI/3I', null, null],
      ['/linked-group/module', 'FUGR/FF', 'LINKED_MODULE', 'PACKAGE'],
      ['/linked-class#method', 'CLAS/OC', 'LINKED_CLASS', 'PACKAGE'],
    ];
    for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
      const ctx = context([{ data: document }]);
      const result = await handleGetWhereUsed(ctx, {
        object_name: 'TARGET',
        object_type: 'CLAS/OC',
        detail,
      });
      assert.equal(result.isError, false);
      const { answer } = await checkedAnswer(WhereUsed.outputSchema, result);
      assert.equal(ctx.connection.requests.length, 1);
      if (detail === 'raw') {
        assert.equal(answer.kind, 'raw');
        assert.deepEqual(answer.data.responses, [
          { status: 200, body: document },
        ]);
        continue;
      }
      if (detail === 'terse') {
        assertTerseText(result);
        continue;
      }
      if (detail === 'medium') {
        assertMediumText(result);
        continue;
      }
      assert.ok(answer.kind === 'answer' && answer.detail === 'full');
      const query = answer.data.queries[0];
      assert.ok(query);
      const usages = query.items.filter((row) => row.role === 'result');
      assert.deepEqual(
        usages.map((row) => [
          row.reference_uri,
          row.object_type,
          row.object_name,
          row.package,
        ]),
        expected,
      );
      assert.equal(query.totals.usage_rows, expected.length);
      const method = usages.find(
        (row) => row.reference_uri === '/linked-class#method',
      );
      assert.equal(method?.uri, '/linked-class');
      assert.equal(method?.parent_uri, '/linked-class/section');
      assert.equal(method?.element, 'METHOD');
    }
  });

  it('SearchObject preserves canonical hits at full, with one read; medium is its text', async () => {
    for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
      const ctx = context([{ data: searchDocument }]);
      const result = await handleSearchObject(ctx, {
        object_name: 'Z*',
        detail,
      });
      assert.equal(result.isError, false);
      const { answer } = await checkedAnswer(SearchObject.outputSchema, result);
      assert.equal(ctx.connection.requests.length, 1);
      if (detail === 'raw') {
        assert.ok(answer.kind === 'raw' && 'document' in answer.data);
        assert.equal(answer.data.document, searchDocument);
      } else if (detail === 'terse') {
        assertTerseText(result);
      } else if (detail === 'medium') {
        // The objects found, listed: the medium text, never the document.
        const medium = assertMediumText(result);
        assert.equal(typeof medium, 'string');
        assert.ok(!String(medium).includes('objectReference'));
      } else {
        assert.ok(answer.kind === 'answer' && answer.detail === 'full');
        // The typed hits alone: the document is the text's, not repeated.
        assert.equal(answer.data.totals.items, answer.data.items.length);
        assert.ok(answer.data.items.length > 0);
        assert.equal(Object.hasOwn(answer.data, 'document'), false);
      }
    }
  });

  it('SearchObject does not claim an unclassified whole document was an empty search', async () => {
    const ctx = context([{ data: '<html><body>not a listing</body></html>' }]);
    const result = await handleSearchObject(ctx, {
      object_name: '*',
      detail: 'full',
    });
    const { answer } = await checkedAnswer(SearchObject.outputSchema, result);
    assert.equal(answer.kind, 'answer');
    assert.equal(answer.detail, 'full');
    assert.equal(answer.data.errors[0]?.code, 'search_document_unclassified');
    assert.equal(ctx.connection.requests.length, 1);
  });

  it('GetObjectsByType accepts both formats with identical data and inconclusive empty note', async () => {
    const results = [];
    for (const format of ['parsed', 'raw']) {
      const ctx = context([{ data: nodeDocument }]);
      const result = await handleGetObjectsByType(ctx, { ...nodeArgs, format });
      const { answer } = await checkedAnswer(
        ObjectsByType.outputSchema,
        result,
      );
      assert.equal(answer.kind, 'answer');
      // Its terse list alone: the structured answer is that text.
      assertTerseText(result);
      assert.equal(ctx.connection.requests.length, 1);
      results.push(result);
    }
    assert.deepEqual(results[0], results[1]);
  });

  it('whole failures have an error arm; invalid node ID reads nothing', async () => {
    const invalid = context([]);
    const invalidResult = await handleGetObjectsByType(invalid, {
      ...nodeArgs,
      node_id: 'invalid',
    });
    const invalidAnswer = (
      await checkedAnswer(ObjectsByType.outputSchema, invalidResult)
    ).answer;
    assert.equal(invalidAnswer.kind, 'error');
    assert.equal(invalidAnswer.errors[0]?.code, 'invalid_node_id');
    assert.equal(invalid.connection.requests.length, 0);
    for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
      const search = context([refused]);
      const searchResult = await handleSearchObject(search, {
        object_name: 'TARGET',
        detail,
      });
      assert.equal(searchResult.isError, true);
      assert.equal(
        (await checkedAnswer(SearchObject.outputSchema, searchResult)).answer
          .kind,
        'error',
      );
      assert.equal(search.connection.requests.length, 1);
      const pkg = context([refused]);
      const pkgResult = await handleGetPackageContents(pkg, {
        package_name: 'PACKAGE',
        detail,
      });
      assert.equal(pkgResult.isError, true);
      assert.equal(
        (await checkedAnswer(PackageContents.outputSchema, pkgResult)).answer
          .kind,
        'error',
      );
      assert.equal(pkg.connection.requests.length, 1);
      const where = context([refused]);
      const whereResult = await handleGetWhereUsed(where, {
        object_name: 'TARGET',
        object_type: 'TABL/DS',
        detail,
      });
      assert.equal(whereResult.isError, true);
      assert.equal(
        (await checkedAnswer(WhereUsed.outputSchema, whereResult)).answer.kind,
        'error',
      );
      assert.equal(where.connection.requests.length, 1);
    }
  });

  it('where-used partial failure stays a query error at full and a call error at raw', async () => {
    const args = {
      objects: [
        { object_name: 'FIRST', object_type: 'TABL/DS' },
        { object_name: 'SECOND', object_type: 'TABL/DS' },
      ],
    };
    const fullCtx = context([{ data: references }, refused]);
    const full = await handleGetWhereUsed(fullCtx, { ...args, detail: 'full' });
    assert.equal(full.isError, false);
    const { answer } = await checkedAnswer(WhereUsed.outputSchema, full);
    assert.ok(answer.kind === 'answer' && answer.detail === 'full');
    assert.equal(answer.data.queries.length, 2);
    const failed = answer.data.queries[1];
    assert.equal(failed?.totals.references_sap, undefined);
    assert.equal(failed?.errors[0]?.object_name, 'SECOND');
    assert.equal(failed?.errors[0]?.code, 'connection');
    const rawCtx = context([{ data: references }, refused]);
    const raw = await handleGetWhereUsed(rawCtx, { ...args, detail: 'raw' });
    const parsed = await checkedAnswer(WhereUsed.outputSchema, raw);
    assert.equal(parsed.answer.kind, 'error');
    assert.equal(raw.isError, true);
    assert.deepEqual(raw.content, full.content);
    assert.deepEqual(parsed.answer.errors, failed?.errors);
    assert.deepEqual(rawCtx.connection.requests, fullCtx.connection.requests);
  });

  it('a package walk failure is its package error, and raw keeps the full failure text', async () => {
    const args = { package_names: ['FIRST', 'SECOND'] };
    const fullCtx = context([{ data: nodeDocument }, refused]);
    const full = await handleGetPackageContents(fullCtx, {
      ...args,
      detail: 'full',
    });
    assert.equal(full.isError, false);
    const { answer } = await checkedAnswer(PackageContents.outputSchema, full);
    assert.ok(answer.kind === 'answer' && answer.detail === 'full');
    assert.equal(answer.data.packages.length, 2);
    const failed = answer.data.packages[1];
    assert.equal(failed?.package_name, 'SECOND');
    assert.equal(failed?.errors[0]?.object_type, 'DEVC/K');
    assert.equal(failed?.errors[0]?.object_name, 'SECOND');
    const rawCtx = context([{ data: nodeDocument }, refused]);
    const raw = await handleGetPackageContents(rawCtx, {
      ...args,
      detail: 'raw',
    });
    const parsed = await checkedAnswer(PackageContents.outputSchema, raw);
    assert.equal(parsed.answer.kind, 'error');
    assert.equal(raw.isError, true);
    assert.deepEqual(raw.content, full.content);
    assert.deepEqual(parsed.answer.errors, failed?.errors);
    assert.deepEqual(rawCtx.connection.requests, fullCtx.connection.requests);
  });

  it('a credential refusal stops subsequent sequential queries', async () => {
    const args = {
      objects: ['FIRST', 'SECOND', 'THIRD'].map((object_name) => ({
        object_name,
        object_type: 'TABL/DS',
      })),
    };
    const ctx = context([
      { data: references },
      { ...refused, status: 401 },
      { data: references },
    ]);
    const result = await handleGetWhereUsed(ctx, args);
    assert.equal(result.isError, true);
    const { answer } = await checkedAnswer(WhereUsed.outputSchema, result);
    assert.equal(answer.kind, 'error');
    assert.equal(answer.errors[0]?.object_name, 'SECOND');
    assert.equal(answer.errors[0]?.details?.status, 401);
    assert.equal(ctx.connection.requests.length, 2);
  });

  it('a returned unfamiliar code is preserved, not normalized to a search name', async () => {
    const data =
      '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:name="OBJECT" adtcore:type="FUTURE/TYPE" adtcore:packageName="PACKAGE"/></adtcore:objectReferences>';
    for (const detail of ['terse', 'medium', 'full'] as const) {
      const ctx = context([{ data }]);
      const result = await handleSearchObject(ctx, {
        object_name: '*',
        detail,
      });
      const { answer } = await checkedAnswer(SearchObject.outputSchema, result);
      assert.equal(ctx.connection.requests.length, 1);
      if (detail === 'terse') {
        assert.ok(assertTerseText(result).includes('FUTURE/TYPE'));
        continue;
      }
      if (detail === 'medium') {
        assert.ok(
          JSON.stringify(assertMediumText(result)).includes('FUTURE/TYPE'),
        );
        continue;
      }
      assert.ok(answer.kind === 'answer' && answer.detail === 'full');
      assert.equal(answer.data.items[0]?.object_type, 'FUTURE/TYPE');
      assert.equal(answer.data.items[0]?.package, 'PACKAGE');
      assert.equal(ctx.connection.requests.length, 1);
    }
  });

  it('all schemas reject missing fields and unserved arms in both validators', async () => {
    for (const definition of [
      SearchObject,
      ObjectsByType,
      PackageContents,
      WhereUsed,
    ]) {
      const schema = definition.outputSchema;
      await rejectsAnswer(schema, {});
      await rejectsAnswer(schema, { answer: { kind: 'answer', data: {} } });
      await rejectsAnswer(schema, { answer: { kind: 'error', errors: [] } });
      await rejectsAnswer(schema, {
        answer: { kind: 'unstructured', data: {} },
      });
    }
    await rejectsAnswer(ObjectsByType.outputSchema, {
      answer: { kind: 'raw', detail: 'raw', data: { document: '' } },
    });
  });
});

class ListingGroup extends BaseHandlerGroup {
  protected groupName = 'StructuredListings';
  constructor(
    context: HandlerContext,
    private readonly entry: HandlerEntry,
  ) {
    super(context);
  }
  getHandlers() {
    return [this.entry];
  }
}

it('the actual SDK lists no schema and sends each migrated answer only with structured delivery enabled, valid by its definition’s schema', async () => {
  for (const test of [
    {
      entry: defineTool(WhereUsed, handleGetWhereUsed),
      args: { object_name: 'TARGET', object_type: 'TABL/DS' },
      data: references,
    },
    {
      entry: defineTool(PackageContents, handleGetPackageContents),
      args: { package_name: 'PACKAGE' },
      data: nodeDocument,
    },
    {
      entry: defineTool(SearchObject, handleSearchObject),
      args: { object_name: '*' },
      data: searchDocument,
    },
    {
      entry: defineTool(ObjectsByType, handleGetObjectsByType),
      args: nodeArgs,
      data: nodeDocument,
    },
  ]) {
    let legacyContent: object | undefined;
    for (const structuredContent of [false, true]) {
      const ctx = context([{ data: test.data }]);
      const fresh = context([{ data: test.data }]).connection;
      registerFreshConnectionFactory(ctx.connection, async () => fresh);
      const server = new McpServer({
        name: 'structured-listings',
        version: '1',
      });
      const client = new Client({
        name: 'structured-listing-test',
        version: '1',
      });
      new ListingGroup(
        { ...ctx, systemType: 'onprem' },
        test.entry,
      ).registerHandlers(server, { structuredContent });
      const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair();
      try {
        await Promise.all([
          client.connect(clientTransport),
          server.connect(serverTransport),
        ]);
        const listed = (await client.listTools()).tools[0];
        assert.ok(listed);
        assert.equal(listed.name, test.entry.toolDefinition.name);
        assert.equal(listed.outputSchema, undefined);
        const result = await client.callTool({
          name: listed.name,
          arguments: test.args,
        });
        assert.notEqual(result.isError, true, JSON.stringify(result));
        assert.equal(ctx.connection.requests.length + fresh.requests.length, 1);
        if (!structuredContent) {
          assert.equal(result.structuredContent, undefined);
          assert.ok(Array.isArray(result.content));
          legacyContent = result.content;
        } else {
          assert.deepEqual(result.content, legacyContent);
          assert.ok(
            test.entry.toolDefinition.outputSchema?.safeParse(
              result.structuredContent,
            ).success,
          );
        }
      } finally {
        await client.close();
        await server.close();
      }
    }
  }
});
