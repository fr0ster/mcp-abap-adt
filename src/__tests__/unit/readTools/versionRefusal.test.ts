/**
 * A version list's or a version's failure, read by the cause SAP names
 * (`versionRefusal.ts`, measured on premise 2026-12-21). Each case runs
 * through the version tools of both families — core `GetObjectVersions` /
 * `GetObjectVersionSource`, compact `HandlerRead` `list` /
 * `source` — over a connection double that answers SAP's measured answer.
 * Runs anywhere.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { HandlerContext } from '../../../handlers/interfaces';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { stateSystemKind } from '../../helpers/systemKind';
import { versionFeedOf } from '../../helpers/versionFeed';

stateSystemKind('onprem');

/** An ADT exception document under the T100 key `id` `no` with `values`. */
function exceptionDocument(
  id: string,
  no: string,
  values: readonly string[],
  text: string,
): string {
  const entries = values
    .map(
      (value, index) => `<entry key="T100KEY-V${index + 1}">${value}</entry>`,
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework">' +
    '<namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/>' +
    `<message lang="EN">${text}</message><localizedMessage lang="EN">${text}</localizedMessage>` +
    `<properties><entry key="T100KEY-ID">${id}</entry><entry key="T100KEY-NO">${no}</entry>${entries}</properties>` +
    '</exc:exception>'
  );
}

/**
 * A connection whose requests ending in `refused` SAP answers `status` with
 * `data`, thrown as the HTTP connection throws it; a version list before a
 * refused content answers one version.
 */
function refusing(refused: string, status: number, data: string) {
  const base = recordingConnection();
  return {
    ...base,
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      if (!options.url.endsWith(refused)) {
        return {
          data: options.url.endsWith('/versions')
            ? versionFeedOf(options.url, ['00099'])
            : '',
          status: 200,
          statusText: 'OK',
          headers: {},
        } as IAdtWireResponse<T, D>;
      }
      throw Object.assign(
        new Error(`Request failed with status code ${status}`),
        {
          isAxiosError: true,
          response: { status, statusText: 'Error', data, headers: {} },
        },
      );
    },
  };
}

const NAME = 'ZZNOTHERE_INCLUDE_X';

/** Each family's list call and source call. */
const FAMILIES = [
  {
    family: 'core',
    list: ['GetObjectVersions', { object_type: 'include', object_name: NAME }],
    source: [
      'GetObjectVersionSource',
      { object_type: 'include', object_name: NAME, version_id: '99' },
    ],
  },
  {
    family: 'compact',
    list: [
      'HandlerRead',
      { part: 'versions', object_type: 'INCLUDE', object_name: NAME },
    ],
    source: [
      'HandlerRead',
      {
        part: 'version_source',
        object_type: 'INCLUDE',
        object_name: NAME,
        version_id: '99',
      },
    ],
  },
] as const;

async function payload(
  [tool, args]: readonly [string, Record<string, unknown>],
  context: HandlerContext,
) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, `${tool} is served on premise`);
  const result = (await entry.call(context, args)) as {
    isError?: boolean;
    content: { text: string }[];
  };
  assert.equal(result.isError, true, result.content[0]?.text);
  return JSON.parse(result.content[0]?.text ?? 'null') as {
    code?: string;
    message: string;
    status?: number;
  };
}

const CASES = [
  {
    what: 'WB_VERSIONING 001: the object is absent, OBJECT_NOT_FOUND',
    status: 404,
    data: exceptionDocument(
      'WB_VERSIONING',
      '001',
      ['REPS', NAME],
      `Object REPS ${NAME} does not exist`,
    ),
    code: 'ADT_OBJECT_NOT_FOUND',
    starts: (what: string) =>
      `Object REPS ${NAME} is absent from this system (SAP: WB_VERSIONING 001, HTTP 404): check its name and its type; the ${what} belongs`,
  },
  {
    what: 'WB_VERSIONING 005: the type outside version management',
    status: 404,
    data: exceptionDocument(
      'WB_VERSIONING',
      '005',
      ['FORM'],
      'The object type FORM is not supported',
    ),
    code: 'ADT_UNSUPPORTED_OPERATION',
    starts: (what: string) =>
      `Object type FORM is outside SAP's version management (SAP: WB_VERSIONING 005, HTTP 404), the ${what} included`,
  },
  {
    what: 'WB_VERSIONING 008: a refused authorization',
    status: 404,
    data: exceptionDocument(
      'WB_VERSIONING',
      '008',
      ['CLAS', 'ZCL_X'],
      'Permission denied to read Version of Object CLAS ZCL_X',
    ),
    code: undefined,
    starts: (what: string) =>
      `The user's authorization to read the ${what} of CLAS ZCL_X was refused (SAP: WB_VERSIONING 008, HTTP 404)`,
  },
  {
    what: "another WB_VERSIONING key: SAP's words with the key",
    status: 404,
    data: exceptionDocument(
      'WB_VERSIONING',
      '004',
      ['X', 'Y'],
      'Internal error: X Y',
    ),
    code: undefined,
    starts: () => 'Internal error: X Y (SAP: WB_VERSIONING 004, HTTP 404)',
  },
  {
    what: 'WB_VERSIONING 006 (400): the outdated timestamp',
    status: 400,
    data: exceptionDocument(
      'WB_VERSIONING',
      '006',
      ['REPS', 'LSVRSU01'],
      'Version List of Object REPS LSVRSU01 is outdated',
    ),
    code: undefined,
    starts: (what: string) =>
      `The version list of REPS LSVRSU01 changed while its ${what} was read (SAP: WB_VERSIONING 006, HTTP 400): make the call again`,
  },
  {
    what: 'WB_VERSIONING 007 (400): the outdated timestamp',
    status: 400,
    data: exceptionDocument(
      'WB_VERSIONING',
      '007',
      ['REPS', 'LSVRSU01'],
      'Version List of Object REPS LSVRSU01 is outdated',
    ),
    code: undefined,
    starts: (what: string) =>
      `The version list of REPS LSVRSU01 changed while its ${what} was read (SAP: WB_VERSIONING 007, HTTP 400)`,
  },
  {
    what: 'SADT_RESOURCE 002 for a Version: the version is absent',
    status: 404,
    data: exceptionDocument(
      'SADT_RESOURCE',
      '002',
      ['Version', '00099'],
      'Resource Version 00099 does not exist.',
    ),
    code: 'ADT_OBJECT_NOT_FOUND',
    starts: () =>
      "Version 00099 is absent from the object's version list (SAP: SADT_RESOURCE 002, HTTP 404): read the version list",
  },
  {
    what: 'SADT_RESOURCE 002 for a Version with a 400: as SAP answered',
    status: 400,
    data: exceptionDocument(
      'SADT_RESOURCE',
      '002',
      ['Version', '00099'],
      'Resource Version 00099 does not exist.',
    ),
    code: undefined,
    starts: () => 'Request failed with status code 400',
  },
  {
    what: 'a 404 in plain text: no ADT resource matches the address',
    status: 404,
    data: 'No suitable resource found',
    code: 'ADT_UNSUPPORTED_OPERATION',
    starts: (what: string) =>
      `No ADT resource on this system matches this ${what} address (HTTP 404, SAP: "No suitable resource found")`,
  },
  {
    what: 'SADT_RESOURCE 002 for another resource: as an unsupported status',
    status: 404,
    data: exceptionDocument(
      'SADT_RESOURCE',
      '002',
      ['PROGRAM', 'Z'],
      'Resource PROGRAM Z does not exist.',
    ),
    code: 'ADT_UNSUPPORTED_OPERATION',
    starts: (what: string) => `This system does not offer ${what} (HTTP 404)`,
  },
  {
    what: 'an empty 406: as an unsupported status',
    status: 406,
    data: '',
    code: 'ADT_UNSUPPORTED_OPERATION',
    starts: (what: string) => `This system does not offer ${what} (HTTP 406)`,
  },
  {
    what: 'a 500 under WB_VERSIONING 001: as SAP answered',
    status: 500,
    data: exceptionDocument(
      'WB_VERSIONING',
      '001',
      ['REPS', NAME],
      `Object REPS ${NAME} does not exist`,
    ),
    code: undefined,
    starts: () => 'Request failed with status code 500',
  },
];

for (const { family, list, source } of FAMILIES) {
  for (const [read, call, refused] of [
    ['version history', list, '/versions'],
    ['version source', source, '/content'],
  ] as const) {
    describe(`${family} ${read}: the failure read by its cause`, () => {
      for (const one of CASES) {
        it(one.what, async () => {
          const answered = await payload(call, {
            connection: refusing(refused, one.status, one.data),
          });
          assert.equal(answered.code, one.code, answered.message);
          assert.ok(
            answered.message.startsWith(one.starts(read)),
            answered.message,
          );
          assert.equal(answered.status, one.status);
        });
      }
    });
  }
}
