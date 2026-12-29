/**
 * What an ATC worklist says, small enough to act on.
 *
 * `getFindings()` answers the worklist document as ADT sent it — the runtime
 * family injects no result set, so the shaping is this layer's, the same way
 * it is for every `RuntimeX` tool. And the document is mostly not findings: a
 * run over one package answered 18 KB, of which 21 `atcobject:object`
 * elements were the objects checked, 11 `scaAttribute` elements were column
 * labels for a UI nobody here has, and six were the findings
 * (`atc-findings-worklist` in the corpus, measured 2026-09-20).
 *
 * **Written against that capture, not against a guess.** There was no ATC
 * document in the corpus at all until this tool needed one, and a reading
 * invented from the shape a document *probably* has is how element names
 * nothing sends end up in a parser.
 *
 * An object element carries the object; the finding inside it carries where
 * and what. Both halves are needed: the finding's `location` names the source
 * position, which for a function module is the include rather than the object
 * the run was asked about.
 *
 * **Parsed, not matched.** This read the document with regular expressions
 * over literal `atcobject:`/`atcfinding:`/`adtcore:` prefixes until review
 * pointed out what that costs: an XML prefix is chosen by whoever writes the
 * document, so a byte-for-byte equivalent worklist bound to the same
 * namespaces under `o:`/`f:`/`c:` would have answered no objects and no
 * findings — silently, reading exactly like a clean check. Entities were the
 * other half: a `messageTitle` carrying `&amp;` reached the caller with the
 * escape still in it. `fast-xml-parser` with `removeNSPrefix` settles both,
 * and it is what the ATC parse inside adt-clients uses, and what
 * `reading.ts` and `packageWalk.ts` here use.
 */

import { XMLParser } from 'fast-xml-parser';
import {
  about,
  type Column,
  type Head,
  type HeadShape,
  headShape,
  type LabelOf,
  type ListedMark,
  type ListingDeclaration,
  type RowSchemas,
  rows,
  type Written,
  writeListing,
} from '../detail';
import { fragmentStart, fragmentValue, hrefParts } from '../sourceHref';
import { ELEMENT_TYPES } from '../sourceParts/elementTypes';
import { parseXml } from '../xml/node';

import {
  child,
  childAt,
  type Element,
  isElement,
  isList,
  type XmlList,
  type XmlNode,
  type XmlRead,
} from '../xml/tree';

export interface AtcFinding {
  /** `adtcore:name` of the enclosing object element. */
  object: string;
  /** `adtcore:type` — `CLAS`, `FUGR`, `TABL`… */
  object_type: string;
  /**
   * The line of the source `location` names: `#start=LINE,COLUMN`'s line,
   * or, for a finding SAP placed in a class method (`#type=CLAS%2FOM;
   * name=METHOD;start=LINE`, LINE within the method), the method's `METHOD`
   * line in the class source plus LINE - 1 (`atcMethodLines.ts`). Absent
   * when it cannot be established: `line_note` says why.
   */
  line?: number | undefined;
  /** The source the position is in, without the fragment. */
  location?: string | undefined;
  /** 1, 2 or 3 as the document gives it. */
  priority?: number | undefined;
  /** `checkTitle` — what ran, in words. */
  check?: string | undefined;
  /** `messageTitle` — what it found. */
  message?: string | undefined;
  /** The class method SAP placed the finding in, decoded (`IF_X~RUN`). */
  method?: string | undefined;
  /** The line within that method SAP gave, line 1 its `METHOD` statement. */
  method_line?: number | undefined;
  /** Why `line` is absent, naming the method or part and the line in it. */
  line_note?: string | undefined;
}

/** The finding's `quickfixes` element, its flags as the document gives them. */
export interface AtcQuickfixFlags {
  manual?: boolean | undefined;
  automatic?: boolean | undefined;
  pseudo?: boolean | undefined;
  /** `aiBasedQF`. */
  ai_based?: boolean | undefined;
  /** `ai_enabled`. */
  ai_enabled?: boolean | undefined;
}

/**
 * Everything `detail: 'full'` answers: the terse fields and what else the
 * captured worklist carries per finding.
 */
export interface AtcFindingFull extends AtcFinding {
  /** From `location`'s `#start=LINE,COLUMN`, absent when it carries none. */
  column?: number | undefined;
  /** `checkId`. */
  check_id?: string | undefined;
  /** `checkClass` — the check's ABAP class. */
  check_class?: string | undefined;
  /** `messageId`. */
  message_id?: string | undefined;
  /**
   * The `href` of the finding's `atom:link` whose `rel` is ADT's
   * documentation relation (`/sap/bc/adt/documentation/atc/…`).
   */
  documentation_uri?: string | undefined;
  /** `exemptionApproval`, verbatim (`-` in every captured finding). */
  exemption_approval?: string | undefined;
  /** `exemptionKind`, verbatim; absent when empty. */
  exemption_kind?: string | undefined;
  /** Which kinds of quick fix the finding offers. */
  quickfixes?: AtcQuickfixFlags | undefined;
  /**
   * `true` on a finding `GetATCResult` took from the stored result (#497),
   * its `message` SAP's short text: an exempted finding the worklist lacks,
   * or every finding when the answer is the result's own. Absent on every
   * other finding.
   */
  short_text?: true | undefined;
}

/** The terse fields of a finding, in the order they were always answered. */
/** The terse rows' columns of a finding. */
export const FINDING_COLUMNS = [
  'object',
  'object_type',
  'location',
  'line',
  'column',
  'priority',
  'check',
  'message',
  'method',
  'method_line',
  'line_note',
] as const;

/** A finding's cells in a terse row, in {@link FINDING_COLUMNS}' order. */
export function findingCells(finding: AtcFindingFull): string[] {
  return [
    finding.object,
    finding.object_type,
    finding.location ?? '',
    finding.line === undefined ? '' : String(finding.line),
    finding.column === undefined ? '' : String(finding.column),
    finding.priority === undefined ? '' : String(finding.priority),
    finding.check ?? '',
    finding.message ?? '',
    finding.method ?? '',
    finding.method_line === undefined ? '' : String(finding.method_line),
    finding.line_note ?? '',
  ];
}

/** What each terse column of a finding tells, in domain words. */
const FINDING_MEANS: Readonly<
  Record<(typeof FINDING_COLUMNS)[number], string>
> = {
  object: 'its object',
  object_type: "its object's type",
  location: 'the part of the source it is in',
  line: 'its line in that source',
  column: 'its offset at that position',
  priority: 'its priority',
  check: 'the check that found it',
  message: 'what the check says',
  method: 'the class method SAP placed it in',
  method_line: 'its line within that method, line 1 the METHOD statement',
  line_note: 'why its line is not given',
};

/** The lists a findings listing writes: what its description states. */
export const FINDINGS_LISTS: RowSchemas<{
  findings: readonly AtcFindingFull[];
}> = {
  findings: about(
    'for each finding',
    rows('findings', {
      columns: FINDING_COLUMNS.map(
        (name, index): Column<AtcFindingFull> => ({
          name,
          means: FINDING_MEANS[name],
          cell: (finding) => findingCells(finding)[index] ?? '',
        }),
      ),
      header: 'always',
    }),
  ),
};

/**
 * A stored result's findings (`GetATCResult`, #497): {@link FINDINGS_LISTS}'
 * columns and `short_text`, `yes` on a row whose text is SAP's short one,
 * so a terse answer says which rows are partial, not only how many.
 */
export const RESULT_FINDINGS_LISTS: RowSchemas<{
  findings: readonly AtcFindingFull[];
}> = {
  findings: about(
    'for each finding',
    rows('findings', {
      columns: [
        ...FINDING_COLUMNS.map(
          (name, index): Column<AtcFindingFull> => ({
            name,
            means: FINDING_MEANS[name],
            cell: (finding) => findingCells(finding)[index] ?? '',
          }),
        ),
        {
          name: 'short_text',
          means:
            "yes when its message is SAP's short text from the stored result",
          cell: (finding) => (finding.short_text === true ? 'yes' : ''),
        },
      ],
      header: 'always',
    }),
  ),
};

/** The head of the counts per priority every findings listing writes. */
export const PRIORITY_HEAD = headShape(
  'priority',
  'how many findings each priority has',
);

/**
 * Findings as terse lines: the run's facts as `#` lines (the counts per
 * priority as `priority N count` lines), then a row per finding — every
 * finding, by the listing writer.
 */
export function findingsText<
  const H extends readonly [...HeadShape[], typeof PRIORITY_HEAD],
>(
  // The priority head is always written: it closes the declared heads, by
  // type; the declaration itself is the writer's.
  declaration: { readonly heads: H } & ListingDeclaration<
    { findings: readonly AtcFindingFull[] },
    LabelOf<H>
  > &
    ListedMark,
  heads: readonly Head<Exclude<LabelOf<H>, typeof PRIORITY_HEAD.label>>[],
  byPriority: Record<string, number>,
  findings: readonly AtcFindingFull[],
): Written<string> {
  return writeListing({
    declaration,
    heads: [
      ...heads,
      ...Object.entries(byPriority).map(([priority, count]) => ({
        head: PRIORITY_HEAD.label,
        value: `${priority} ${count}`,
      })),
    ],
    reading: { findings },
  });
}

export function terseFinding(finding: AtcFindingFull): AtcFinding {
  return {
    object: finding.object,
    object_type: finding.object_type,
    location: finding.location,
    line: finding.line,
    priority: finding.priority,
    check: finding.check,
    message: finding.message,
    method: finding.method,
    method_line: finding.method_line,
    line_note: finding.line_note,
  };
}

export interface AtcWorklistReading {
  findings: AtcFindingFull[];
  /** How many objects the run covered, findings or not. */
  objects_checked: number;
  /**
   * Findings per priority, keyed by the number as a string.
   *
   * Not three named fields: `FINDING_STATS` from the run is a triple whose
   * ordering the client deliberately refuses to name, and naming it here
   * would publish the same guess from the other end.
   */
  by_priority: Record<string, number>;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  attributesGroupName: '@',
  parseAttributeValue: false,
  parseTagValue: false,
  // The prefixes go, so `atcfinding:priority` and a document that called the
  // same namespace `f:` both arrive as `priority`.
  removeNSPrefix: true,
});

export type { Element };

/**
 * One element, several, or none — all three arrive here as a list. A member
 * of a list that is not an element (an empty `<object/>` parses to `''`) is
 * an element with nothing in it.
 */
function asList(value: XmlRead): Element[] {
  if (isList(value)) return value.map((m) => (isElement(m) ? m : {}));
  if (isElement(value)) return [value];
  return [];
}

const attribute = (element: Element, name: string): string | undefined => {
  const value = child(element['@'], name);
  return typeof value === 'string' && value !== '' ? value : undefined;
};

/** The type of a class method in a finding's fragment, decoded. */
export const METHOD_TYPE = ELEMENT_TYPES.classMethod;

/**
 * A fragment's value URL-decoded (`CLAS%2FOM`, `IF_X%7eRUN`); one that does
 * not decode is kept as SAP wrote it.
 */
function decodedPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * `/…/source/main#start=9,0` → the source, the 9 and the 0. ADT separates the
 * fragment's parts with `;` — `#start=8,0;end=8,0`,
 * `#type=CLAS%2FOM;name=POST;start=29` — and `start` is `LINE[,COLUMN]`
 * (`fragmentStart`, the one reader of an href's fragment).
 *
 * **The fragment's shape decides, never the release.** Without `type` the
 * line is the source's (`#start=138,0`, measured on SAP_BASIS 816). With
 * `type` a class method's (`CLAS%2FOM` decoded) and `name` it is the line
 * within that method, line 1 its
 * `METHOD` statement (SAP_BASIS 758, fr0ster/mcp-abap-adt#496): answered as
 * `method` and `method_line`, its `line` left to `placeMethodLines`, which
 * reads the class's object structure. Any other `type` names a part this
 * reading has no line of: `line_note` says so, and nothing is read for it.
 */
function position(location: string | undefined): {
  location?: string;
  line?: number | undefined;
  column?: number | undefined;
  method?: string;
  method_line?: number;
  line_note?: string;
} {
  if (!location) return {};
  const { uri, fragment } = hrefParts(location);
  if (fragment === undefined) return { location: uri };
  const start = fragmentStart(fragment);
  if (start === undefined) return { location: uri };
  const type = fragmentValue(fragment, 'type');
  if (type === undefined) {
    return { location: uri, line: start.line, column: start.column };
  }
  const partType = decodedPart(type);
  const name = fragmentValue(fragment, 'name');
  const partName = name === undefined ? undefined : decodedPart(name);
  if (partType === METHOD_TYPE && partName !== undefined && partName !== '') {
    return {
      location: uri,
      column: start.column,
      method: partName,
      method_line: start.line,
    };
  }
  const part =
    partName === undefined || partName === ''
      ? partType
      : `${partType} ${partName}`;
  return {
    location: uri,
    column: start.column,
    line_note: `Line ${start.line} of ${part}: SAP gave the line within that part, and only a class method's line is placed in the class source.`,
  };
}

const DOCUMENTATION_RELATION = 'http://www.sap.com/adt/relations/documentation';

/** The `href` of the finding's documentation link. */
function documentationUri(finding: Element): string | undefined {
  const link = asList(finding.link).find(
    (l) => attribute(l, 'rel') === DOCUMENTATION_RELATION,
  );
  return link ? attribute(link, 'href') : undefined;
}

/** `"true"` / `"false"` as booleans; anything else is absent. */
function flag(element: Element, name: string): boolean | undefined {
  const value = attribute(element, name);
  return value === 'true' ? true : value === 'false' ? false : undefined;
}

/** The finding's `quickfixes` element, when it has one. */
function quickfixes(finding: Element): AtcQuickfixFlags | undefined {
  const [element] = asList(finding.quickfixes);
  if (!element) return undefined;
  return {
    manual: flag(element, 'manual'),
    automatic: flag(element, 'automatic'),
    pseudo: flag(element, 'pseudo'),
    ai_based: flag(element, 'aiBasedQF'),
    ai_enabled: flag(element, 'ai_enabled'),
  };
}

export function parseAtcWorklist(document: string): AtcWorklistReading {
  const parsed: XmlRead = parseXml(parser, document);
  return readAtcObjects(childAt(parsed, 'worklist', 'objects'));
}

/** One object set a worklist lists: its name and its kind, as SAP gives them. */
export interface AtcObjectSet {
  readonly name: string;
  readonly kind: string;
}

/**
 * A worklist read for a stored result's full texts (#497): its findings,
 * each beside its identity, and the object sets it lists (`objectSets`, a
 * `name` and a `kind` each; measured on SAP_BASIS 816: `ALL` and, once a
 * result is loaded, `IMPORTED_RESULT`).
 */
export function parseKeyedAtcWorklist(document: string): {
  readonly reading: AtcWorklistReading;
  readonly keyed: readonly KeyedFinding[];
  readonly objectSets: readonly AtcObjectSet[];
} {
  const parsed: XmlRead = parseXml(parser, document);
  const objectSets: AtcObjectSet[] = [];
  for (const sets of asList(childAt(parsed, 'worklist', 'objectSets'))) {
    for (const set of asList(sets.objectSet)) {
      objectSets.push({
        name: attribute(set, 'name') ?? '',
        kind: attribute(set, 'kind') ?? '',
      });
    }
  }
  return {
    ...readKeyedAtcObjects(childAt(parsed, 'worklist', 'objects')),
    objectSets,
  };
}

/**
 * What reading a document of SAP's gave: the reading, or the throw that
 * stopped it. A handler reads inside `answer()`'s `call` (the next step needs
 * the reading), where a throw is named `client_threw` — a claim about
 * adt-clients; a parse failure is ours, so it is carried out of `call` and
 * thrown again by the projection, which `answer()` names `adapter_threw`.
 */
export type Parsed<T> =
  | { readonly reading: T }
  | { readonly unreadable: { readonly thrown: unknown } };

export function parsedOrCarried<T>(parse: () => T): Parsed<T> {
  try {
    return { reading: parse() };
  } catch (thrown) {
    return { unreadable: { thrown } };
  }
}

/** The XML parser every ATC document here is read with: SAP's document, unread. */
export function parseAtcDocument(document: string): XmlRead {
  return parseXml(parser, document);
}

/** One element, several, or none, as a list: for the readers of other ATC documents. */
export const atcElements = asList;

/**
 * The findings of the `objects` element of a worklist or of an ATC result:
 * both carry `atcobject:object` elements with `atcobject:findings` of
 * `atcfinding:finding`.
 */
export function readAtcObjects(objectsElement: XmlRead): AtcWorklistReading {
  return readKeyedAtcObjects(objectsElement).reading;
}

/**
 * A finding with what it is matched by between a stored result and the
 * worklist it is loaded into (fr0ster/mcp-abap-adt#497): its object's
 * type and name — always, so a finding without a location never matches
 * one of another object —, SAP's `location` as sent — its fragment included (`#start=…`, or
 * `#type=CLAS%2FOM;name=…;start=…` for a class method), never a computed
 * line —, `checkId`, `messageId` and `priority`, each as the document gives
 * it. Two methods whose findings start on the same line within them are two
 * identities.
 */
export interface KeyedFinding {
  readonly finding: AtcFindingFull;
  readonly identity: string;
}

/** The fields of an identity joined with a character no attribute holds. */
const IDENTITY_SEPARATOR = '\u0000';

/** {@link readAtcObjects}, each finding beside its identity, in document order. */
export function readKeyedAtcObjects(objectsElement: XmlRead): {
  readonly reading: AtcWorklistReading;
  readonly keyed: readonly KeyedFinding[];
} {
  const keyed: KeyedFinding[] = [];
  const findings: AtcFindingFull[] = [];
  const by_priority: Record<string, number> = {};
  let objects_checked = 0;

  for (const objects of asList(objectsElement)) {
    for (const object of asList(objects.object)) {
      // Counted whether or not it found anything: an object with nothing to
      // report still had the checks run over it, and leaving those out would
      // make a clean package look like a package nothing looked at.
      objects_checked += 1;
      const name = attribute(object, 'name') ?? '';
      const type = attribute(object, 'type') ?? '';

      for (const group of asList(object.findings)) {
        for (const finding of asList(group.finding)) {
          const priority = attribute(finding, 'priority');
          if (priority)
            by_priority[priority] = (by_priority[priority] ?? 0) + 1;
          const read: AtcFindingFull = {
            object: name,
            object_type: type,
            ...position(attribute(finding, 'location')),
            priority: priority ? Number(priority) : undefined,
            check: attribute(finding, 'checkTitle'),
            message: attribute(finding, 'messageTitle'),
            check_id: attribute(finding, 'checkId'),
            check_class: attribute(finding, 'checkClass'),
            message_id: attribute(finding, 'messageId'),
            documentation_uri: documentationUri(finding),
            exemption_approval: attribute(finding, 'exemptionApproval'),
            exemption_kind: attribute(finding, 'exemptionKind'),
            quickfixes: quickfixes(finding),
          };
          findings.push(read);
          keyed.push({
            finding: read,
            identity: [
              type,
              name,
              attribute(finding, 'location') ?? '',
              attribute(finding, 'checkId') ?? '',
              attribute(finding, 'messageId') ?? '',
              priority ?? '',
            ].join(IDENTITY_SEPARATOR),
          });
        }
      }
    }
  }

  return { reading: { findings, objects_checked, by_priority }, keyed };
}
