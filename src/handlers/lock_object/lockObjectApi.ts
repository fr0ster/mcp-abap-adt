import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { return_error } from '../../lib/utils';
import { bodyTextOf } from '../../lib/wireValue';
import {
  buildOrdered,
  ORDERED_ATTRIBUTES,
  ORDERED_CDATA,
  ORDERED_TEXT,
  orderedElement,
  orderedElements,
  orderedText,
  orderedTextMember,
  parseOrdered,
} from '../../lib/xml/ordered';
import {
  attr,
  child,
  entries,
  isElement,
  isList,
  type XmlList,
  type XmlNode,
} from '../../lib/xml/tree';

export const LOCK_OBJECT_ACCEPT = 'application/vnd.sap.adt.lockobjects.v1+xml';
export const LOCK_OBJECT_TYPE = 'ENQU/DL';
export const LOCK_OBJECT_CONTENT_TYPE =
  'application/vnd.sap.adt.lockobjects.v1+xml; charset=utf-8';
export const LOCK_RESULT_ACCEPT =
  'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.adt.lock.result+xml;q=0.9';

export function lockObjectName(name: string): string {
  return name.trim().toUpperCase();
}

export function lockObjectUri(name: string): string {
  return `/sap/bc/adt/ddic/lockobjects/sources/${encodeURIComponent(name.toLowerCase())}`;
}

/** Escape text written into an XML attribute, with no regular expression. */
export function xmlEscape(value: string): string {
  return value
    .split('&')
    .join('&amp;')
    .split('<')
    .join('&lt;')
    .split('>')
    .join('&gt;')
    .split('"')
    .join('&quot;')
    .split("'")
    .join('&apos;');
}

export function success(payload: Record<string, unknown>) {
  return {
    isError: false,
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
  };
}

export function failure(error: unknown) {
  return return_error(error);
}

export function buildLockParameters(
  tableName: string,
  fields: string[],
): string {
  const unique = [
    ...new Set(fields.map((field) => field.trim().toUpperCase())),
  ].filter(Boolean);
  return unique
    .map(
      (field) =>
        `<enqu:lockParameter><enqu:parameterWanted>true</enqu:parameterWanted>` +
        `<enqu:parameterName>${xmlEscape(field)}</enqu:parameterName>` +
        `<enqu:tableName>${xmlEscape(tableName)}</enqu:tableName>` +
        `<enqu:fieldName>${xmlEscape(field)}</enqu:fieldName></enqu:lockParameter>`,
    )
    .join('');
}

export function buildLockObjectXml(args: {
  name: string;
  description: string;
  packageName: string;
  primaryTable: string;
  lockMode: string;
  allowRfc: boolean;
  lockParameters: string[];
}): string {
  const description = xmlEscape(args.description || args.name);
  const table = xmlEscape(args.primaryTable.toUpperCase());
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<enqu:lockobject xmlns:enqu="http://www.sap.com/adt/ddic/enqu" ` +
    `xmlns:adtcore="http://www.sap.com/adt/core" ` +
    `adtcore:description="${description}" ` +
    `adtcore:name="${xmlEscape(args.name)}" adtcore:type="${LOCK_OBJECT_TYPE}">` +
    `<adtcore:packageRef adtcore:name="${xmlEscape(args.packageName.toUpperCase())}"/>` +
    `<enqu:content>` +
    `<enqu:allowRFC>${args.allowRfc ? 'true' : 'false'}</enqu:allowRFC>` +
    `<enqu:primaryTable><enqu:tableName>${table}</enqu:tableName>` +
    `<enqu:lockMode>${xmlEscape(args.lockMode)}</enqu:lockMode></enqu:primaryTable>` +
    `<enqu:secondaryTables/>` +
    `<enqu:lockParameters>${buildLockParameters(
      args.primaryTable.toUpperCase(),
      args.lockParameters,
    )}</enqu:lockParameters>` +
    `</enqu:content></enqu:lockobject>`
  );
}

export function parseLockHandle(xml: string): string {
  const parsed = parseOrdered(xml);
  if (parsed === null || !isList(parsed)) return '';
  const handle = orderedElements(parsed).find(
    (element) => element.name === 'LOCK_HANDLE',
  );
  return handle === undefined ? '' : orderedText(handle.content).trim();
}

/**
 * The lock-object write session: SAP issues a lock handle that only remains
 * valid for writes inside the session that took the lock. The connection is
 * stateless around tool calls, so the lock and unlock each run in a stateful
 * window and return to stateless immediately afterwards.
 */
async function inLockObjectSession<T>(
  connection: IAbapConnection,
  run: () => Promise<T>,
): Promise<T> {
  connection.setSessionType('stateful');
  try {
    return await run();
  } finally {
    connection.setSessionType('stateless');
  }
}

export async function lockLockObject(
  connection: IAbapConnection,
  uri: string,
): Promise<string> {
  return inLockObjectSession(connection, async () => {
    const response = await connection.makeAdtRequest({
      url: `${uri}?_action=LOCK&accessMode=MODIFY`,
      method: 'POST',
      timeout: 0,
      data: null,
      headers: { Accept: LOCK_RESULT_ACCEPT },
    });
    const handle = parseLockHandle(bodyTextOf(response));
    if (!handle) throw new Error('SAP returned no lock handle for lock object');
    return handle;
  });
}

export async function unlockLockObject(
  connection: IAbapConnection,
  uri: string,
  lockHandle: string,
): Promise<void> {
  await inLockObjectSession(connection, async () => {
    await connection.makeAdtRequest({
      url: `${uri}?_action=UNLOCK&lockHandle=${encodeURIComponent(lockHandle)}`,
      method: 'POST',
      timeout: 0,
      data: null,
    });
  });
}

export async function activateLockObject(
  connection: IAbapConnection,
  name: string,
): Promise<{ status: number | undefined; response: string }> {
  const uri = lockObjectUri(name);
  const body =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">` +
    `<adtcore:objectReference adtcore:uri="${uri}" adtcore:name="${xmlEscape(name)}"/>` +
    `</adtcore:objectReferences>`;
  const response = await connection.makeAdtRequest({
    url: '/sap/bc/adt/activation?method=activate&preauditRequested=false',
    method: 'POST',
    timeout: 0,
    data: body,
    headers: {
      Accept: 'application/xml',
      'Content-Type': 'application/vnd.sap.adt.activation+xml; charset=utf-8',
    },
  });
  return { status: response.status, response: bodyTextOf(response) };
}

export async function getLockObjectXml(
  connection: IAbapConnection,
  name: string,
  version: 'active' | 'inactive' | 'workingArea',
): Promise<{ status: number | undefined; xml: string }> {
  const response = await connection.makeAdtRequest({
    url: `${lockObjectUri(name)}?version=${version}`,
    method: 'GET',
    timeout: 0,
    headers: { Accept: LOCK_OBJECT_ACCEPT },
  });
  return { status: response.status, xml: bodyTextOf(response) };
}

/** Whether the deletion check refuses to delete the lock object. */
export function deletionCheckRefused(xml: string): boolean {
  const parsed = parseOrdered(xml);
  if (parsed === null) return false;
  for (const element of orderedElements(parsed)) {
    if (element.name !== 'del:object') continue;
    const attributes = child(element.member, ORDERED_ATTRIBUTES);
    if (attr(attributes, 'del:isDeletable') === 'false') return true;
  }
  return false;
}

export interface LockObjectFields {
  readonly table: string;
  readonly mode: string;
  readonly fields: string[];
}

/** The primary table, lock mode and key fields of an existing document. */
export function readLockObjectFields(xml: string): LockObjectFields {
  const parsed = parseOrdered(xml);
  if (parsed === null)
    throw new Error('SAP returned unreadable lock object metadata');
  const elements = orderedElements(parsed);
  const primary = elements.find(
    (element) => element.name === 'enqu:primaryTable',
  );
  const primaryChildren =
    primary === undefined ? [] : orderedElements(primary.content);
  const table = orderedText(
    primaryChildren.find((element) => element.name === 'enqu:tableName')
      ?.content ?? [],
  ).trim();
  const mode =
    orderedText(
      primaryChildren.find((element) => element.name === 'enqu:lockMode')
        ?.content ?? [],
    ).trim() || 'E';
  const lockParameters = elements.find(
    (element) => element.name === 'enqu:lockParameters',
  );
  const fields =
    lockParameters === undefined
      ? []
      : orderedElements(lockParameters.content)
          .filter((element) => element.name === 'enqu:fieldName')
          .map((element) => orderedText(element.content).trim())
          .filter(Boolean);
  return { table, mode, fields };
}

function orderedLockParameters(table: string, fields: string[]): XmlList {
  const unique = [
    ...new Set(fields.map((field) => field.trim().toUpperCase())),
  ].filter(Boolean);
  return unique.map((field) =>
    orderedElement('enqu:lockParameter', [
      orderedElement('enqu:parameterWanted', [orderedTextMember('true')]),
      orderedElement('enqu:parameterName', [orderedTextMember(field)]),
      orderedElement('enqu:tableName', [orderedTextMember(table)]),
      orderedElement('enqu:fieldName', [orderedTextMember(field)]),
    ]),
  );
}

function elementNameOf(member: XmlNode): string | undefined {
  if (!isElement(member)) return undefined;
  for (const [name] of entries(member)) {
    if (
      name === ORDERED_ATTRIBUTES ||
      name === ORDERED_TEXT ||
      name === ORDERED_CDATA ||
      name.startsWith('?') ||
      name.startsWith('#')
    ) {
      continue;
    }
    return name;
  }
  return undefined;
}

function patchOrderedMembers(
  members: XmlList,
  args: {
    description: string | undefined;
    table: string;
    mode: string;
    allowRfc: boolean | undefined;
    fields: string[];
  },
): XmlList {
  return members.map((member) => {
    const name = elementNameOf(member);
    if (name === undefined || !isElement(member)) return member;
    const content = child(member, name);
    if (!isList(content)) return member;
    const attributesNode = child(member, ORDERED_ATTRIBUTES);
    const attributes = isElement(attributesNode) ? attributesNode : undefined;
    let nextAttributes = attributes;
    let nextContent: XmlList = content;

    if (name === 'enqu:lockobject' && args.description !== undefined) {
      nextAttributes = {
        ...(attributes ?? {}),
        'adtcore:description': xmlEscape(args.description),
      };
    }

    if (name === 'enqu:allowRFC' && args.allowRfc !== undefined) {
      nextContent = [orderedTextMember(args.allowRfc ? 'true' : 'false')];
    } else if (name === 'enqu:primaryTable') {
      nextContent = [
        orderedElement('enqu:tableName', [orderedTextMember(args.table)]),
        orderedElement('enqu:lockMode', [orderedTextMember(args.mode)]),
      ];
    } else if (name === 'enqu:lockParameters') {
      nextContent = orderedLockParameters(args.table, args.fields);
    } else {
      nextContent = patchOrderedMembers(content, args);
    }

    return orderedElement(name, nextContent, nextAttributes);
  });
}

export function replaceLockObjectXml(
  xml: string,
  args: {
    description?: string | undefined;
    primaryTable?: string | undefined;
    lockMode?: string | undefined;
    allowRfc?: boolean | undefined;
    lockParameters?: string[] | undefined;
  },
): string {
  const existing = readLockObjectFields(xml);
  const table = (args.primaryTable ?? existing.table).trim().toUpperCase();
  if (!table) throw new Error('Primary table name is required for lock object');
  const mode = args.lockMode ?? existing.mode;
  const fields = args.lockParameters ?? existing.fields;
  if (fields.length === 0) {
    throw new Error('Lock parameters are required for lock object');
  }
  const parsed = parseOrdered(xml);
  if (parsed === null || !isList(parsed)) {
    throw new Error('SAP returned unreadable lock object metadata');
  }
  const patched = patchOrderedMembers(parsed, {
    description: args.description,
    table,
    mode,
    allowRfc: args.allowRfc,
    fields,
  });
  return buildOrdered(patched);
}
