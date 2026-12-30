/**
 * A recording connection (spec §4.2): an `IAbapConnection` that answers
 * from recorded or written answers and keeps the trace of every request —
 * method, URL, headers, body, stateful or not, and the envelope a request
 * travelled in. A `/communication/batch` envelope is opened: each part is
 * answered on its own and traced with the envelope's number.
 *
 * Ported from adt-code-analyzer's own test helper, so lib's tests run the
 * shipped analyzer over the same recorded worlds.
 */

import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';

export interface Traced {
  method: string;
  /** The path and query as sent, decoded once. */
  url: string;
  body?: string | undefined;
  contentType?: string | undefined;
  stateful: boolean;
  /** The envelope's number (from 1) a part travelled in; absent for a request alone. */
  envelope?: number | undefined;
}

export interface Answer {
  status: number;
  data?: string | undefined;
  headers?: Record<string, string> | undefined;
}

export type Responder = (request: Traced) => Answer;

function headerOf(
  headers: Record<string, unknown> | undefined,
  name: string,
): string | undefined {
  for (const [key, value] of Object.entries(headers ?? {}))
    if (key.toLowerCase() === name.toLowerCase() && typeof value === 'string')
      return value;
  return undefined;
}

function decoded(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

/** A refusal as a connection rejects it: an error carrying the response. */
function refused(answer: IAdtWireResponse): Error {
  return Object.assign(
    new Error(`Request failed with status code ${answer.status}`),
    {
      response: answer,
    },
  );
}

/** The inner requests of an envelope body. */
function parts(
  body: string,
  boundary: string,
): {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}[] {
  const found: {
    method: string;
    url: string;
    headers: Record<string, string>;
    body: string;
  }[] = [];
  // The CRLF before the closing delimiter is the delimiter's (RFC 2046).
  const closed = body.split(`\r\n--${boundary}--`).join(`--${boundary}--`);
  for (const chunk of closed.split(`--${boundary}`)) {
    const start = chunk.indexOf('\r\n\r\n');
    if (start === -1) continue;
    const inner = chunk.slice(start + 4);
    const headerEnd = inner.indexOf('\r\n\r\n');
    if (headerEnd === -1) continue;
    const [requestLine, ...headerLines] = inner
      .slice(0, headerEnd)
      .split('\r\n');
    const [method, url] = (requestLine ?? '').split(' ');
    const headers: Record<string, string> = {};
    for (const line of headerLines) {
      const colon = line.indexOf(':');
      if (colon > 0)
        headers[line.slice(0, colon)] = line.slice(colon + 1).trim();
    }
    let content = inner.slice(headerEnd + 4);
    if (content.endsWith('\r\n')) content = content.slice(0, -2);
    found.push({
      method: method ?? '',
      url: url ?? '',
      headers,
      body: content,
    });
  }
  return found;
}

export class PartsConnection implements IAbapConnection {
  readonly trace: Traced[] = [];
  private session: 'stateful' | 'stateless' = 'stateless';
  private envelopes = 0;

  constructor(private readonly respond: Responder) {}

  async connect(): Promise<void> {}
  async getBaseUrl(): Promise<string> {
    return '';
  }
  getSessionId(): string | null {
    return null;
  }
  setSessionType(type: 'stateful' | 'stateless'): void {
    this.session = type;
  }
  getSessionType(): 'stateful' | 'stateless' {
    return this.session;
  }

  /** The trace as one line per request: `METHOD url`, a part prefixed by its envelope. */
  lines(): string[] {
    return this.trace.map(
      (each) =>
        `${each.envelope === undefined ? '' : `[${each.envelope}] `}${each.method} ${each.url}`,
    );
  }

  async makeAdtRequest(
    options: IAbapRequestOptions,
  ): Promise<IAdtWireResponse> {
    const contentType = headerOf(options.headers, 'Content-Type');
    if (
      options.url.endsWith('/communication/batch') &&
      contentType !== undefined
    ) {
      const boundary = contentType.slice(contentType.indexOf('boundary=') + 9);
      this.envelopes += 1;
      const envelope = this.envelopes;
      const answers: string[] = [];
      const envelopeAnswer = this.respond({
        method: 'POST',
        url: '/sap/bc/adt/communication/batch',
        stateful: this.session === 'stateful',
      });
      if (envelopeAnswer.status >= 300)
        throw refused({
          status: envelopeAnswer.status,
          statusText: 'refused',
          headers: envelopeAnswer.headers ?? {},
          data: envelopeAnswer.data ?? '',
        });
      for (const part of parts(String(options.data ?? ''), boundary)) {
        const traced: Traced = {
          method: part.method,
          url: decoded(part.url),
          // A part with no body carries only line breaks before the next delimiter.
          body:
            headerOf(part.headers, 'Content-Type') === undefined &&
            part.body.split('\r').join('').split('\n').join('') === ''
              ? undefined
              : part.body,
          contentType: headerOf(part.headers, 'Content-Type'),
          stateful: this.session === 'stateful',
          envelope,
        };
        this.trace.push(traced);
        const answer = this.respond(traced);
        const headers = Object.entries(
          answer.headers ?? { 'content-type': 'application/xml' },
        )
          .map(([key, value]) => `${key}: ${value}\r\n`)
          .join('');
        answers.push(
          `--answer\r\nContent-Type: application/http\r\n\r\nHTTP/1.1 ${answer.status} X\r\n${headers}\r\n${answer.data ?? ''}\r\n`,
        );
      }
      return {
        status: 202,
        statusText: 'Accepted',
        headers: { 'content-type': 'multipart/mixed; boundary=answer' },
        data: `${answers.join('')}--answer--\r\n`,
      };
    }
    const query =
      options.params === undefined
        ? ''
        : new URLSearchParams(
            Object.entries(options.params ?? {}).map(
              ([key, value]): [string, string] => [key, String(value)],
            ),
          ).toString();
    const url =
      query === ''
        ? options.url
        : `${options.url}${options.url.includes('?') ? '&' : '?'}${query}`;
    const traced: Traced = {
      method: options.method ?? 'GET',
      url: decoded(url),
      body: typeof options.data === 'string' ? options.data : undefined,
      contentType,
      stateful: this.session === 'stateful',
    };
    this.trace.push(traced);
    const answer = this.respond(traced);
    const wire: IAdtWireResponse = {
      status: answer.status,
      statusText: answer.status < 300 ? 'OK' : 'refused',
      headers: answer.headers ?? {},
      data: answer.data ?? '',
    };
    if (answer.status >= 300) throw refused(wire);
    return wire;
  }
}

import * as fs from 'node:fs';
import * as path from 'node:path';
import { declareSystemKind } from '../../lib/systemKind';
import { corpusBody } from './adtCorpus';
import { repositoryRoot } from './repoRoot';

const FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'source-parts',
  'analyzer',
);

/** A fixture of the analyzer's worlds. */
export function fixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

export const PROGRAM = '/sap/bc/adt/programs/programs/zprog/source/main';
export const INCLUDE = '/sap/bc/adt/programs/includes/zprog_i01/source/main';
export const GROUP = '/sap/bc/adt/functions/groups/zfg';
export const D01 = `${GROUP}/includes/lzfgd01/source/main`;
export const D02 = `${GROUP}/includes/lzfgd02/source/main`;
export const P01 = `${GROUP}/includes/lzfgp01/source/main`;
export const F01 = `${GROUP}/includes/lzfgf01/source/main`;
export const I01 = `${GROUP}/includes/lzfgi01/source/main`;
export const MODULE = `${GROUP}/fmodules/z_fg_run/source/main`;
export const E01 = `${GROUP}/includes/lzfge01/source/main`;
export const CLASS = '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl';
export const CLASS_MAIN = `${CLASS}/source/main`;
export const CLASS_DEFINITIONS = `${CLASS}/includes/definitions`;
export const CLASS_IMPLEMENTATIONS = `${CLASS}/includes/implementations`;

const reference = (include: string, line: number, column: number) =>
  `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReference adtcore:uri="${include}#start=${line},${column}" xmlns:adtcore="http://www.sap.com/adt/core"/>`;

const refusal = (code: string) =>
  `<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="uriMappingError"/><message lang="EN">${code}</message></exc:exception>`;

/** Which requests a world refuses, by a part of their URL. */
export interface Refusals {
  outline?: boolean;
  envelope?: boolean;
  /** Navigations whose `uri` names this fragment's name. */
  navigation?: readonly string[];
  /** Source reads of these includes. */
  source?: readonly string[];
  /** Answer a navigation at another place: name → `[include, line, column]`. */
  moved?: Readonly<Record<string, [string, number, number]>>;
  /** Answer a navigation sent with a body at another place: name → `[include, line, column]`. */
  movedWithBody?: Readonly<Record<string, [string, number, number]>>;
  /** Replace the program's outline. */
  programOutline?: string;
  /** Replace the function group include's outline. */
  groupIncludeOutline?: string;
  /** The outline SAP answers for an include, that of what uses it: include, in lower case → document. */
  includeOutlines?: Readonly<Record<string, string>>;
  /** Replace a source, or answer one the world does not hold: include → text. */
  texts?: Readonly<Record<string, string>>;
}

const SOURCES: Record<string, string> = {
  [PROGRAM]: 'zprog.abap.txt',
  [INCLUDE]: 'zprog_i01.abap.txt',
  [D01]: 'lzfgd01.abap.txt',
  [D02]: 'lzfgd02.abap.txt',
  [P01]: 'lzfgp01.abap.txt',
  [F01]: 'lzfgf01.abap.txt',
  [I01]: 'lzfgi01.abap.txt',
  [MODULE]: 'z_fg_run.abap.txt',
  [E01]: 'lzfge01.abap.txt',
  [CLASS_MAIN]: 'zcl_main.abap.txt',
  [CLASS_DEFINITIONS]: 'zcl_definitions.abap.txt',
  [CLASS_IMPLEMENTATIONS]: 'zcl_implementations.abap.txt',
};

/** The place each fragment's name navigates to, without a body and with one. */
const NAVIGATIONS: Record<
  string,
  { bare: [string, number, number]; body?: [string, number, number] }
> = {
  'PROG/PU;name=CALC': { bare: [PROGRAM, 23, 5] },
  'PROG/PU;name=INC_FORM': { bare: [INCLUDE, 1, 5] },
  'PROG/PM;name=USER_COMMAND': { bare: [PROGRAM, 32, 7] },
  'PROG/PU;name=ODD': { bare: ['/sap/bc/adt/other/odd/source/main', 1, 5] },
  'PROG/PN;name=LIF': { bare: [PROGRAM, 2, 10] },
  'PROG/PL;name=LCL': { bare: [PROGRAM, 11, 6], body: [PROGRAM, 5, 6] },
  'PROG/PLM;name=LCL': { bare: [PROGRAM, 12, 9] },
  'FUGR/PU;name=FG_FORM': { bare: [F01, 1, 5] },
  'FUGR/PM;name=FG_MODULE': { bare: [I01, 1, 7] },
  'FUGR/PL;name=LCL_FG': { bare: [D01, 1, 6], body: [P01, 1, 6] },
  'FUGR/PLM;name=LCL_FG': { bare: [P01, 2, 9] },
  'FUGR/PLM;name=LCL_TWO': { bare: [P01, 6, 9] },
};

export function world(
  refusals: Refusals = {},
  variant: 'onprem' | 'cloud' = 'onprem',
) {
  const respond = (request: Traced): Answer => {
    const { method, url } = request;
    if (url === '/sap/bc/adt/communication/batch')
      return { status: refusals.envelope ? 500 : 202 };
    if (method === 'GET' && url.includes('/objectstructure')) {
      if (refusals.outline) return { status: 404, data: refusal('no outline') };
      for (const [name, outline] of Object.entries(
        refusals.includeOutlines ?? {},
      ))
        if (url.startsWith(`/sap/bc/adt/programs/programs/${name}/`))
          return { status: 200, data: outline };
      if (url.startsWith('/sap/bc/adt/programs/programs/zprog/'))
        return {
          status: 200,
          data: refusals.programOutline ?? fixture('program-outline.xml'),
        };
      if (url.startsWith(`${GROUP}/objectstructure`))
        return { status: 200, data: fixture('group-outline.xml') };
      if (url.startsWith('/sap/bc/adt/programs/includes/lzfgtop/'))
        return {
          status: 200,
          data:
            refusals.groupIncludeOutline ??
            fixture('group-include-outline.xml'),
        };
      if (url.startsWith(`${CLASS}/objectstructure`))
        return {
          status: 200,
          data: corpusBody('read-outline-local-class--01-objectstructure'),
        };
    }
    if (method === 'GET') {
      const include = url.split('?')[0] ?? '';
      const file = SOURCES[include];
      const text =
        refusals.texts?.[include] ??
        (file === undefined ? undefined : fixture(file));
      if (text !== undefined) {
        if (refusals.source?.includes(include))
          return { status: 500, data: refusal('no source') };
        return {
          status: 200,
          data: text,
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            etag: `etag-${file ?? include}`,
          },
        };
      }
      // A class has no local include it did not write.
      if (include.startsWith(`${CLASS}/includes/`))
        return { status: 404, data: refusal('Resource does not exist.') };
    }
    if (
      method === 'POST' &&
      url.startsWith('/sap/bc/adt/navigation/target?uri=')
    ) {
      if (url.includes('%2FPE;') || url.includes('%2FPLE;'))
        throw new Error(`navigated an event: ${url}`);
      for (const [name, place] of Object.entries(NAVIGATIONS)) {
        const [type, rest] = name.split(';');
        if (!url.includes(`${type?.replace('/', '%2F')};${rest}`)) continue;
        if (refusals.navigation?.some((each) => name.endsWith(each)))
          return { status: 400, data: refusal('EU/061') };
        const moved =
          request.body !== undefined &&
          refusals.movedWithBody?.[name] !== undefined
            ? refusals.movedWithBody[name]
            : refusals.moved?.[name];
        const [include, line, column] =
          moved ??
          (request.body !== undefined && place.body !== undefined
            ? place.body
            : place.bare);
        return { status: 200, data: reference(include, line, column) };
      }
      // Any other form of a replaced program: its FORM statement there.
      const name = url.slice(url.indexOf('name=') + 5).toLowerCase();
      const text = refusals.texts?.[PROGRAM];
      if (text !== undefined && url.includes('PROG%2FPU;')) {
        const line = text.split('\n').indexOf(`FORM ${name}.`);
        if (line !== -1)
          return { status: 200, data: reference(PROGRAM, line + 1, 5) };
      }
    }
    throw new Error(`no answer for ${method} ${url}`);
  };
  const connection = new PartsConnection(respond);
  declareSystemKind(connection, variant);
  return connection;
}

/** The group include's outline with a second provisional RUN of LCL_FG, linked into `…D02`, which SAP places in `…P01` too. */
export function twoRuns(): string {
  return fixture('group-include-outline.xml').replace(
    '<abapsource:objectStructureElement adtcore:name="FG_FORM"',
    `<abapsource:objectStructureElement adtcore:name="LCL_FG" include="LZFGD02" adtcore:type="FUGR/PL"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${GROUP}/includes/lzfgd02/source/main#type=FUGR%2FPL;name=LCL_FG"/><abapsource:objectStructureElement adtcore:name="RUN" clif_name="LCL_FG" adtcore:type="FUGR/PLM"><atom:link rel="http://www.sap.com/adt/relations/source/implementationIdentifier" href="${GROUP}/includes/lzfgd02/source/main#type=FUGR%2FPLM;name=LCL_FG%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20RUN"/></abapsource:objectStructureElement></abapsource:objectStructureElement>\n  <abapsource:objectStructureElement adtcore:name="FG_FORM"`,
  );
}

/** The group include's outline with RUN of LCL_FG listed twice, identically (one link). */
export function identicalRuns(): string {
  const outline = fixture('group-include-outline.xml');
  const start = outline.indexOf(
    '    <abapsource:objectStructureElement adtcore:name="RUN"',
  );
  const end =
    outline.indexOf('</abapsource:objectStructureElement>', start) +
    '</abapsource:objectStructureElement>'.length;
  const run = outline.slice(start, end);
  return `${outline.slice(0, end)}\n${run}${outline.slice(end)}`;
}

/** The group include's outline with event handlers in an include `…E01`, `GET PERNR` among them. */
export function groupEvents(): string {
  return fixture('group-include-outline.xml').replace(
    '<abapsource:objectStructureElement adtcore:name="FG_FORM"',
    `<abapsource:objectStructureElement adtcore:name="START-OF-SELECTION" adtcore:type="FUGR/PE"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${E01}#type=FUGR%2FPE;name=START-OF-SELECTION"/></abapsource:objectStructureElement>\n  <abapsource:objectStructureElement adtcore:name="GET PERNR" adtcore:type="FUGR/PE"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${E01}#type=FUGR%2FPE;name=GET%20PERNR"/></abapsource:objectStructureElement>\n  <abapsource:objectStructureElement adtcore:name="FG_FORM"`,
  );
}
