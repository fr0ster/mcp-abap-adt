/**
 * The partial update, pinned (spec §4, §8): `UpdateSourcePart` on each of
 * its kinds, `HandlerUpdatePartial` on each compact type under a held
 * `lock_handle`, and `HandlerLock FUNCTION_INCLUDE` — each case's whole
 * recorded request list, on `recordingConnection` with real adt-clients
 * code. One include edit of a three-line include: the lock, the base read
 * at the active and the inactive version (equal: no inactive change), the
 * PUT of the merged text, the read back, the unlock (the compact handler
 * sends no lock and no unlock); a function module adds the group check
 * before and the check after the PUT, and reads back by long polling.
 */
import { describe } from 'node:test';
import { moduleMetadataDocument } from '../../helpers/functionModuleMetadata';
import { pinCases } from '../../helpers/pinCases';

/** The handle every LOCK answers, and the one a compact case holds. */
const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

/** The include as SAP answers it, and after the edit. */
const T = 'L1\nL2\nL3\n';
const M = 'L1\nX2\nL3\n';

/** `sourceHash(T)`. */
const SOURCE_HASH =
  '36c48d526a8f63526f24714b47404c23d83f24bca53a4fba70ade30272d9a449';

const DIFF = '@@ -2,1 +2,1 @@\n-L2\n+X2\n';

/** Lock, active base, inactive base (the same text), PUT, read back, unlock. */
const WRITE = [undefined, { data: T }, { data: T }, undefined, { data: M }];

/** Under a held handle: active base, inactive base, PUT, read back. */
const UNDER_HANDLE = [{ data: T }, { data: T }, undefined, { data: M }];

/** The module's metadata, naming its group: the group check. */
const METADATA = { status: 200, data: moduleMetadataDocument('Z_FM', 'ZFG') };

/** The group check, lock, bases, PUT, the check after it, the read back. */
const FM_WRITE = [
  METADATA,
  undefined,
  { data: T },
  { data: T },
  undefined,
  undefined,
  { data: M },
];

/** The group check, bases, PUT, read back. */
const FM_UNDER_HANDLE = [
  METADATA,
  { data: T },
  { data: T },
  undefined,
  { data: M },
];

const LOCK = [undefined];

describe('onprem', () => {
  pinCases([
    {
      tool: 'UpdateSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'CLAS/OC',
        object_name: 'ZCL_PU',
        include: '/sap/bc/adt/oo/classes/zcl_pu/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classes/zcl_pu?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classes/zcl_pu?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
          body: undefined,
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'INTF/OI',
        object_name: 'ZIF_PU',
        include: '/sap/bc/adt/oo/interfaces/zif_pu/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/interfaces/zif_pu?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/interfaces/zif_pu?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: '',
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'FUGR/F',
        object_name: 'ZFG',
        include:
          '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
          body: undefined,
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'FUGR/FF',
        object_name: 'Z_FM',
        function_group: 'ZFG',
        include: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: FM_WRITE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?version=workingArea',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/checkruns?reporters=abapCheckRun',
          headers: {
            Accept: 'application/vnd.sap.adt.checkmessages+xml',
            'Content-Type': 'application/vnd.sap.adt.checkobjects+xml',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?>\n<chkrun:checkObjectList xmlns:chkrun="http://www.sap.com/adt/checkrun" xmlns:adtcore="http://www.sap.com/adt/core">\n  <chkrun:checkObject adtcore:uri="/sap/bc/adt/functions/groups/zfg/fmodules/z_fm" chkrun:version="inactive"/>\n</chkrun:checkObjectList>',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive&withLongPolling=true',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'application/xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'PROG/P',
        object_name: 'ZPROG',
        include: '/sap/bc/adt/programs/programs/zprog/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/programs/programs/zprog?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/programs/programs/zprog?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
          body: undefined,
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'PROG/I',
        object_name: 'ZINCL',
        include: '/sap/bc/adt/programs/includes/zincl/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/programs/includes/zincl?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/programs/includes/zincl?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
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
        part: 'edits',
        object_type: 'CLASS',
        object_name: 'ZCL_PU',
        include: 'implementations',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        part: 'edits',
        object_type: 'INTERFACE',
        object_name: 'ZIF_PU',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        part: 'edits',
        object_type: 'FUNCTION_GROUP',
        object_name: 'ZFG',
        program_include: 'LZFGCUS',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        part: 'edits',
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_FM',
        parent_name: 'ZFG',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: FM_UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?version=workingArea',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive&withLongPolling=true',
          headers: {
            Accept: 'text/plain',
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
        part: 'edits',
        object_type: 'PROGRAM',
        object_name: 'ZPROG',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        part: 'edits',
        object_type: 'INCLUDE',
        object_name: 'ZINCL',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zincl/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        action: 'lock',
        object_type: 'FUNCTION_INCLUDE',
        object_name: 'LZFGCUS',
        parent_name: 'ZFG',
      },
      answers: LOCK,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'UpdateSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'CLAS/OC',
        object_name: 'ZCL_PU',
        include: '/sap/bc/adt/oo/classes/zcl_pu/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classes/zcl_pu?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classes/zcl_pu?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
          body: undefined,
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'INTF/OI',
        object_name: 'ZIF_PU',
        include: '/sap/bc/adt/oo/interfaces/zif_pu/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/interfaces/zif_pu?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/interfaces/zif_pu?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: '',
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'FUGR/F',
        object_name: 'ZFG',
        include:
          '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: WRITE,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
          body: undefined,
        },
      ],
    },
    {
      tool: 'UpdateSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'FUGR/FF',
        object_name: 'Z_FM',
        function_group: 'ZFG',
        include: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
      },
      answers: FM_WRITE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?version=workingArea',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?_action=LOCK&accessMode=MODIFY',
          headers: {
            Accept:
              'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/checkruns?reporters=abapCheckRun',
          headers: {
            Accept: 'application/vnd.sap.adt.checkmessages+xml',
            'Content-Type': 'application/vnd.sap.adt.checkobjects+xml',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?>\n<chkrun:checkObjectList xmlns:chkrun="http://www.sap.com/adt/checkrun" xmlns:adtcore="http://www.sap.com/adt/core">\n  <chkrun:checkObject adtcore:uri="/sap/bc/adt/functions/groups/zfg/fmodules/z_fm" chkrun:version="inactive"/>\n</chkrun:checkObjectList>',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive&withLongPolling=true',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'application/xml',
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
        action: 'update',
        part: 'edits',
        object_type: 'CLASS',
        object_name: 'ZCL_PU',
        include: 'implementations',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_pu/includes/implementations?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        action: 'update',
        part: 'edits',
        object_type: 'INTERFACE',
        object_name: 'ZIF_PU',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_pu/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        action: 'update',
        part: 'edits',
        object_type: 'FUNCTION_GROUP',
        object_name: 'ZFG',
        program_include: 'LZFGCUS',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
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
        action: 'update',
        part: 'edits',
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_FM',
        parent_name: 'ZFG',
        source_hash: SOURCE_HASH,
        edits: [{ relative_to: 'include', diff: DIFF }],
        lock_handle: HANDLE,
      },
      answers: FM_UNDER_HANDLE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm?version=workingArea',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {
            Accept: 'text/plain',
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: 'L1\nX2\nL3\n',
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm/source/main?version=inactive&withLongPolling=true',
          headers: {
            Accept: 'text/plain',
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
        action: 'lock',
        object_type: 'FUNCTION_INCLUDE',
        object_name: 'LZFGCUS',
        parent_name: 'ZFG',
      },
      answers: LOCK,
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=LOCK&accessMode=MODIFY',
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
        action: 'unlock',
        object_type: 'FUNCTION_INCLUDE',
        object_name: 'LZFGCUS',
        parent_name: 'ZFG',
        lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
      },
      answers: [{ status: 200 }],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'unlock',
        object_type: 'FUNCTION_INCLUDE',
        object_name: 'LZFGCUS',
        parent_name: 'ZFG',
        lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
      },
      answers: [{ status: 200 }],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/functions/groups/zfg/includes/lzfgcus?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
          headers: {},
          body: undefined,
        },
      ],
    },
  ]);
});
