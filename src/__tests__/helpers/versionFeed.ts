/**
 * SAP's side of an object's versions: a feed listing `VERSION_IDS`, and each
 * version's content at the address its entry gives — for the version tools
 * run with real adt-clients code on `recordingConnection`.
 */

import { declareSystemKind } from '../../lib/systemKind';
import { corpusBody } from './adtCorpus';
import {
  type RecordedRequest,
  type RecordingConnection,
  recordingConnection,
} from './recordingConnection';
import type { SystemKind } from './servedTools';

/** The numbers the feed lists, in its order: the active version, then the newest. */
export const VERSION_IDS = ['00000', '00017', '00003'] as const;

/** The version feed at `url`. */
export function versionFeedOf(
  url: string,
  ids: readonly string[] = VERSION_IDS,
): string {
  const entries = ids.map(
    (id) =>
      `<atom:entry><atom:author><atom:name>USER_A</atom:name></atom:author><atom:content type="text/plain" src="${url}/20260101000000/${id}/content"/><atom:id>${id}</atom:id><atom:updated>2026-01-01T00:00:00Z</atom:updated></atom:entry>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:title>Version List</atom:title>${entries.join('')}</atom:feed>`;
}

/** The content of the version `id`, its line ends SAP's. */
export const contentOf = (id: string): string =>
  `* first line\r\n* version ${id}\r\n`;

/** The function module the corpus holds the metadata of, and its group. */
export const MODULE = { name: 'Z_MCP_SHR_FM', group: 'ZMCP_SHR_FGRP' };

/** The repository search's answer that names the module's group. */
const MODULE_FOUND = `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:uri="/sap/bc/adt/functions/groups/${MODULE.group.toLowerCase()}/fmodules/${MODULE.name.toLowerCase()}" adtcore:type="FUGR/FF" adtcore:name="${MODULE.name}" adtcore:packageName="PKG_A"/></adtcore:objectReferences>`;

/** What SAP answers `request`. */
function answerOf(request: RecordedRequest, ids: readonly string[]) {
  const path = request.url.split('?')[0] ?? '';
  if (path.endsWith('/versions')) return { data: versionFeedOf(path, ids) };
  if (path.endsWith('/content')) {
    return { data: contentOf(path.split('/').at(-2) ?? '') };
  }
  if (path.endsWith('/informationsystem/search')) return { data: MODULE_FOUND };
  return {
    data: path.includes('/fmodules/')
      ? corpusBody('read-metadata-function-module--01-fmodules-zmcpshrfm')
      : '',
  };
}

/** A connection of `kind` serving the versions `ids` of every object. */
export function versionedSystem(
  kind: SystemKind,
  ids: readonly string[] = VERSION_IDS,
): RecordingConnection {
  const connection = recordingConnection(
    Array.from({ length: 8 }, () => (request: RecordedRequest) => {
      return answerOf(request, ids);
    }),
  );
  declareSystemKind(connection, kind);
  return connection;
}
