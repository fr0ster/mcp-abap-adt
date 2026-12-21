/**
 * A played function group whose code lies in many includes: function
 * modules, an include of FORMs each, two local classes, each declared in
 * one include and implemented in another, a dialog module. Its connection answers the
 * outline, every source and every position, and keeps the trace.
 */
import {
  type Answer,
  PartsConnection,
  type Traced,
} from '../../../../src/__tests__/helpers/sourcePartsWorld';
import { declareSystemKind } from '../../../../src/lib/systemKind';

const GROUP = '/sap/bc/adt/functions/groups/zbig';
const REL = 'http://www.sap.com/adt/relations/source';

/** A unit as the corpus describes it, with the code and the place played for it. */
export interface PlayedUnit {
  readonly description: string;
  readonly text: string;
  readonly include: string;
  readonly firstLine: number;
}

export interface LargeGroup {
  readonly connection: PartsConnection;
  readonly units: readonly PlayedUnit[];
  /** The sources the group's code is in. */
  readonly includes: readonly string[];
}

const two = (at: number): string => String(at).padStart(2, '0');

/** The group with `formIncludes` includes of three FORMs each and `modules` function modules. */
export function largeGroup(formIncludes: number, modules: number): LargeGroup {
  const texts = new Map<string, string>();
  const places = new Map<string, readonly [string, number, number]>();
  const units: PlayedUnit[] = [];
  const elements: string[] = [];
  const includeOf = (name: string) => `${GROUP}/includes/${name}/source/main`;
  const link = (rel: string, href: string) =>
    `<atom:link rel="${REL}/${rel}" href="${href}"/>`;
  const element = (name: string, type: string, inner: string) =>
    `<abapsource:objectStructureElement adtcore:name="${name}" adtcore:type="${type}">${inner}</abapsource:objectStructureElement>`;

  const lines = (include: string, first: number, last: number) =>
    (texts.get(include) ?? '')
      .split('\n')
      .slice(first - 1, last)
      .join('\n');
  // Two local classes, each declared in one include and implemented in another.
  const classes = new Map<string, readonly [string, string]>();
  for (const nr of ['01', '02']) {
    const name = `LCL_${nr}`;
    const definition = includeOf(`lzbigd${nr}`);
    const implementation = includeOf(`lzbigp${nr}`);
    classes.set(name, [definition, implementation]);
    texts.set(
      definition,
      `CLASS ${name} DEFINITION.\n  PUBLIC SECTION.\n    METHODS run_${nr}.\nENDCLASS.`,
    );
    texts.set(
      implementation,
      `CLASS ${name} IMPLEMENTATION.\n  METHOD run_${nr}.\n    CALL FUNCTION 'Z_BIG_${nr}'.\n  ENDMETHOD.\nENDCLASS.`,
    );
    const method = `RUN_${nr}`;
    const target = `${definition}#type=FUGR%2FPLM;name=${name}${'%20'.repeat(24)}${method}`;
    elements.push(
      element(
        name,
        'FUGR/PL',
        link(
          'definitionIdentifier',
          `${definition}#type=FUGR%2FPL;name=${name}`,
        ) +
          element(
            method,
            'FUGR/PLM',
            link('definitionIdentifier', target) +
              link('implementationIdentifier', target),
          ),
      ),
    );
    places.set(`PLM ${method}`, [implementation, 2, 9]);
    units.push({
      description: `FUGR ZBIG / method ${name}=>${method}: full code`,
      text: lines(implementation, 2, 4),
      include: implementation,
      firstLine: 2,
    });
  }
  for (let at = 1; at <= formIncludes; at += 1) {
    const include = includeOf(`lzbigf${two(at)}`);
    const forms = [1, 2, 3].map((nr) => `form_${two(at)}_${nr}`);
    texts.set(
      include,
      forms
        .map(
          (form) =>
            `FORM ${form} USING iv TYPE i.\n  PERFORM ${form}(saplzbig).\nENDFORM.`,
        )
        .join('\n'),
    );
    for (const [nr, form] of forms.entries()) {
      const name = form.toUpperCase();
      const first = nr * 3 + 1;
      elements.push(
        element(
          name,
          'FUGR/PU',
          link(
            'definitionIdentifier',
            `${include}#type=FUGR%2FPU;name=${name}`,
          ),
        ),
      );
      places.set(`PU ${name}`, [include, first, 5]);
      units.push({
        description: `FUGR ZBIG / form ${name}: full code`,
        text: lines(include, first, first + 2),
        include,
        firstLine: first,
      });
    }
  }
  const dialog = includeOf('lzbigi01');
  texts.set(dialog, 'MODULE user_command INPUT.\n  LEAVE SCREEN.\nENDMODULE.');
  elements.push(
    element(
      'USER_COMMAND',
      'FUGR/PM',
      link(
        'definitionIdentifier',
        `${dialog}#type=FUGR%2FPM;name=USER_COMMAND`,
      ),
    ),
  );
  places.set('PM USER_COMMAND', [dialog, 1, 7]);
  units.push({
    description: 'FUGR ZBIG / module USER_COMMAND: full code',
    text: texts.get(dialog) ?? '',
    include: dialog,
    firstLine: 1,
  });
  const included = [...texts.keys()].map((include) =>
    element(
      (include.split('/').at(-3) ?? '').toUpperCase(),
      'FUGR/I',
      link('definitionIdentifier', include),
    ),
  );
  const modulesListed: string[] = [];
  for (let at = 1; at <= modules; at += 1) {
    const name = `Z_BIG_${two(at)}`;
    const include = `${GROUP}/fmodules/${name.toLowerCase()}/source/main`;
    texts.set(
      include,
      `FUNCTION ${name.toLowerCase()}.\n  PERFORM form_${two(at)}_1 USING 1.\nENDFUNCTION.`,
    );
    modulesListed.push(
      element(name, 'FUGR/FF', link('definitionIdentifier', include)),
    );
    units.push({
      description: `FUGR ZBIG / function ${name}: full code`,
      text: texts.get(include) ?? '',
      include,
      firstLine: 1,
    });
  }
  const document = (base: string, inner: string) =>
    `<abapsource:objectStructureElement xml:base="${base}" adtcore:name="ZBIG" adtcore:type="FUGR/F" xmlns:adtcore="http://www.sap.com/adt/core" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:atom="http://www.w3.org/2005/Atom">${link('definitionIdentifier', `${GROUP}/source/main`)}${inner}</abapsource:objectStructureElement>`;
  const own = document(
    `${GROUP}/source/main`,
    [...included, ...modulesListed].join(''),
  );
  const whole = document(
    '/sap/bc/adt/programs/includes/lzbigd01/source/main',
    [...elements, ...included, ...modulesListed].join(''),
  );

  const respond = ({ method, url, body }: Traced): Answer => {
    if (url === '/sap/bc/adt/communication/batch') return { status: 202 };
    const path = url.split('?')[0] ?? '';
    if (path === `${GROUP}/objectstructure`) return { status: 200, data: own };
    if (path.endsWith('/lzbigd01/objectstructure'))
      return { status: 200, data: whole };
    if (path === `${GROUP}/source/main`)
      return { status: 200, data: 'INCLUDE lzbigd01.' };
    // An include is read by the group's address and by its own.
    const ADDRESS = '/sap/bc/adt/programs/includes/';
    const text = texts.get(
      path.startsWith(ADDRESS)
        ? `${GROUP}/includes/${path.slice(ADDRESS.length)}`
        : path,
    );
    if (method === 'GET' && text !== undefined)
      return {
        status: 200,
        data: text,
        headers: { 'content-type': 'text/plain', etag: `etag-${path}` },
      };
    const named = url.slice(url.indexOf('#type=') + '#type='.length);
    const type = named.slice(named.indexOf('%2F') + 3, named.indexOf(';'));
    const name = named.split('%20').at(-1)?.split('name=').at(-1) ?? '';
    // A local class: its source as the body leads to its definition, its link alone to its implementation.
    const declared = type === 'PL' ? classes.get(name) : undefined;
    const place =
      declared === undefined
        ? places.get(`${type} ${name}`)
        : ([declared[body === undefined ? 1 : 0], 1, 6] as const);
    if (path !== '/sap/bc/adt/navigation/target' || place === undefined)
      throw new Error(`no answer for ${method} ${url}`);
    const [include, line, column] = place;
    return {
      status: 200,
      data: `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReference adtcore:uri="${include}#start=${line},${column}" xmlns:adtcore="http://www.sap.com/adt/core"/>`,
    };
  };
  const connection = new PartsConnection(respond);
  declareSystemKind(connection, 'onprem');
  return { connection, units, includes: [...texts.keys()] };
}

/** The requests sent: a batch, with all its parts, is one. */
export function requestsOf(connection: PartsConnection): number {
  const alone = connection.trace.filter((each) => each.envelope === undefined);
  const envelopes = new Set(
    connection.trace.flatMap((each) => each.envelope ?? []),
  );
  return alone.length + envelopes.size;
}
