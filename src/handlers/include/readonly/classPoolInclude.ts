/**
 * An include of a class pool, read through its class.
 *
 * A short dump names where it stopped by program and include:
 * `CL_X=====…CP`, `CL_X=====…CM003`, line 111. ADT refuses such an include
 * by its name's length (`longIncludeName.ts`), and its version list is the
 * method's, not the include's. ADT's own mapping of a place in a program
 * (`RuntimeDumps.locateInclude`) says where the include is in the class.
 * Measured on premise 2027-01-02, line 1 of each include of two classes:
 *
 * - `CMnnn`: the class's source, the line of the `METHOD`
 *   statement — line n of the include is n-1 lines below it;
 * - `CCIMP`, `CCDEF`, `CCMAC`, `CCAU`: the class's local include
 *   (`…/includes/implementations`, …), line 1 — the include is that source, line for line;
 * - `CU`, `CO`, `CI`, `CP`: a line of the class's source that
 *   opens no method — where the include ends is not said, so it is not read.
 *
 * The text answered is the include's own, so a line a dump names is the line
 * asked. The requests follow one another (the mapping, a method's outline,
 * the source).
 */

import { AdtRuntimeClient, classDocuments } from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { XMLParser } from 'fast-xml-parser';
import { createAdtClient } from '../../../lib/clients';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { ReadVersion } from '../../../lib/handlers/readVersion';
import { analyseException, readExceptionRefusal } from '../../../lib/readings';
import {
  at,
  field,
  leafText,
  parsedOrNothing,
} from '../../../lib/readings/parsed';
import { fragmentStart, hrefParts } from '../../../lib/sourceHref';
import { codeAnalyzerOf } from '../../../lib/sourceParts/codeAnalyzer';
import type { SourceObject } from '../../../lib/sourceParts/types';
import type { AdtReading } from '../../../lib/strategies/reading';
import { resultsFor } from '../../../lib/strategies/resultSets';

/** The length SAP pads a class's name to in its pool's include names. */
const PADDED_NAME = 30;

/** The class pool `includeName` belongs to, as the name's layout says. */
export interface ClassPoolInclude {
  readonly className: string;
  /** The pool's main program. */
  readonly program: string;
}

/**
 * The class pool whose include `includeName` is — the class's name padded
 * with `=` to 30 characters and a section that starts with `C` — or
 * `undefined` (an enhancement's sections start with `E`).
 */
export function classPoolOf(includeName: string): ClassPoolInclude | undefined {
  if (!includeName.slice(PADDED_NAME).startsWith('C')) return undefined;
  const padded = includeName.slice(0, PADDED_NAME);
  let end = padded.length;
  while (end > 0 && padded[end - 1] === '=') end -= 1;
  const className = padded.slice(0, end);
  return className === '' || className.includes('=')
    ? undefined
    : { className, program: `${padded}CP` };
}

/** Where an include is in its class. */
export interface ClassPlace {
  readonly class_name: string;
  /** The method whose implementation the include holds. */
  readonly method?: string;
  /** The class's local include it is: `implementations`, `definitions`, … */
  readonly local_include?: string;
  /** The line of that source the include's line 1 is. */
  readonly first_line: number;
}

/** What the class gave: the include's text and its place, or why not. */
export type ClassRead =
  | { readonly kind: 'read'; readonly text: string; readonly place: ClassPlace }
  | { readonly kind: 'not_read'; readonly why: string };

const notRead = (why: string): ClassRead => ({ kind: 'not_read', why });

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
  parseTagValue: false,
  processEntities: true,
});

/** The path segment before a local include's name in its URI. */
const INCLUDES = '/includes/';

/** The class a mapping's document names, its local include where it is one, and the line there. */
function mappedPlace(
  document: string,
): { name: string; local: string | undefined; line: number } | undefined {
  const reference = at(
    parsedOrNothing(parser, document),
    'sxt:uriMapping',
    'adtcore:objectReference',
  );
  const name = leafText(field(reference, '@_adtcore:name'));
  const { uri, fragment } = hrefParts(
    leafText(field(reference, '@_adtcore:uri')) ?? '',
  );
  const line =
    fragment === undefined ? undefined : fragmentStart(fragment)?.line;
  if (name === undefined || line === undefined) return undefined;
  const includes = uri.lastIndexOf(INCLUDES);
  return {
    name,
    local: includes < 0 ? undefined : uri.slice(includes + INCLUDES.length),
    line,
  };
}

/** The lines `first` to `last` (from 1) of `text`, its line ends kept. */
const linesOf = (text: string, first: number, last: number) =>
  text
    .split('\n')
    .slice(first - 1, last)
    .join('\n');

/** The method implemented from line `line` of the class's source. */
async function readMethod(
  context: HandlerContext,
  className: string,
  line: number,
  version: ReadVersion,
): Promise<ClassRead> {
  const analyzer = codeAnalyzerOf(context);
  const object: SourceObject = { type: 'CLAS/OC', name: className };
  // The mapping's line is the active source's, whatever version is read.
  const outline = await analyzer.outline(object, { version: 'active' });
  if (outline.kind !== 'ok') {
    return notRead(`the outline of ${className} was not read`);
  }
  const address = outline.value.elements.find(
    (element) =>
      element.address?.side === 'implementation' &&
      element.lines?.first === line,
  )?.address;
  if (address === undefined) {
    return notRead(
      `it starts at line ${line} of the source of class ${className}, where no method's implementation starts`,
    );
  }
  const parts = await analyzer.part(object, [{ address }], {
    version,
    ...(version === 'active' ? { outline: outline.value } : {}),
  });
  const part = parts.kind === 'ok' ? parts.value[0] : undefined;
  if (part?.kind !== 'ok') {
    return notRead(
      `it is method ${address.name} of class ${className}, whose ${version} source was not read`,
    );
  }
  const { text, firstLine, lastLine } = part.value;
  return {
    kind: 'read',
    text: linesOf(text, firstLine, lastLine),
    place: {
      class_name: className,
      method: address.name,
      first_line: firstLine,
    },
  };
}

/** The read of a class's local include, by the name the mapping gives it. */
function localRead(
  context: HandlerContext,
  local: string,
  className: string,
  version: ReadVersion,
): Promise<IAdtResponse<AdtReading<string>, IAdtError>> | undefined {
  const client = createAdtClient(context.connection, context.logger);
  const results = resultsFor(classDocuments);
  const options = { analyse: analyseException };
  switch (local) {
    case 'implementations':
      return client
        .getLocalTypes(results)
        .read({ className }, version, options);
    case 'definitions':
      return client
        .getLocalDefinitions(results)
        .read({ className }, version, options);
    case 'macros':
      return client
        .getLocalMacros(results)
        .read({ className }, version, options);
    case 'testclasses':
      return client
        .getLocalTestClass(results)
        .read({ className }, version, options);
    default:
      return undefined;
  }
}

/** What SAP said to a request it refused: its message, else the failure's. */
function saidBy(error: IAdtError): string {
  const refusal = readExceptionRefusal(error.response?.data);
  return refusal?.messages[0]?.text ?? error.message;
}

/** The include `includeName` of the class pool `pool`, read from the class at `version`. */
export async function readThroughClass(
  context: HandlerContext,
  includeName: string,
  pool: ClassPoolInclude,
  version: ReadVersion,
): Promise<ClassRead> {
  const located = await new AdtRuntimeClient(context.connection, context.logger)
    .getDumps()
    .locateInclude(
      { program: pool.program, include: includeName, line: 1 },
      { analyse: analyseException },
    );
  if (!located.ok) {
    return notRead(
      `SAP does not say where it is in the class (${saidBy(located.getError())})`,
    );
  }
  const place = mappedPlace(located.getResult().value);
  if (place === undefined) {
    return notRead('SAP does not say where it is in the class');
  }
  if (place.local === undefined) {
    return readMethod(context, place.name, place.line, version);
  }
  const answered = await localRead(context, place.local, place.name, version);
  if (answered === undefined) {
    return notRead(`SAP places it in ${place.local} of class ${place.name}`);
  }
  return answered.ok
    ? {
        kind: 'read',
        text: answered.getResult().value.raw,
        place: {
          class_name: place.name,
          local_include: place.local,
          first_line: place.line,
        },
      }
    : notRead(
        `it is the local include ${place.local} of class ${place.name}, whose ${version} source was not read (${saidBy(answered.getError())})`,
      );
}
