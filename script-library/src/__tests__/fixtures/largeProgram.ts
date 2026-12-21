/**
 * A played program whose code lies in many includes, a few FORMs each, and
 * whose main source is the INCLUDE statements. Its connection answers the
 * outline, every source, every position and the metadata, and keeps the
 * trace.
 */
import {
  type Answer,
  PartsConnection,
  type Traced,
} from '../../../../src/__tests__/helpers/sourcePartsWorld';
import { declareSystemKind } from '../../../../src/lib/systemKind';

const INCLUDES = '/sap/bc/adt/programs/includes/';
const REL = 'http://www.sap.com/adt/relations/source';

export interface LargeProgram {
  readonly connection: PartsConnection;
  /** The names of its includes, in their order. */
  readonly includes: readonly string[];
}

interface Played {
  readonly includes: readonly string[];
  readonly respond: (request: Traced) => Answer | undefined;
}

/**
 * The program `name` with `count` includes of `forms` FORMs each, each FORM
 * of `lines` lines more; the first FORM ends with the lines `body`.
 */
function played(
  name: string,
  count: number,
  forms: number,
  lines: number,
  body: readonly string[],
): Played {
  const base = name.toLowerCase();
  const main = `/sap/bc/adt/programs/programs/${base}`;
  const link = (href: string) =>
    `<atom:link rel="${REL}/definitionIdentifier" href="${href}"/>`;
  const element = (type: string, named: string, href: string) =>
    `<abapsource:objectStructureElement adtcore:name="${named}" adtcore:type="${type}">${link(href)}</abapsource:objectStructureElement>`;
  const includes = Array.from(
    { length: count },
    (_each, at) => `${name}F${String(at + 1).padStart(4, '0')}`,
  );
  const texts = new Map<string, string>([
    [
      `${main}/source/main`,
      [
        `REPORT ${base}.`,
        ...includes.map((include) => `INCLUDE ${include.toLowerCase()}.`),
      ].join('\n'),
    ],
  ]);
  const places = new Map<string, readonly [string, number]>();
  const elements: string[] = [];
  for (const include of includes) {
    const address = `${INCLUDES}${include.toLowerCase()}/source/main`;
    const code = [`* ${include}`, `DATA gv_${include.toLowerCase()} TYPE i.`];
    for (let at = 1; at <= forms; at += 1) {
      const form = `${include}_${at}`;
      places.set(form, [address, code.length + 1]);
      elements.push(
        element('PROG/PU', form, `${address}#type=PROG%2FPU;name=${form}`),
      );
      code.push(
        `FORM ${form.toLowerCase()}.`,
        ...Array.from(
          { length: lines },
          (_line, line) => `  gv_${include.toLowerCase()} = ${line}. " counted`,
        ),
        ...(places.size === 1 ? body : []),
        'ENDFORM.',
      );
    }
    texts.set(address, code.join('\n'));
  }
  for (const include of includes)
    elements.push(
      element(
        'PROG/I',
        include,
        `${INCLUDES}${include.toLowerCase()}/source/main`,
      ),
    );
  const outline = `<abapsource:objectStructureElement xml:base="${main}/source/main" adtcore:name="${name}" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:atom="http://www.w3.org/2005/Atom">${link(`${main}/source/main`)}${elements.join('')}</abapsource:objectStructureElement>`;
  const metadata = `<program:abapProgram adtcore:name="${name}" adtcore:type="PROG/P" xmlns:program="http://www.sap.com/adt/programs/programs" xmlns:adtcore="http://www.sap.com/adt/core"/>`;
  const respond = ({ method, url }: Traced): Answer | undefined => {
    const path = url.split('?')[0] ?? '';
    if (path === `${main}/objectstructure`)
      return { status: 200, data: outline };
    if (path === main) return { status: 200, data: metadata };
    const text = texts.get(path);
    if (method === 'GET' && text !== undefined)
      return {
        status: 200,
        data: text,
        headers: { 'content-type': 'text/plain', etag: `etag-${path}` },
      };
    const place = places.get(url.slice(url.lastIndexOf('name=') + 5));
    if (path !== '/sap/bc/adt/navigation/target' || place === undefined)
      return undefined;
    return {
      status: 200,
      data: `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReference adtcore:uri="${place[0]}#start=${place[1]},5" xmlns:adtcore="http://www.sap.com/adt/core"/>`,
    };
  };
  return { includes, respond };
}

/** The programs given, each { name, includes, forms, lines, body }, over one connection. */
export function largePrograms(
  programs: readonly {
    readonly name: string;
    readonly includes: number;
    readonly forms?: number;
    readonly lines?: number;
    readonly body?: readonly string[];
  }[],
): LargeProgram {
  const all = programs.map(
    ({ name, includes, forms = 1, lines = 1, body = [] }) =>
      played(name, includes, forms, lines, body),
  );
  const connection = new PartsConnection((request) => {
    if (request.url === '/sap/bc/adt/communication/batch')
      return { status: 202 };
    for (const { respond } of all) {
      const answer = respond(request);
      if (answer !== undefined) return answer;
    }
    throw new Error(`no answer for ${request.method} ${request.url}`);
  });
  declareSystemKind(connection, 'onprem');
  return { connection, includes: all.flatMap(({ includes }) => includes) };
}
