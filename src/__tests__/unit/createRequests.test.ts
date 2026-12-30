/**
 * What a create tool sends, run on `recordingConnection` with real
 * adt-clients code (plan D2, step 6; adt-clients 43.0.0):
 *
 * - **#348, the create language.** SAP takes a new object's original language
 *   from the request's logon language and ignores the body's (measured on the
 *   cloud). A create given `master_language` writes `adtcore:language` and
 *   `adtcore:masterLanguage` and sends `sap-language`, all that value; given
 *   none but a session language (`SAP_LANGUAGE` / `x-sap-language`), the same
 *   with the session's; given neither, it writes no language attribute and
 *   sends no `sap-language` header.
 * - **#8, an escaped description.** The description is written into the
 *   create body as an attribute value: with `&`, `<`, `>`, `"` and `'` in
 *   it, the body stays well-formed and an XML parser reads the description
 *   back whole.
 *
 * Every full `Create<Type>` and every compact `HandlerCreate` type that
 * takes `master_language`, on each variant that serves it. The create
 * request is the POST whose body writes `adtcore:description`.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { writeTypesOf } from '../../lib/compact/write/definitions';
import { listedTool, statedEnvironment } from '../../lib/listedTool';
import { resetSystemContextCache } from '../../lib/systemContext';
import { corpusBody } from '../helpers/adtCorpus';
import { INACTIVE_LIST_URL } from '../helpers/inactiveList';
import { jsonFind, listedJson } from '../helpers/listedJson';
import {
  type PinnedRequest,
  recordCase,
  servedEntries,
} from '../helpers/pinCases';
import { setSystemContext } from '../helpers/processSystemContext';
import type { SystemKind } from '../helpers/servedTools';

type Args = Readonly<Record<string, unknown>>;

/** One create: the tool, its arguments without a description or a language. */
interface CreateCase {
  readonly tool: string;
  readonly args: Args;
}

const FULL_CREATES: readonly CreateCase[] = [
  {
    tool: 'CreateBehaviorDefinition',
    args: {
      name: 'ZPIN_BDEF',
      package_name: 'ZPIN_PKG',
      root_entity: 'ZPIN_ROOT',
      implementation_type: 'Managed',
      activate: false,
    },
  },
  {
    tool: 'CreateClass',
    args: { class_name: 'ZCL_PIN', package_name: 'ZPIN_PKG' },
  },
  {
    tool: 'CreateDataElement',
    args: {
      data_element_name: 'ZPIN_DTEL',
      package_name: 'ZPIN_PKG',
    },
  },
  {
    tool: 'CreateDdl',
    args: { ddl_name: 'ZPIN_DDL', package_name: 'ZPIN_PKG' },
  },
  {
    tool: 'CreateMetadataExtension',
    args: { name: 'ZPIN_DDLX', package_name: 'ZPIN_PKG', activate: false },
  },
  {
    tool: 'CreateDomain',
    args: {
      domain_name: 'ZPIN_DOMA',
      package_name: 'ZPIN_PKG',
      activate: false,
    },
  },
  {
    tool: 'CreateFunctionGroup',
    args: {
      function_group_name: 'ZPIN_FUGR',
      package_name: 'ZPIN_PKG',
      activate: false,
    },
  },
  {
    tool: 'CreateInclude',
    args: { include_name: 'ZPIN_INCL', package_name: 'ZPIN_PKG' },
  },
  {
    tool: 'CreateInterface',
    args: { interface_name: 'ZIF_PIN', package_name: 'ZPIN_PKG' },
  },
  {
    tool: 'CreateMessageClass',
    args: { message_class_name: 'ZPIN_MSAG', package_name: 'ZPIN_PKG' },
  },
  {
    tool: 'CreatePackage',
    args: { package_name: 'ZPIN_DEVC', super_package: 'ZPIN_PKG' },
  },
  {
    tool: 'CreateProgram',
    args: { program_name: 'ZPIN_PROG', package_name: 'ZPIN_PKG' },
  },
  {
    tool: 'CreateServiceBinding',
    args: {
      service_binding_name: 'ZPIN_SRVB',
      service_definition_name: 'ZPIN_SRVD',
      package_name: 'ZPIN_PKG',
      activate: false,
    },
  },
  {
    tool: 'CreateServiceDefinition',
    args: {
      service_definition_name: 'ZPIN_SRVD',
      package_name: 'ZPIN_PKG',
      activate: false,
    },
  },
  {
    tool: 'CreateStructure',
    args: {
      structure_name: 'ZPIN_STRU',
      package_name: 'ZPIN_PKG',
      fields: [{ name: 'FIELD1', data_type: 'CHAR', length: 10 }],
      activate: false,
    },
  },
  {
    tool: 'CreateTable',
    args: { table_name: 'ZPIN_TABL', package_name: 'ZPIN_PKG' },
  },
];

/** HandlerWrite `create`'s types that take `master_language`, each with its name argument. */
const COMPACT_CREATES: readonly CreateCase[] = [
  {
    object_type: 'PACKAGE',
    object_name: 'ZPIN_DEVC',
    super_package: 'ZPIN_PKG',
  },
  { object_type: 'DOMAIN', object_name: 'ZPIN_DOMA' },
  { object_type: 'DATA_ELEMENT', object_name: 'ZPIN_DTEL' },
  { object_type: 'TABLE', object_name: 'ZPIN_TABL' },
  { object_type: 'STRUCTURE', object_name: 'ZPIN_STRU' },
  { object_type: 'TABLE_TYPE', object_name: 'ZPIN_TTYP' },
  { object_type: 'DDL', object_name: 'ZPIN_DDL' },
  { object_type: 'SERVICE_DEFINITION', object_name: 'ZPIN_SRVD' },
  {
    object_type: 'SERVICE_BINDING',
    object_name: 'ZPIN_SRVB',
    service_definition_name: 'ZPIN_SRVD',
  },
  { object_type: 'CLASS', object_name: 'ZCL_PIN' },
  { object_type: 'PROGRAM', object_name: 'ZPIN_PROG' },
  { object_type: 'INCLUDE', object_name: 'ZPIN_INCL' },
  { object_type: 'INTERFACE', object_name: 'ZIF_PIN' },
  { object_type: 'FUNCTION_GROUP', object_name: 'ZPIN_FUGR' },
  {
    object_type: 'BEHAVIOR_DEFINITION',
    object_name: 'ZPIN_BDEF',
    implementation_type: 'Managed',
  },
  { object_type: 'METADATA_EXTENSION', object_name: 'ZPIN_DDLX' },
].map((args) => ({
  tool: 'HandlerWrite',
  args: {
    action: 'create',
    ...args,
    ...(args.object_type !== 'PACKAGE' && { package_name: 'ZPIN_PKG' }),
  },
}));

const VARIANTS: readonly SystemKind[] = ['onprem', 'cloud'];

/** The data element create's answers, by request: its metadata read a corpus document. */
const DATA_ELEMENT_ANSWERS = [
  undefined,
  undefined,
  undefined,
  { data: corpusBody('read-metadata-data-element--01-ddic-dataelements') },
];

/** Whether `variant` serves `c`: its tool, and for `HandlerCreate` its type. */
function serves(variant: SystemKind, c: CreateCase): boolean {
  const entry = servedEntries(variant).get(c.tool);
  if (entry === undefined) return false;
  const type = c.args.object_type;
  if (typeof type !== 'string') return true;
  const listed = listedTool(entry.toolDefinition, statedEnvironment(variant));
  if (!listed.listed) return false;
  const values = jsonFind(listedJson(listed.inputSchema), 'object_type')?.enum;
  // HandlerWrite's object_type lists every action's types: create's alone count.
  const created =
    c.tool !== 'HandlerWrite' ||
    writeTypesOf('create', variant).some((each) => each === type);
  return created && values?.includes(type) === true;
}

/** Each case on each variant that serves it, with its test name. */
function served(cases: readonly CreateCase[]) {
  return cases.flatMap((c) =>
    VARIANTS.filter((variant) => serves(variant, c)).map((variant) => ({
      name: `${c.tool}${typeof c.args.object_type === 'string' ? ` ${c.args.object_type}` : ''} (${variant})`,
      variant,
      c,
    })),
  );
}

const FULL = served(FULL_CREATES);
const COMPACT = served(COMPACT_CREATES);

/** The requests `c` sends on `variant` with `extra` among its arguments. */
async function sent(
  c: CreateCase,
  variant: SystemKind,
  extra: Args,
): Promise<PinnedRequest[]> {
  const recording = await recordCase({
    tool: c.tool,
    variant,
    stand: 'recording',
    args: { ...c.args, ...extra },
    expected: 'none',
  });
  return recording.requests;
}

/** The create request: the one POST whose body writes `adtcore:description`. */
function createOf(requests: readonly PinnedRequest[]): PinnedRequest {
  const creates = requests.filter(
    (request) =>
      request.method === 'POST' &&
      request.body?.includes('adtcore:description=') === true,
  );
  const [only] = creates;
  if (only === undefined || creates.length !== 1) {
    throw new Error(
      `${creates.length} create requests; sent:\n${JSON.stringify(requests, null, 2)}`,
    );
  }
  return only;
}

/** The value of the header `name` in `request`, its name in any case. */
function headerOf(request: PinnedRequest, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(request.headers)) {
    if (key.toLowerCase() === lower) return value;
  }
  return undefined;
}

/** The language attributes and header `request` carries. */
function languageOf(request: PinnedRequest) {
  const body = request.body ?? '';
  return {
    language: body.includes('adtcore:language='),
    masterLanguage: body.includes('adtcore:masterLanguage='),
    header: headerOf(request, 'sap-language'),
  };
}

const ALL = [...FULL, ...COMPACT];

let savedLanguage: string | undefined;
beforeEach(() => {
  savedLanguage = process.env.SAP_LANGUAGE;
  delete process.env.SAP_LANGUAGE;
  // A create states its responsible person: from the settings here.
  setSystemContext({ responsible: 'PIN_RESPONSIBLE' });
});
afterEach(() => {
  resetSystemContextCache();
  if (savedLanguage === undefined) delete process.env.SAP_LANGUAGE;
  else process.env.SAP_LANGUAGE = savedLanguage;
});

describe('a create states its language once (#348)', () => {
  it('runs every create that takes master_language on a variant', () => {
    {
      const actual = FULL.map((each) => each.c.tool);
      for (const expected of FULL_CREATES.map((c) => c.tool)) {
        assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
      }
    }
    assert.deepStrictEqual(
      COMPACT_CREATES.filter((c) => !COMPACT.some((each) => each.c === c)).map(
        (c) => c.args.object_type,
      ),
      [],
    );
  });

  for (const { name, c, variant } of ALL) {
    it(`${name}: master_language given — body and header carry it`, async () => {
      const create = createOf(
        await sent(c, variant, {
          description: 'Pin language',
          master_language: 'DE',
        }),
      );
      assert.ok(create.body?.includes('adtcore:language="DE"'));
      assert.ok(create.body?.includes('adtcore:masterLanguage="DE"'));
      assert.equal(headerOf(create, 'sap-language'), 'DE');
    });
  }

  for (const { name, c, variant } of ALL) {
    it(`${name}: the session language — body and header carry it`, async () => {
      setSystemContext({ masterLanguage: 'FR' });
      const create = createOf(
        await sent(c, variant, { description: 'Pin language' }),
      );
      assert.ok(create.body?.includes('adtcore:language="FR"'));
      assert.ok(create.body?.includes('adtcore:masterLanguage="FR"'));
      assert.equal(headerOf(create, 'sap-language'), 'FR');
    });
  }

  for (const { name, c, variant } of ALL) {
    it(`${name}: no language anywhere — neither attribute nor header`, async () => {
      const requests = await sent(c, variant, { description: 'Pin language' });
      createOf(requests);
      for (const request of requests) {
        assert.deepStrictEqual(languageOf(request), {
          language: false,
          masterLanguage: false,
          header: undefined,
        });
      }
    });
  }
});

/** A description holding every character an attribute value escapes. */
const ESCAPED_DESCRIPTION = `Pin & <esc> "q" 'a'`;

/** The root element's `adtcore:description` of `body`, read by an XML parser. */
function rootDescription(body: string | undefined): unknown {
  const text = body ?? '';
  assert.equal(XMLValidator.validate(text), true);
  const parsed: unknown = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@',
  }).parse(text);
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const root = Object.entries(parsed).find(([name]) => !name.startsWith('?'));
  const element = root?.[1];
  if (typeof element !== 'object' || element === null) return undefined;
  return Reflect.get(element, '@adtcore:description');
}

/**
 * `CreateTable` and `HandlerCreate` `TABLE` write the table's name as its
 * description: the table's description is its DDL source's
 * (`handleCreateTable.ts`), so there is nothing of the caller's to escape.
 */
const DESCRIBED = ALL.filter(
  ({ c }) => c.tool !== 'CreateTable' && c.args.object_type !== 'TABLE',
);

describe('a create escapes its description (#8)', () => {
  for (const { name, c, variant } of DESCRIBED) {
    it(`${name}: the body is well-formed and the description whole`, async () => {
      const create = createOf(
        await sent(c, variant, {
          description: ESCAPED_DESCRIPTION,
          master_language: 'EN',
        }),
      );
      assert.equal(rootDescription(create.body), ESCAPED_DESCRIPTION);
    });
  }
});

/** What `master_language` does, as every create lists it. */
const MASTER_LANGUAGE_WORDS =
  "Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.";

describe('master_language says what a create does with it', () => {
  for (const { tool, variant } of [
    ...FULL_CREATES.map((c) => c.tool),
    'HandlerWrite',
  ].flatMap((tool) =>
    VARIANTS.filter((variant) => servedEntries(variant).has(tool)).map(
      (variant) => ({ tool, variant }),
    ),
  )) {
    it(`${tool} (${variant})`, () => {
      const entry = servedEntries(variant).get(tool);
      if (entry === undefined) throw new Error(`${variant} lists no ${tool}`);
      const listed = listedTool(
        entry.toolDefinition,
        statedEnvironment(variant),
      );
      if (!listed.listed) throw new Error(`${variant} lists no ${tool}`);
      assert.equal(
        jsonFind(listedJson(listed.inputSchema), 'master_language')
          ?.description,
        // HandlerWrite's field words name the action that takes the field.
        tool === 'HandlerWrite'
          ? `create: ${MASTER_LANGUAGE_WORDS}`
          : MASTER_LANGUAGE_WORDS,
      );
    });
  }
});

/**
 * `CreateDataElement` declares no `activate`, and its create always
 * activates: the last request it sends is the data element's activation.
 * SAP's answers are real corpus documents where the chain reads one.
 */
describe('CreateDataElement activates what it created', () => {
  for (const variant of VARIANTS.filter((v) =>
    servedEntries(v).has('CreateDataElement'),
  )) {
    it(format('%s', variant), async () => {
      const recording = await recordCase({
        tool: 'CreateDataElement',
        variant,
        stand: 'recording',
        args: {
          data_element_name: 'ZPIN_DTEL',
          package_name: 'ZPIN_PKG',
          description: 'Pin activation',
        },
        answers: DATA_ELEMENT_ANSWERS,
        expected: 'none',
      });
      const requests = recording.requests;
      // The last write; the list of inactive objects is read after it.
      const last = requests[requests.length - 2];
      assert.equal(requests[requests.length - 1]?.url, INACTIVE_LIST_URL);
      assert.equal(last?.method, 'POST');
      assert.equal(last?.url.startsWith('/sap/bc/adt/activation?'), true);
      assert.ok(last?.body?.includes('adtcore:name="ZPIN_DTEL"'));
    });
  }
});
