/**
 * An include whose name ADT refuses for its length, answered as an error
 * that says what the include is and where its source is read.
 *
 * SAP's include resource (`/programs/includes/{includename}`, routed by
 * `CL_SEDI_ADT_RES_APP_PROGRAMS` to `CL_SEDI_ADT_RES_INCLUDE`) runs
 * `CL_SEDI_ADT_RES_SOURCE->GET`, whose first step is
 * `check_resource_id_length`: a name longer than 30 characters raises
 * `CX_ADT_RES_READ_FAILURE` — "generated includes (*===E e.g) are not
 * supported", its comment — before anything is read. ADT answers it `500`
 * `ExceptionResourceReadFailure`, T100 `SADT_RESOURCE 028`, for the source,
 * the metadata and every version, whether the include exists or not
 * (measured on premise 2026-12-21: a class enhancement's `…E`, `…EIMP`,
 * `…EM001`, and an `…EM003` that does not exist; no short dump).
 *
 * The include's version list is served by another resource
 * (`CL_SRC_ADT_RES_VERSION`, inheriting `CL_ADT_RES_VERSION`), which has no
 * length check: it answers the list for an include that exists, and `404`
 * `WB_VERSIONING 001` "Object REPS &2 does not exist" for one that does not
 * (measured the same day). So on that refusal the tool asks the list once.
 * In it the entry `00000` is the active source and `99999` the inactive one:
 * the list comes from `SVRS_GET_VERSION_DIRECTORY_46`
 * (`CL_WB_VERS_PERSIST_FACADE->get_vrsd_table`, whose comment says "The API
 * below returns the active version as 00000 and the inactive version as
 * 99999"), each entry present only where that state is (measured 2026-12-21:
 * `REPOSRC` state `A` and `I`; an include only inactive lists `99999` alone,
 * one only active `00000` alone). The source asked is read from that entry's
 * content — `active` from `00000`, `inactive` from `99999` and else from
 * `00000`, as `CL_SEDI_ADT_RES_SOURCE_BASE->read_source` falls back ("if
 * inactive version was requested but not found, fallback to active") — and
 * marked as read from the version history. The working area is ADT's own
 * choice by the user's activation list (`get_working_area_version`,
 * `is_own_item`), which the version list does not tell.
 * An include of a class pool is read through its class instead
 * (`classPoolInclude.ts`): its version list is not its own.
 * Where there is no such entry (a working area, the metadata, an entry the
 * list lacks) or a read fails, the error says what the include is and names
 * the ways: its version history, the function module `RPY_PROGRAM_READ` over
 * RFC (from a script) and, for a class enhancement, the library script
 * `read-class-enhancement`.
 */

import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type { ReadVersion } from '../../../lib/handlers/readVersion';
import type { AnswerObject } from '../../../lib/json';
import { hasT100Key, type T100Key } from '../../../lib/messageKeys';
import type { IObjectVersion } from '../../../lib/readings';
import { readExceptionRefusal } from '../../../lib/readings';
import { ELEMENT_TYPES } from '../../../lib/sourceParts/elementTypes';
import type { VersionFeed } from '../../../lib/strategies/resultSets';
import {
  type ClassPlace,
  type ClassPoolInclude,
  type ClassRead,
  classPoolOf,
} from './classPoolInclude';

/** The longest include name ADT reads (`check_resource_id_length`). */
export const ADT_INCLUDE_NAME_LIMIT = 30;

/** The code of the error answered for such an include. */
export const INCLUDE_NAME_TOO_LONG = 'ADT_INCLUDE_NAME_TOO_LONG';

/** The function module that reads such an include over RFC. */
export const INCLUDE_READ_MODULE = 'RPY_PROGRAM_READ';

/** `SADT_RESOURCE 028` "Resource &1 &2 could not be successfully read." */
const READ_FAILURE_KEY: readonly T100Key[] = [
  { id: 'SADT_RESOURCE', no: '028' },
];

/** `WB_VERSIONING 001` "Object &1 &2 does not exist". */
const ABSENT_KEY: readonly T100Key[] = [{ id: 'WB_VERSIONING', no: '001' }];

/** The tools of one family that read an include's version history. */
export interface VersionTools {
  /** The call that lists the include's versions, with its arguments. */
  readonly list: (includeName: string) => string;
  /** The call that reads one version's content, with its arguments. */
  readonly source: (includeName: string) => string;
  /** The call that reads a method's implementation in class `className`. */
  readonly classMethod: (className: string) => string;
  /** The call that finds includes by a name pattern. */
  readonly search: string;
}

/** The core family: `GetObjectVersions`, `GetObjectVersionSource`. */
export const CORE_VERSION_TOOLS: VersionTools = {
  list: (includeName) =>
    `GetObjectVersions (object_type include, object_name ${includeName})`,
  source: (includeName) =>
    `GetObjectVersionSource (object_type include, object_name ${includeName}, version_id)`,
  classMethod: (className) =>
    `GetSourcePart (object_type CLAS/OC, object_name ${className}, targets [{ address: { type: ${ELEMENT_TYPES.classMethod}, name: <the method>, side: implementation } }])`,
  search: 'SearchObject (object_name <pattern>, object_type PROG/I)',
};

/** The compact family: `HandlerRead` history parts. */
export const COMPACT_VERSION_TOOLS: VersionTools = {
  list: (includeName) =>
    `HandlerRead (object_type INCLUDE, object_name ${includeName}, part versions)`,
  source: (includeName) =>
    `HandlerRead (object_type INCLUDE, object_name ${includeName}, part version_source, version_id)`,
  classMethod: (className) =>
    `HandlerRead (object_type CLASS, object_name ${className}, part elements, targets [{ address: { type: ${ELEMENT_TYPES.classMethod}, name: <the method>, side: implementation } }])`,
  search:
    'HandlerSearch (action search_object, query <pattern>, object_type PROG/I)',
};

/** The code of the error answered for a class pool's include not read through its class. */
export const CLASS_POOL_INCLUDE = 'ADT_CLASS_POOL_INCLUDE';

/** The code of the error answered for an include absent from the system. */
export const INCLUDE_NOT_FOUND = 'ADT_INCLUDE_NOT_FOUND';

/** The words for a class pool's include that was not read through its class: why, and the read that works. */
export function classPoolIncludeWords(
  includeName: string,
  className: string,
  why: string | undefined,
  tools: VersionTools,
): string {
  return (
    `${includeName} is an include of the class pool of ${className}. ${refusalWords(includeName)} ` +
    `${why === undefined ? '' : `It was not read through its class: ${why}. `}` +
    `A method is read through its class: ${tools.classMethod(className)}; a short dump names the method beside the include, and line numbers within a method's include are the method's own.`
  );
}

/** The words for an include SAP answers `404` `ExceptionResourceNotFound`: none at that version, and how to find one. */
export function includeAbsentWords(
  includeName: string,
  version: ReadVersion | undefined,
  tools: VersionTools,
): string {
  return (
    `Include ${includeName} has no ${version === undefined ? 'metadata' : `${version} source`} on this system: SAP answers HTTP 404 ${RESOURCE_NOT_FOUND}. ` +
    `A source may name an include that was never created (a customer exit's include before its code is written), or one with no ${version ?? 'active'} version. Includes that exist are found by name with ${tools.search}.`
  );
}

/**
 * Whether `error` is ADT's refusal of `includeName` for its length: the name
 * is longer than 30 characters, and ADT answered `500` with
 * `SADT_RESOURCE 028`. Any other failure is SAP's own answer.
 */
export function refusedForItsLength(
  error: IAdtError,
  includeName: string,
): boolean {
  if (includeName.length <= ADT_INCLUDE_NAME_LIMIT) return false;
  if (error.response?.status !== 500) return false;
  const refusal = readExceptionRefusal(error.response.data);
  return (
    refusal?.messages.some((message) =>
      hasT100Key(message, READ_FAILURE_KEY),
    ) ?? false
  );
}

/** ADT's exception class for a resource it does not hold. */
const RESOURCE_NOT_FOUND = 'ExceptionResourceNotFound';

/** Whether `error` is ADT's `404` `ExceptionResourceNotFound`: the read's resource is not there. */
function notFound(error: IAdtError): boolean {
  if (error.response?.status !== 404) return false;
  const refusal = readExceptionRefusal(error.response.data);
  return (
    refusal?.messages.some((message) => message.code === RESOURCE_NOT_FOUND) ??
    false
  );
}

/** What the include's version list says of it. */
export type IncludePresence = 'exists' | 'absent' | 'unknown';

/**
 * What the version list's answer says: a list, the include exists;
 * `404` `WB_VERSIONING 001`, it is absent; any other failure says neither.
 */
export function presenceOf(
  answered: IAdtResponse<VersionFeed, IAdtError>,
): IncludePresence {
  if (answered.ok) return 'exists';
  const error = answered.getError();
  if (error.response?.status !== 404) return 'unknown';
  const refusal = readExceptionRefusal(error.response.data);
  const absent =
    refusal?.messages.some((message) => hasT100Key(message, ABSENT_KEY)) ??
    false;
  return absent ? 'absent' : 'unknown';
}

/** The refusal itself, in SAP's terms. */
function refusalWords(includeName: string): string {
  return (
    `ADT reads an include only by a name of at most ${ADT_INCLUDE_NAME_LIMIT} characters, ` +
    `and refuses ${includeName} before reading it (HTTP 500, SADT_RESOURCE 028), ` +
    'a refusal the same for an include that exists and one that is absent.'
  );
}

/** The ways to such an include's source, the version tools of `tools`' family. */
function waysWords(includeName: string, tools: VersionTools): string {
  return (
    `Its source is read: by its version history, ${tools.list(includeName)} and then ${tools.source(includeName)} of the version wanted; ` +
    `over RFC by the function module ${INCLUDE_READ_MODULE} (PROGRAM_NAME ${includeName}), from a script where mcp.rfc lists it; ` +
    "and for a class enhancement's include (…E, …EIMP, …EMnnn) by the library script read-class-enhancement."
  );
}

/**
 * The words for such an include, by what its version list said:
 * absent — the include is absent from the system; exists — it exists, the
 * refusal, the content's failure where one is given, and the ways;
 * unknown — the refusal and the ways alone, the list's own failure quoted.
 */
export function nameTooLongWords(
  includeName: string,
  presence: IncludePresence,
  tools: VersionTools,
  listFailure: string | undefined,
): string {
  switch (presence) {
    case 'absent':
      return `Include ${includeName} is absent from this system: its version list answers WB_VERSIONING 001 (HTTP 404). ${refusalWords(includeName)}`;
    case 'exists':
      return `Include ${includeName} exists on this system: its version list answers. ${refusalWords(includeName)}${listFailure === undefined ? '' : ` Its version content failed (${listFailure}).`} ${waysWords(includeName, tools)}`;
    case 'unknown':
      return (
        `${refusalWords(includeName)} Its version list failed too${listFailure === undefined ? '' : ` (${listFailure})`}, ` +
        `so whether ${includeName} exists is open. ${waysWords(includeName, tools)}`
      );
  }
}

/** The version list's entry of the active source. */
export const ACTIVE_ENTRY = '00000';

/** The version list's entry of the inactive source. */
export const INACTIVE_ENTRY = '99999';

/**
 * The entry whose content stands for the source at `version`: active the
 * active entry; inactive the inactive entry, else the active one (as ADT's
 * inactive read answers); a working area, none.
 */
export function entryFor(
  versions: readonly IObjectVersion[],
  version: ReadVersion,
): IObjectVersion | undefined {
  const entry = (id: string) => versions.find((one) => one.versionId === id);
  switch (version) {
    case 'active':
      return entry(ACTIVE_ENTRY);
    case 'inactive':
      return entry(INACTIVE_ENTRY) ?? entry(ACTIVE_ENTRY);
    case 'workingArea':
      return undefined;
  }
}

/** The mark beside a source read from the version history: the entry it came from. */
export function readFromMark(entry: IObjectVersion): AnswerObject {
  return {
    read_from: {
      via: 'version history',
      reason: `ADT refuses a read by a name over ${ADT_INCLUDE_NAME_LIMIT} characters (HTTP 500, SADT_RESOURCE 028)`,
      version_id: entry.versionId,
      state: entry.versionId === INACTIVE_ENTRY ? 'inactive' : 'active',
      ...(entry.updatedAt === undefined ? {} : { updated: entry.updatedAt }),
      ...(entry.author === undefined ? {} : { author: entry.author }),
      ...(entry.transportRequest === undefined
        ? {}
        : { transport: entry.transportRequest }),
    },
  };
}

/** The mark beside a class pool's include read from its class: where it is there. */
export function readFromClassMark(place: ClassPlace): AnswerObject {
  return {
    read_from: {
      via: 'class',
      reason: `ADT refuses a read by a name over ${ADT_INCLUDE_NAME_LIMIT} characters (HTTP 500, SADT_RESOURCE 028)`,
      ...place,
    },
  };
}

/** How the version history stands in for the direct read. */
export interface VersionFallback<T> {
  /** The include's version list, asked once. */
  readonly listVersions: () => Promise<IAdtResponse<VersionFeed, IAdtError>>;
  /** An entry's content, by the content URI the list gave. */
  readonly readContent: (
    contentUri: string,
  ) => Promise<IAdtResponse<string, IAdtError>>;
  /** A class pool's include, read from its class. */
  readonly readThroughClass: (
    pool: ClassPoolInclude,
    version: ReadVersion,
  ) => Promise<ClassRead>;
  /** The version asked; `undefined` where the part reads no source (metadata). */
  readonly version: ReadVersion | undefined;
  /** The content as the direct read's answer. */
  readonly as: (text: string) => T;
  /** Set to the mark once the answer is the version history's or the class's. */
  readonly mark: { beside: AnswerObject | undefined };
}

/**
 * The include read `read`, its refusal for the name's length answered from
 * the version history: on that refusal the include's version list is asked
 * once; where it holds the entry for the version asked, that entry's content
 * is the answer, `mark.beside` set to `readFromMark`. A class pool's include
 * is read from its class, `mark.beside` set to `readFromClassMark`, else
 * answered `ADT_CLASS_POOL_INCLUDE` with why. Otherwise the error
 * carries SAP's answer as it came (status, `adt_type`, messages, body), the
 * code `ADT_INCLUDE_NAME_TOO_LONG` and `nameTooLongWords`. Any other answer
 * is `read`'s as it came.
 */
export async function includeReadOrRefusal<T>(
  read: () => Promise<IAdtResponse<T, IAdtError>>,
  includeName: string,
  fallback: VersionFallback<T>,
  tools: VersionTools,
): Promise<IAdtResponse<T, IAdtError>> {
  const answered = await read();
  if (answered.ok) return answered;
  const error = answered.getError();
  const refusal = (
    code: string,
    message: string,
  ): IAdtResponse<T, IAdtError> => {
    const refused: IAdtError = { ...error, code, message };
    return { ok: false, getError: () => refused };
  };
  if (includeName.length <= ADT_INCLUDE_NAME_LIMIT && notFound(error)) {
    // SAP's 404 ExceptionResourceNotFound to the read: no such include at
    // that version, said with the way to one that exists — no further
    // request (compact: one request per call; a batch entry waits for no
    // other answer). Any other failure is SAP's answer as it came.
    return refusal(
      INCLUDE_NOT_FOUND,
      includeAbsentWords(includeName, fallback.version, tools),
    );
  }
  if (!refusedForItsLength(error, includeName)) return answered;
  const pool = classPoolOf(includeName);
  if (pool !== undefined) {
    // Its version list is not asked: it answers WB_VERSIONING 001 for a
    // method's include that exists.
    const read =
      fallback.version === undefined
        ? undefined
        : await fallback.readThroughClass(pool, fallback.version);
    if (read?.kind === 'read') {
      fallback.mark.beside = readFromClassMark(read.place);
      const value = fallback.as(read.text);
      return { ok: true, getResult: () => ({ value }) };
    }
    return refusal(
      CLASS_POOL_INCLUDE,
      classPoolIncludeWords(includeName, pool.className, read?.why, tools),
    );
  }
  const refusedWith = (
    presence: IncludePresence,
    failure: string | undefined,
  ): IAdtResponse<T, IAdtError> =>
    refusal(
      INCLUDE_NAME_TOO_LONG,
      nameTooLongWords(includeName, presence, tools, failure),
    );
  const listed = await fallback.listVersions();
  if (!listed.ok) {
    return refusedWith(presenceOf(listed), listed.getError().message);
  }
  const entry =
    fallback.version === undefined
      ? undefined
      : entryFor(listed.getResult().value.versions, fallback.version);
  if (entry === undefined) return refusedWith('exists', undefined);
  const content = await fallback.readContent(entry.contentUri);
  if (!content.ok) return refusedWith('exists', content.getError().message);
  fallback.mark.beside = readFromMark(entry);
  const value = fallback.as(content.getResult().value);
  return { ok: true, getResult: () => ({ value }) };
}
