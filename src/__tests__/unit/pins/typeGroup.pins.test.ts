/**
 * The type group (`TYPE/DG`) tools, pinned on `recordingConnection` with
 * real adt-clients code: the reads, the validation and the versions on each
 * variant (both tables list them), the writes on premise only (ABAP cloud
 * refuses a create `403` EU/519, measured on the trial). The name reaches
 * SAP as the tool upper-cases it: adt-clients sends a type group's name as
 * given (its `AdtTypeGroup`), and ABAP cloud answered the upper-case
 * metadata read `200` (adt-clients' corpus `type-group-reads-abap-cloud`).
 * SAP's answers are a minimal source, metadata document and version feed.
 */
import assert from 'node:assert/strict';
import type { McpResult } from '../../../lib/answer';
import { pinCases } from '../../helpers/pinCases';

const SOURCE = { status: 200, data: 'TYPE-POOL zpin.' };
const SOURCE_NEW = {
  status: 200,
  data: 'TYPE-POOL zpin.\nTYPES zpin_x TYPE c LENGTH 1.',
};
const METADATA = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><atypgr:abapTypeGroup xmlns:atypgr="http://www.sap.com/adt/ddic/typegroups" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZPIN" adtcore:type="TYPE/DG" adtcore:description="pin"/>',
};
/** A free name: SAP answers an empty `200` (adt-clients' ERRATA). */
const VALID = { status: 200, data: '' };
/** A version feed of two entries. */
const FEED = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:title>Version List</atom:title><atom:entry><atom:author><atom:name>PIN_USER</atom:name></atom:author><atom:content type="text/plain" src="/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260102000000/00002/content"/><atom:id>00002</atom:id><atom:updated>2026-01-02T00:00:00Z</atom:updated></atom:entry><atom:entry><atom:author><atom:name>PIN_USER</atom:name></atom:author><atom:content type="text/plain" src="/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content"/><atom:id>00001</atom:id><atom:updated>2026-01-01T00:00:00Z</atom:updated></atom:entry></atom:feed>',
};

/** The where-used of ZPIN: one program uses it. */
const USAGES = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="1" resultDescription="Where-Used List: ZPIN (Type Group)" referencedObjectIdentifier="" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects><usagereferences:referencedObject uri="/sap/bc/adt/programs/programs/zpin_user" isResult="true" canHaveChildren="false" usageInformation="gradeDirect,includeProductive"><usagereferences:adtObject adtcore:responsible="PIN_USER" adtcore:name="ZPIN_USER" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core"/></usagereferences:referencedObject></usagereferences:referencedObjects></usagereferences:usageReferenceResult>',
};

/** The answer's text. */
const textOf = (answer: McpResult): string => answer.content[0]?.text ?? '';

/** The answer's JSON member `key`. */
const fieldOf = (answer: McpResult, key: string): unknown =>
  Reflect.get(JSON.parse(textOf(answer)), key);

/** The source the read answers, as SAP sent it. */
const answersSource = (answer: McpResult): void =>
  assert.equal(textOf(answer), 'TYPE-POOL zpin.');

/** The source part read (`HandlerRead`): the source with its name. */
const answersSourcePart = (answer: McpResult): void =>
  assert.equal(fieldOf(answer, 'source'), 'TYPE-POOL zpin.', textOf(answer));

/** The metadata document as SAP sent it. */
const answersMetadata = (answer: McpResult): void =>
  assert.equal(fieldOf(answer, 'metadata'), METADATA.data, textOf(answer));

/** A free name: admissible. */
const answersAdmissible = (answer: McpResult): void =>
  assert.equal(fieldOf(answer, 'admissible'), true, textOf(answer));

/** The two versions of the feed, each by its number, and no address. */
const answersVersions = (answer: McpResult): void => {
  assert.ok(textOf(answer).includes('00001'), textOf(answer));
  assert.ok(textOf(answer).includes('00002'), textOf(answer));
  assert.ok(!textOf(answer).includes('/sap/bc/adt'), textOf(answer));
};

/** One version's source. */
const answersVersionSource = (answer: McpResult): void =>
  assert.ok(textOf(answer).includes('TYPE-POOL zpin.'), textOf(answer));

/** The two versions compared: the line the newer one adds. */
const answersDiff = (answer: McpResult): void =>
  assert.ok(textOf(answer).includes('zpin_x'), textOf(answer));

/** The where-used answer: the program that uses the type group. */
const answersUsages = (answer: McpResult): void =>
  assert.ok(textOf(answer).includes('ZPIN_USER'), textOf(answer));

/** A compact activation run's start, its status and its results. */
const runAnswers = () => [
  { status: 202, headers: { location: '/sap/bc/adt/activation/runs/RUN0001' } },
  {
    status: 200,
    data: '<?xml version="1.0" encoding="utf-8"?><runs:run xmlns:runs="http://www.sap.com/adt/activation/runs" runs:status="finished"/>',
  },
  {
    status: 200,
    data: '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="true" generationExecuted="true"/></chkl:messages>',
  },
];

pinCases([
  {
    tool: 'GetTypeGroup',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      part: 'source',
    },
    answers: [SOURCE],
    ran: answersSource,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main?version=active',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroup',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      part: 'metadata',
    },
    answers: [METADATA],
    ran: answersMetadata,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?version=active',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'TYPE_GROUP',
      part: 'source',
      object_name: 'ZPIN',
    },
    answers: [SOURCE],
    ran: answersSourcePart,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main?version=active',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'TYPE_GROUP',
      part: 'metadata',
      object_name: 'ZPIN',
    },
    answers: [METADATA],
    ran: answersMetadata,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?version=active',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'validate',
      object_type: 'TYPE_GROUP',
      object_name: 'ZPIN',
    },
    answers: [VALID],
    ran: answersAdmissible,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/validation?objtype=TYPE%2FDG&objname=ZPIN',
        headers: {
          Accept: 'application/vnd.sap.as+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroupVersions',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
    },
    answers: [FEED],
    ran: answersVersions,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'type_group',
      object_name: 'ZPIN',
    },
    answers: [FEED],
    ran: answersVersions,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroupVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [FEED, SOURCE],
    ran: answersVersionSource,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'type_group',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [FEED, SOURCE],
    ran: answersVersionSource,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroupVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [FEED, SOURCE, SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260102000000/00002/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'type_group',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [FEED, SOURCE, SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260102000000/00002/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroup',
    variant: 'cloud',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      part: 'source',
    },
    answers: [SOURCE],
    ran: answersSource,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main?version=active',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroup',
    variant: 'cloud',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      part: 'metadata',
    },
    answers: [METADATA],
    ran: answersMetadata,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?version=active',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'TYPE_GROUP',
      part: 'source',
      object_name: 'ZPIN',
    },
    answers: [SOURCE],
    ran: answersSourcePart,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main?version=active',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'TYPE_GROUP',
      part: 'metadata',
      object_name: 'ZPIN',
    },
    answers: [METADATA],
    ran: answersMetadata,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?version=active',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'cloud',
    stand: 'recording',
    args: {
      action: 'validate',
      object_type: 'TYPE_GROUP',
      object_name: 'ZPIN',
    },
    answers: [VALID],
    ran: answersAdmissible,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/validation?objtype=TYPE%2FDG&objname=ZPIN',
        headers: {
          Accept: 'application/vnd.sap.as+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroupVersions',
    variant: 'cloud',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
    },
    answers: [FEED],
    ran: answersVersions,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'type_group',
      object_name: 'ZPIN',
    },
    answers: [FEED],
    ran: answersVersions,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroupVersionSource',
    variant: 'cloud',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [FEED, SOURCE],
    ran: answersVersionSource,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'type_group',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [FEED, SOURCE],
    ran: answersVersionSource,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetTypeGroupVersionDiff',
    variant: 'cloud',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [FEED, SOURCE, SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260102000000/00002/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'type_group',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [FEED, SOURCE, SOURCE_NEW],
    ran: answersDiff,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main/versions',
        headers: {
          Accept: 'application/atom+xml;type=feed',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260101000000/00001/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/ddic/typegroups/zpin/source/main/versions/20260102000000/00002/content',
        headers: {
          Accept: 'text/plain',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'CreateTypeGroup',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
    },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
          'Content-Type': 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><atypgr:abapTypeGroup xmlns:atypgr="http://www.sap.com/adt/ddic/typegroups" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="pin" adtcore:name="ZPIN" adtcore:type="TYPE/DG">\n  <adtcore:packageRef adtcore:name="$TMP"/>\n</atypgr:abapTypeGroup>',
      },
    ],
  },
  {
    tool: 'UpdateTypeGroup',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
      source_code: 'TYPE-POOL zpin.',
    },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
      {
        method: 'PUT',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'text/plain',
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: 'TYPE-POOL zpin.',
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'DeleteTypeGroup',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
    },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
      {
        method: 'DELETE',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
          'Content-Type': 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'ActivateTypeGroup',
    variant: 'onprem',
    stand: 'recording',
    args: {
      type_group_name: 'ZPIN',
    },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/activation?method=activate&preauditRequested=true',
        headers: {
          Accept: 'application/xml',
          'Content-Type': 'application/vnd.sap.adt.activation+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?>\n<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/ddic/typegroups/ZPIN" adtcore:name="ZPIN"/>\n</adtcore:objectReferences>',
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/activation/inactiveobjects',
        headers: {
          Accept:
            'application/vnd.sap.adt.inactivectsobjects.v1+xml, application/xml;q=0.8',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'create',
      object_type: 'TYPE_GROUP',
      object_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
    },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
          'Content-Type': 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><atypgr:abapTypeGroup xmlns:atypgr="http://www.sap.com/adt/ddic/typegroups" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="pin" adtcore:name="ZPIN" adtcore:type="TYPE/DG">\n  <adtcore:packageRef adtcore:name="$TMP"/>\n</atypgr:abapTypeGroup>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: { action: 'lock', object_type: 'TYPE_GROUP', object_name: 'ZPIN' },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'update',
      object_type: 'TYPE_GROUP',
      object_name: 'ZPIN',
      source_code: 'TYPE-POOL zpin.',
      lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
    },
    expected: [
      {
        method: 'PUT',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'text/plain',
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: 'TYPE-POOL zpin.',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'delete',
      object_type: 'TYPE_GROUP',
      object_name: 'ZPIN',
      lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
    },
    expected: [
      {
        method: 'DELETE',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
          'Content-Type': 'application/vnd.sap.adt.ddic.typegroups.v3+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'activate',
      object_type: 'TYPE_GROUP',
      object_name: 'ZPIN',
    },
    answers: runAnswers(),
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/activation/runs?method=activate&preauditRequested=true',
        headers: {
          Accept: 'application/xml',
          'Content-Type': 'application/xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/ddic/typegroups/ZPIN" adtcore:type="TYPE/DG" adtcore:name="ZPIN"/>\n</adtcore:objectReferences>',
      },
    ],
  },
  {
    tool: 'GetWhereUsed',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'TYPE/DG',
      object_name: 'ZPIN',
      background: false,
    },
    answers: [USAGES],
    ran: answersUsages,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/repository/informationsystem/usageReferences?uri=%2Fsap%2Fbc%2Fadt%2Fddic%2Ftypegroups%2FZPIN',
        headers: {
          Accept:
            'application/vnd.sap.adt.repository.usagereferences.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.repository.usagereferences.request.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><usagereferences:usageReferenceRequest xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:affectedObjects/></usagereferences:usageReferenceRequest>',
      },
    ],
  },
  {
    tool: 'GetWhereUsed',
    variant: 'cloud',
    stand: 'recording',
    args: {
      object_type: 'TYPE/DG',
      object_name: 'ZPIN',
      background: false,
    },
    answers: [USAGES],
    ran: answersUsages,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/repository/informationsystem/usageReferences?uri=%2Fsap%2Fbc%2Fadt%2Fddic%2Ftypegroups%2FZPIN',
        headers: {
          Accept:
            'application/vnd.sap.adt.repository.usagereferences.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.repository.usagereferences.request.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><usagereferences:usageReferenceRequest xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:affectedObjects/></usagereferences:usageReferenceRequest>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'unlock',
      object_type: 'TYPE_GROUP',
      object_name: 'ZPIN',
      lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
    },
    answers: [{ status: 200 }],
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/ddic/typegroups/ZPIN?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
]);
