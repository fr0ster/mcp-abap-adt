/**
 * The writes of an ATC check variant (`CHKV/TYP`), pinned on
 * `recordingConnection` with real adt-clients code, on premise (check
 * variants are not measured on the cloud): the core tools, each its whole
 * run, and the compact type `CHECK_VARIANT`, each action alone. A variant's
 * update and deletion read first whose it is, so the cases are logged on as
 * the user the document names. SAP's answers are of the shape the on-premise
 * system answered (2026-12-30).
 */
import assert from 'node:assert/strict';
import type { McpResult } from '../../../lib/answer';
import { pinCases } from '../../helpers/pinCases';

const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

/** A variant of the user the cases are logged on as, holding one check. */
const OWN = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><chkv:checkvariant adtcore:responsible="SAPUSER01" adtcore:name="ZPIN" adtcore:type="CHKV/TYP" adtcore:version="active" adtcore:createdBy="SAPUSER01" adtcore:description="pin" xmlns:chkv="http://www.sap.com/wbobj/atc/chkv" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="$TMP"/><chkv:content><chkv:name>ZPIN</chkv:name><chkv:remoteEnabled>false</chkv:remoteEnabled><chkv:referencedVariant/><chkvcheck:check xmlns:chkvcheck="http://www.sap.com/wbobj/atc/chkvCheck"><chko:checkObject adtcore:name="CI_ANALYZE_WHERE" xmlns:chko="http://www.sap.com/wbobj/atc/chko"><chko:content/></chko:checkObject><chkvcheck:parameterValueXml>{"checkName":"CI_ANALYZE_WHERE","parameters":[{"name":"NoWhereCondition","value":"true"}]}</chkvcheck:parameterValueXml></chkvcheck:check></chkv:content></chkv:checkvariant>',
};

/** A free name: `CHECK_RESULT` `X`. */
const FREE_NAME = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><CHECK_RESULT>X</CHECK_RESULT></DATA></asx:values></asx:abap>',
};

/** An activation run's start, its status and its results. */
const RUN = [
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

const VERSIONS = '/sap/bc/adt/atc/checkvariants/zpin/versions';
const versionEntry = (day: string) =>
  `<atom:entry><atom:author><atom:name>SAPUSER01</atom:name></atom:author><atom:content type="text/plain" src="${VERSIONS}/2026010${day}000000/0000${day}/content"/><atom:id>0000${day}</atom:id><atom:updated>2026-01-0${day}T00:00:00Z</atom:updated></atom:entry>`;
/** Two versions listed. */
const FEED = {
  status: 200,
  data: `<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:title>Version List</atom:title>${versionEntry('2')}${versionEntry('1')}</atom:feed>`,
};
/** A version's content: the variant's JSON text. */
const OLD = { status: 200, data: '{"checks":["CI_ANALYZE_WHERE"]}' };
const NEW = {
  status: 200,
  data: '{"checks":["CI_ANALYZE_WHERE","CI_SEARCH_ABAP_PATTERN"]}',
};

const succeeded = (answer: McpResult) =>
  assert.equal(answer.isError, false, answer.content[0]?.text);

pinCases([
  {
    tool: 'CreateCheckVariant',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      check_variant_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
    },
    answers: [FREE_NAME, { status: 201 }],
    ran: succeeded,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/validation?objname=ZPIN&packagename=%24TMP&description=pin',
        headers: { Accept: 'application/vnd.sap.as+xml' },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants',
        headers: {
          Accept: 'application/vnd.sap.adt.chkvv4+xml',
          'Content-Type': 'application/vnd.sap.adt.chkvv4+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><chkv:checkvariant xmlns:chkv="http://www.sap.com/wbobj/atc/chkv" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="pin" adtcore:name="ZPIN" adtcore:type="CHKV/TYP"><adtcore:packageRef adtcore:name="$TMP"/></chkv:checkvariant>',
      },
    ],
  },
  {
    tool: 'UpdateCheckVariant',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      check_variant_name: 'ZPIN',
      checks: [
        {
          check: 'CI_ANALYZE_WHERE',
          parameters: [{ name: 'NoWhereCondition', value: 'false' }],
        },
      ],
    },
    answers: [OWN],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin?version=workingArea',
        headers: { Accept: 'application/vnd.sap.adt.chkvv4+xml' },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/zpin?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
      {
        method: 'PUT',
        url: '/sap/bc/adt/atc/checkvariants/zpin?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/vnd.sap.adt.chkvv4+xml',
          'Content-Type': 'application/vnd.sap.adt.chkvv4+xml',
        },
        body: '<?xml version="1.0" encoding="utf-8"?><chkv:checkvariant adtcore:responsible="SAPUSER01" adtcore:name="ZPIN" adtcore:type="CHKV/TYP" adtcore:version="active" adtcore:createdBy="SAPUSER01" adtcore:description="pin" xmlns:chkv="http://www.sap.com/wbobj/atc/chkv" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="$TMP"/><chkv:content><chkv:name>ZPIN</chkv:name><chkv:remoteEnabled>false</chkv:remoteEnabled><chkv:referencedVariant/><chkvcheck:check xmlns:chkvcheck="http://www.sap.com/wbobj/atc/chkvCheck"><chko:checkObject adtcore:name="CI_ANALYZE_WHERE" xmlns:chko="http://www.sap.com/wbobj/atc/chko"><chko:content/></chko:checkObject><chkvcheck:parameterValueXml>{"checkName":"CI_ANALYZE_WHERE","parameters":[{"name":"NoWhereCondition","value":"false"}]}</chkvcheck:parameterValueXml></chkvcheck:check></chkv:content></chkv:checkvariant>',
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/zpin?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'DeleteCheckVariant',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: { check_variant_name: 'ZPIN' },
    answers: [OWN],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin?version=workingArea',
        headers: { Accept: 'application/vnd.sap.adt.chkvv4+xml' },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/zpin?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
      {
        method: 'DELETE',
        url: '/sap/bc/adt/atc/checkvariants/zpin?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/vnd.sap.adt.chkvv4+xml',
          'Content-Type': 'application/vnd.sap.adt.chkvv4+xml',
        },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/zpin?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      action: 'create',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
    },
    answers: [FREE_NAME, { status: 201 }],
    ran: succeeded,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/validation?objname=ZPIN&packagename=%24TMP&description=pin',
        headers: { Accept: 'application/vnd.sap.as+xml' },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants',
        headers: {
          Accept: 'application/vnd.sap.adt.chkvv4+xml',
          'Content-Type': 'application/vnd.sap.adt.chkvv4+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><chkv:checkvariant xmlns:chkv="http://www.sap.com/wbobj/atc/chkv" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="pin" adtcore:name="ZPIN" adtcore:type="CHKV/TYP"><adtcore:packageRef adtcore:name="$TMP"/></chkv:checkvariant>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      action: 'lock',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
    },
    ran: succeeded,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/zpin?_action=LOCK&accessMode=MODIFY',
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
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      action: 'update',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
      description: 'pinned',
      lock_handle: HANDLE,
    },
    answers: [OWN],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin?version=workingArea',
        headers: { Accept: 'application/vnd.sap.adt.chkvv4+xml' },
        body: undefined,
      },
      {
        method: 'PUT',
        url: '/sap/bc/adt/atc/checkvariants/zpin?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/vnd.sap.adt.chkvv4+xml',
          'Content-Type': 'application/vnd.sap.adt.chkvv4+xml',
        },
        body: '<?xml version="1.0" encoding="utf-8"?><chkv:checkvariant adtcore:responsible="SAPUSER01" adtcore:name="ZPIN" adtcore:type="CHKV/TYP" adtcore:version="active" adtcore:createdBy="SAPUSER01" adtcore:description="pinned" xmlns:chkv="http://www.sap.com/wbobj/atc/chkv" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="$TMP"/><chkv:content><chkv:name>ZPIN</chkv:name><chkv:remoteEnabled>false</chkv:remoteEnabled><chkv:referencedVariant/><chkvcheck:check xmlns:chkvcheck="http://www.sap.com/wbobj/atc/chkvCheck"><chko:checkObject adtcore:name="CI_ANALYZE_WHERE" xmlns:chko="http://www.sap.com/wbobj/atc/chko"><chko:content/></chko:checkObject><chkvcheck:parameterValueXml>{"checkName":"CI_ANALYZE_WHERE","parameters":[{"name":"NoWhereCondition","value":"true"}]}</chkvcheck:parameterValueXml></chkvcheck:check></chkv:content></chkv:checkvariant>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      action: 'delete',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
      lock_handle: HANDLE,
    },
    answers: [OWN],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin?version=workingArea',
        headers: { Accept: 'application/vnd.sap.adt.chkvv4+xml' },
        body: undefined,
      },
      {
        method: 'DELETE',
        url: '/sap/bc/adt/atc/checkvariants/zpin?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/vnd.sap.adt.chkvv4+xml',
          'Content-Type': 'application/vnd.sap.adt.chkvv4+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      action: 'activate',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
    },
    answers: RUN,
    ran: succeeded,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/activation/runs?method=activate&preauditRequested=true',
        headers: {
          Accept: 'application/xml',
          'Content-Type': 'application/xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/atc/checkvariants/zpin" adtcore:type="CHKV/TYP" adtcore:name="ZPIN"/>\n</adtcore:objectReferences>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      action: 'validate',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
    },
    answers: [FREE_NAME],
    ran: succeeded,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/validation?objname=ZPIN&packagename=%24TMP&description=pin',
        headers: { Accept: 'application/vnd.sap.as+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    login: 'SAPUSER01',
    stand: 'recording',
    args: {
      action: 'unlock',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
      lock_handle: HANDLE,
    },
    answers: [{ status: 200 }],
    ran: succeeded,
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/atc/checkvariants/zpin?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersions',
    variant: 'onprem',
    stand: 'recording',
    args: { object_type: 'check_variant', object_name: 'ZPIN' },
    answers: [FEED],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionSource',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'check_variant',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [FEED, OLD],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetObjectVersionDiff',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'check_variant',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [FEED, OLD, NEW],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions/20260102000000/00002/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      part: 'versions',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
    },
    answers: [FEED],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      part: 'version_source',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
      version_id: '00001',
    },
    answers: [FEED, OLD],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerRead',
    variant: 'onprem',
    stand: 'recording',
    args: {
      part: 'version_diff',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZPIN',
      version_id_from: '00001',
      version_id_to: '00002',
    },
    answers: [FEED, OLD, NEW],
    ran: succeeded,
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions',
        headers: { Accept: 'application/atom+xml;type=feed' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions/20260101000000/00001/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/atc/checkvariants/zpin/versions/20260102000000/00002/content',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    ],
  },
]);
