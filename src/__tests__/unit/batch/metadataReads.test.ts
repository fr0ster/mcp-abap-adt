/**
 * One metadata read per type, shared by the type's `Get<Type>` handler and
 * the batched walks' metadata phase (`lib/strategies/metadataReads.ts`):
 * - every `handleGet*` handler that reads metadata does it through that
 *   module, or is named here with why it does not;
 * - every type the batch reads has its handler here, and the batch part is
 *   the handler's request whole: method, URL with its query, headers, body;
 *   a type with no `Get<Type>` handler is named with the request its part
 *   sends.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import type {
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleGetBehaviorDefinition } from '../../../handlers/behavior_definition/high/handleGetBehaviorDefinition';
import { handleGetClass } from '../../../handlers/class/high/handleGetClass';
import { handleGetDataElement } from '../../../handlers/data_element/high/handleGetDataElement';
import { handleGetDdl } from '../../../handlers/ddl/high/handleGetDdl';
import { handleGetDomain } from '../../../handlers/domain/high/handleGetDomain';
import { handleGetEnhancementSpot } from '../../../handlers/enhancement/readonly/handleGetEnhancementSpot';
import { handleGetFunctionGroup } from '../../../handlers/function_group/high/handleGetFunctionGroup';
import { handleGetFunctionInclude } from '../../../handlers/function_include/readonly/handleGetFunctionInclude';
import { handleGetFunctionModule } from '../../../handlers/function_module/high/handleGetFunctionModule';
import { handleGetInterface } from '../../../handlers/interface/high/handleGetInterface';
import type { HandlerContext } from '../../../handlers/interfaces';
import { handleGetMessageClass } from '../../../handlers/message_class/high/handleGetMessageClass';
import { handleGetMetadataExtension } from '../../../handlers/metadata_extension/high/handleGetMetadataExtension';
import { handleGetPackage } from '../../../handlers/package/high/handleGetPackage';
import { handleGetProgram } from '../../../handlers/program/high/handleGetProgram';
import { handleGetServiceBinding } from '../../../handlers/service_binding/high/handleGetServiceBinding';
import { handleGetServiceDefinition } from '../../../handlers/service_definition/high/handleGetServiceDefinition';
import { handleGetStructure } from '../../../handlers/structure/high/handleGetStructure';
import { handleGetTable } from '../../../handlers/table/high/handleGetTable';
import { createBatchAvailability } from '../../../lib/batch/availability';
import {
  METADATA_READ_TYPES,
  type MetadataTarget,
  metadataKeyOf,
} from '../../../lib/strategies/metadataReads';
import { metadataDescriptions } from '../../../lib/strategies/packageWalk';
import {
  envelopeConnection,
  envelopeResponse,
  statusError,
} from '../../helpers/batchEnvelope';
import { repositoryRoot } from '../../helpers/repoRoot';
import { withinTurns } from '../../helpers/withinTurns';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

const DOC =
  '<?xml version="1.0" encoding="utf-8"?><adtcore:mainObject xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="Placeholder"/>';

const NAME = 'ZOBJ_X';
const GROUP = 'ZGRP_X';
const part = 'metadata';

type Handler = (context: HandlerContext) => Promise<unknown>;

/** Each type the batch reads: its `Get<Type>` handler, and how it is asked. */
const HANDLERS: Record<string, { file: string; call: Handler }> = {
  'CLAS/OC': {
    file: 'class/high/handleGetClass.ts',
    call: (c) => handleGetClass(c, { class_name: NAME, part }),
  },
  'INTF/OI': {
    file: 'interface/high/handleGetInterface.ts',
    call: (c) => handleGetInterface(c, { interface_name: NAME, part }),
  },
  'PROG/P': {
    file: 'program/high/handleGetProgram.ts',
    call: (c) => handleGetProgram(c, { program_name: NAME, part }),
  },
  'DDLS/DF': {
    file: 'ddl/high/handleGetDdl.ts',
    call: (c) => handleGetDdl(c, { ddl_name: NAME, part }),
  },
  'DDLX/EX': {
    file: 'metadata_extension/high/handleGetMetadataExtension.ts',
    call: (c) =>
      handleGetMetadataExtension(c, {
        metadata_extension_name: NAME,
        part,
      }),
  },
  'DOMA/DD': {
    file: 'domain/high/handleGetDomain.ts',
    call: (c) => handleGetDomain(c, { domain_name: NAME }),
  },
  'DTEL/DE': {
    file: 'data_element/high/handleGetDataElement.ts',
    call: (c) => handleGetDataElement(c, { data_element_name: NAME }),
  },
  'TABL/DT': {
    file: 'table/high/handleGetTable.ts',
    call: (c) => handleGetTable(c, { table_name: NAME, part }),
  },
  'TABL/DS': {
    file: 'structure/high/handleGetStructure.ts',
    call: (c) => handleGetStructure(c, { structure_name: NAME, part }),
  },
  'FUGR/F': {
    file: 'function_group/high/handleGetFunctionGroup.ts',
    call: (c) => handleGetFunctionGroup(c, { function_group_name: NAME, part }),
  },
  'FUGR/FF': {
    file: 'function_module/high/handleGetFunctionModule.ts',
    call: (c) =>
      handleGetFunctionModule(c, {
        function_module_name: NAME,
        function_group_name: GROUP,
        part,
      }),
  },
  'FUGR/I': {
    file: 'function_include/readonly/handleGetFunctionInclude.ts',
    call: (c) =>
      handleGetFunctionInclude(c, {
        function_group_name: GROUP,
        include_name: NAME,
        part,
      }),
  },
  'SRVD/SRV': {
    file: 'service_definition/high/handleGetServiceDefinition.ts',
    call: (c) =>
      handleGetServiceDefinition(c, {
        service_definition_name: NAME,
        part,
      }),
  },
  'SRVB/SVB': {
    file: 'service_binding/high/handleGetServiceBinding.ts',
    call: (c) =>
      handleGetServiceBinding(c, {
        service_binding_name: NAME,
        part,
      }),
  },
  'BDEF/BDO': {
    file: 'behavior_definition/high/handleGetBehaviorDefinition.ts',
    call: (c) =>
      handleGetBehaviorDefinition(c, {
        behavior_definition_name: NAME,
        part,
      }),
  },
  'DEVC/K': {
    file: 'package/high/handleGetPackage.ts',
    call: (c) => handleGetPackage(c, { package_name: NAME }),
  },
  'MSAG/N': {
    file: 'message_class/high/handleGetMessageClass.ts',
    call: (c) => handleGetMessageClass(c, { message_class_name: NAME }),
  },
  'ENHS/XSB': {
    file: 'enhancement/readonly/handleGetEnhancementSpot.ts',
    call: (c) => handleGetEnhancementSpot(c, { enhancement_spot: NAME }),
  },
};

/**
 * Types the batch reads that have no `Get<Type>` handler: the request their
 * part sends (the adt-clients `readMetadata` of the type), measured on
 * premise with the same bytes alone and inside an envelope.
 */
const WITHOUT_HANDLER: Record<
  string,
  { method: string; url: string; accept: string }
> = {
  'DCLS/DL': {
    method: 'GET',
    url: `/sap/bc/adt/acm/dcl/sources/${NAME.toLowerCase()}?version=active`,
    accept: 'application/vnd.sap.adt.dclSource+xml',
  },
};

/** Handlers that read a type above through the shared read, besides its own. */
const ALSO_SHARED: Record<string, string> = {
  'system/high/handleGetPackageTree.ts': 'DEVC/K',
  'system/low/handleGetNodeStructure.ts': 'DEVC/K',
};

/** `handleGet*` handlers with a metadata read the batch does not use, and why. */
const EXCLUDED: Record<string, string> = {
  'atc/high/handleGetCheckVariant.ts':
    "a check variant's document, read typed; the package walk does not read check variants, so the batch has no read of the type",
  'behavior_implementation/high/handleGetBehaviorImplementation.ts':
    "the behavior pool's class metadata; the walks list it as its class",
  'enhancement/readonly/handleGetEnhancementImpl.ts':
    "an enhancement implementation's metadata, the shared read; the package walk does not read implementations' metadata, so the batch has no read of the type",
  'enhancement/readonly/handleGetEnhancements.ts':
    "a probe of an include's metadata to tell an include from a program",
  'include/readonly/handleGetInclude.ts':
    "a program include's metadata, the shared read; the package walk does not read includes' metadata, so the batch has no read of the type",
  'system/readonly/handleGetTypeInfo.ts':
    'a type name read as a data element, a domain, a structure and a table type; the table type read is the shared one of GetTableType, which the batch does not use',
  'table/readonly/handleGetTableSettings.ts':
    "a table's technical settings, read typed by the declared system kind (the cloud's reading needs the AMDP flag); the package walk does not read settings, so the batch has no read of the type",
  'table_type/high/handleGetTableType.ts':
    "a table type's metadata; the package walk does not read table types, so the batch has no read of the type",
  'type_group/readonly/handleGetTypeGroup.ts':
    "a type group's metadata, the shared read; the package walk does not read type groups' metadata, so the batch has no read of the type",
  'adobe_form/readonly/handleGetAdobeForm.ts':
    "an Adobe form's metadata, the shared read; the package walk does not read Adobe forms' metadata, so the batch has no read of the type",
};

/**
 * The version each type's description is read at in the walks: the request
 * 22.0.x sent, now stated. adt-clients 39 sent `active` for a metadata read
 * without a version of a service definition, a behavior definition, a
 * function group include, a package and an access control, and no version
 * for every other type here — ADT's working area.
 */
const WALK_VERSION: Readonly<Record<string, 'active' | 'workingArea'>> = {
  'CLAS/OC': 'workingArea',
  'INTF/OI': 'workingArea',
  'PROG/P': 'workingArea',
  'DDLS/DF': 'workingArea',
  'DDLX/EX': 'workingArea',
  'DOMA/DD': 'workingArea',
  'DTEL/DE': 'workingArea',
  'TABL/DT': 'workingArea',
  'TABL/DS': 'workingArea',
  'FUGR/F': 'workingArea',
  'FUGR/FF': 'workingArea',
  'FUGR/I': 'active',
  'SRVD/SRV': 'active',
  'SRVB/SVB': 'workingArea',
  'BDEF/BDO': 'active',
  'DEVC/K': 'active',
  'MSAG/N': 'workingArea',
  'ENHS/XSB': 'workingArea',
  'DCLS/DL': 'active',
};

/** `url` with its `version` set to `version`, the rest of its query kept. */
function atVersion(url: string, version: string): string {
  const at = url.indexOf('?');
  const path = at < 0 ? url : url.slice(0, at);
  const query = new URLSearchParams(at < 0 ? '' : url.slice(at + 1));
  query.set('version', version);
  return `${path}?${query.toString()}`;
}

// From the repository root, so the compiled node:test file reads the sources.
const HANDLERS_DIR = join(repositoryRoot(__dirname), 'src', 'handlers');

/** A call of one of the shared reads (`read<Type>Metadata(`). */
const SHARED_CALL = /\bread[A-Z]\w*Metadata\(/;

function getHandlerFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return getHandlerFiles(path);
    return /^handleGet\w*\.ts$/.test(entry) ? [path] : [];
  });
}

/** The code of a file without its comment lines. */
const codeOf = (path: string) =>
  readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*');
    })
    .join('\n');

const lowerHeaders = (headers: Record<string, unknown> | undefined) =>
  Object.fromEntries(
    Object.entries(headers ?? {})
      .filter(([key]) => key.toLowerCase() !== 'content-length')
      .map(([key, value]) => [key.toLowerCase(), String(value)]),
  );

const targetOf = (type: string): MetadataTarget => ({
  type,
  name: NAME,
  ...(type === 'FUGR/FF' || type === 'FUGR/I' ? { functionGroup: GROUP } : {}),
});

/** The request the type's `Get<Type>` handler sends, on a plain connection. */
/**
 * A direct request's address with its request parameters in the query, as an
 * envelope part carries them (a service binding's version is a parameter).
 */
function withParams(url: string, params: IAbapRequestOptions['params']) {
  if (typeof params !== 'object' || params === null) return url;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.append(key, String(value));
  }
  const text = query.toString();
  if (text === '') return url;
  return `${url}${url.includes('?') ? '&' : '?'}${text}`;
}

async function handlerRequest(type: string) {
  const fake = envelopeConnection(
    () => envelopeResponse([]),
    async (): Promise<IAdtWireResponse> => ({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/xml' },
      data: DOC,
    }),
  );
  const handler = HANDLERS[type];
  if (handler === undefined) throw new Error(`no handler for ${type}`);
  await withinTurns(
    handler.call({
      connection: fake.connection,
      logger: undefined,
    }),
  );
  assert.equal(fake.directs.length, 1);
  const request = fake.directs[0];
  if (request === undefined) throw new Error('no direct request was sent');
  return {
    method: request.method,
    url: withParams(request.url, request.params),
    headers: lowerHeaders(request.headers),
    body: request.data === undefined ? '' : String(request.data),
  };
}

describe('one metadata read per type, shared by handler and batch', () => {
  it('every handleGet* metadata read goes through the shared reads, or is named with its reason', () => {
    const reading = getHandlerFiles(HANDLERS_DIR)
      .filter((path) => {
        const code = codeOf(path);
        return code.includes('.readMetadata(') || SHARED_CALL.test(code);
      })
      .map((path) => relative(HANDLERS_DIR, path).split(sep).join('/'))
      .sort();
    assert.deepStrictEqual(
      reading,
      [
        ...Object.values(HANDLERS).map((h) => h.file),
        ...Object.keys(ALSO_SHARED),
        ...Object.keys(EXCLUDED),
      ].sort(),
    );
    // Every other one reads through the shared reads, never a client's own
    // metadata member.
    const direct = reading.filter(
      (file) =>
        !(file in EXCLUDED) &&
        /\.read(Object)?Metadata\(/.test(codeOf(join(HANDLERS_DIR, file))),
    );
    assert.deepStrictEqual(direct, []);
  });

  it('the batch reads exactly the types of those handlers, and the types named without one', () => {
    assert.deepStrictEqual(
      [...METADATA_READ_TYPES].sort(),
      [...Object.keys(HANDLERS), ...Object.keys(WITHOUT_HANDLER)].sort(),
    );
  });

  for (const type of Object.keys(WITHOUT_HANDLER)) {
    it(
      format("%s: the batch part is the type's metadata request", type),
      async () => {
        const expected = WITHOUT_HANDLER[type];
        const fake = envelopeConnection((parts) =>
          envelopeResponse(
            parts.map(() => ({
              status: 200,
              statusText: 'OK',
              headers: { 'content-type': 'application/xml' },
              body: DOC,
            })),
          ),
        );
        const context: HandlerContext = {
          connection: fake.connection,
          logger: undefined,
          batchAvailability: createBatchAvailability(),
        };
        const { descriptions } = await withinTurns(
          // Two objects of the type: one envelope (one alone is a single
          // request); the first part is this target's.
          metadataDescriptions(context, [
            targetOf(type),
            { ...targetOf(type), name: `${NAME}2` },
          ]),
        );
        assert.equal(fake.envelopes.length, 1);
        const parts = fake.envelopes[0]?.parts ?? [];
        assert.equal(parts.length, 2);
        const inner = parts[0];
        assert.deepStrictEqual(
          {
            method: inner?.method,
            url: inner?.url,
            accept: lowerHeaders(inner?.headers).accept,
            body: (inner?.body ?? '').trim(),
          },
          { ...expected, body: '' },
        );
        assert.deepStrictEqual(
          [...descriptions.values()],
          ['Placeholder', 'Placeholder'],
        );
      },
    );
  }

  for (const type of Object.keys(HANDLERS)) {
    it(
      format(
        "%s: the batch part is the handler's request whole, at the version 22.0.x read",
        type,
      ),
      async () => {
        const direct = await handlerRequest(type);
        const fake = envelopeConnection((parts) =>
          envelopeResponse(
            parts.map(() => ({
              status: 200,
              statusText: 'OK',
              headers: { 'content-type': 'application/xml' },
              body: DOC,
            })),
          ),
        );
        const context: HandlerContext = {
          connection: fake.connection,
          logger: undefined,
          batchAvailability: createBatchAvailability(),
        };
        const { descriptions } = await withinTurns(
          // Two objects of the type: one envelope (one alone is a single
          // request); the first part is this target's.
          metadataDescriptions(context, [
            targetOf(type),
            { ...targetOf(type), name: `${NAME}2` },
          ]),
        );
        assert.equal(fake.envelopes.length, 1);
        const parts = fake.envelopes[0]?.parts ?? [];
        assert.equal(parts.length, 2);
        const inner = parts[0];
        const version = WALK_VERSION[type] ?? '';
        assert.deepStrictEqual(
          {
            method: inner?.method,
            url: inner?.url,
            headers: lowerHeaders(inner?.headers),
            // The envelope frames an empty body with its line break.
            body: (inner?.body ?? '').trim(),
          },
          { ...direct, url: atVersion(direct.url, version) },
        );
        assert.equal(
          new URLSearchParams(inner?.url.split('?')[1]).get('version'),
          version,
        );
        assert.ok(direct.headers.accept);
        assert.deepStrictEqual(
          [...descriptions.values()],
          ['Placeholder', 'Placeholder'],
        );
      },
    );
  }
});

describe('the metadata phase is bounded (GetObjectInfo include_descriptions)', () => {
  const classes = (count: number): MetadataTarget[] =>
    Array.from({ length: count }, (_, i) => ({
      type: 'CLAS/OC',
      name: `ZCL_${i}`,
    }));
  /** The consumer's bound the tests below set. */
  const BOUND = 300;
  const contextOn = (
    fake: ReturnType<typeof envelopeConnection>,
    partsPerEnvelope?: number,
  ): HandlerContext => ({
    connection: fake.connection,
    logger: undefined,
    batchAvailability: createBatchAvailability(),
    ...(partsPerEnvelope !== undefined && { partsPerEnvelope }),
  });

  /** Each class's own metadata document: its description names it. */
  const ownDocument = (url: string) => {
    const name = url.split('?')[0]?.split('/').pop()?.toUpperCase() ?? '';
    return `<?xml version="1.0" encoding="utf-8"?><adtcore:mainObject xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="${name}" adtcore:description="Own ${name}"/>`;
  };

  it('no bound given: 302 objects in balanced envelopes of at most the default 100', async () => {
    const fake = envelopeConnection((parts) =>
      envelopeResponse(
        parts.map((p) => ({
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/xml' },
          body: ownDocument(p.url),
        })),
      ),
    );
    await withinTurns(
      metadataDescriptions(contextOn(fake), classes(BOUND + 2)),
      2000,
    );
    assert.deepStrictEqual(
      fake.envelopes.map((e) => e.parts.length),
      [76, 76, 76, 74],
    );
  });

  it(`the consumer's bound of ${BOUND}: balanced envelopes, each object its own description`, async () => {
    const fake = envelopeConnection((parts) =>
      envelopeResponse(
        parts.map((p) => ({
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/xml' },
          body: ownDocument(p.url),
        })),
      ),
    );
    const targets = classes(BOUND + 2);
    const { descriptions } = await withinTurns(
      metadataDescriptions(contextOn(fake, BOUND), targets),
      2000,
    );
    assert.deepStrictEqual(
      fake.envelopes.map((e) => e.parts.length),
      [151, 151],
    );
    for (const target of targets) {
      const key = metadataKeyOf(target);
      assert.notEqual(key, undefined);
      assert.equal(
        descriptions.get(key ?? ''),
        `Own ${target.name}`,
        target.name,
      );
    }
  });

  it('a whole metadata envelope that fails: its objects have no description, the next envelope is still sent (the metadata exception)', async () => {
    let count = 0;
    const fake = envelopeConnection((parts) => {
      count += 1;
      if (count === 1) throw statusError(500, 'Internal Server Error');
      return envelopeResponse(
        parts.map((p) => ({
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/xml' },
          body: ownDocument(p.url),
        })),
      );
    });
    const targets = classes(BOUND + 2);
    const { descriptions } = await withinTurns(
      metadataDescriptions(contextOn(fake, BOUND), targets),
      2000,
    );
    assert.equal(fake.envelopes.length, 2);
    const described = targets.filter(
      (t) => descriptions.get(metadataKeyOf(t) ?? '') !== undefined,
    );
    assert.equal(described.length, 151);
  });

  it('a 401 on one object’s metadata: that object has no description, every other its own, every envelope sent', async () => {
    const fake = envelopeConnection((parts) =>
      envelopeResponse(
        parts.map((p) =>
          p.url.includes('/zcl_7?') || p.url.endsWith('/zcl_7')
            ? { status: 401, statusText: 'Unauthorized', body: '' }
            : {
                status: 200,
                statusText: 'OK',
                headers: { 'content-type': 'application/xml' },
                body: ownDocument(p.url),
              },
        ),
      ),
    );
    const targets = classes(BOUND + 2);
    const { descriptions } = await withinTurns(
      metadataDescriptions(contextOn(fake, BOUND), targets),
      2000,
    );
    assert.equal(fake.envelopes.length, 2);
    for (const target of targets) {
      const own = descriptions.get(metadataKeyOf(target) ?? '');
      assert.equal(
        own,
        target.name === 'ZCL_7' ? undefined : `Own ${target.name}`,
      );
    }
  });
});
