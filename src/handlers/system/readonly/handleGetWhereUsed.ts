import * as z from 'zod';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';

/**
 * WhereUsed handler using AdtClient utilities
 * Endpoint: /sap/bc/adt/repository/informationsystem/usageReferences
 *
 * Uses AdtClient.getUtils(ourUtils).{getWhereUsedScope,modifyWhereUsedScope,
 * getWhereUsed} from @mcp-abap-adt/adt-clients 19 — `getWhereUsedList`'s
 * replacement, composed in `src/lib/strategies/whereUsedList.ts` per the
 * guide's own "Sequences are yours" table entry. See that file for why the
 * scope round trip is skipped unless a filter needs it, why a refused scope
 * fetch is surfaced rather than silently retried unscoped, and why neither
 * member takes an `analyse`.
 *
 * `client.getUtils(ourUtils)`, never `client.getUtils()`: `ourUtils` is this
 * repository's own `node` reading (keeps the descriptions the shipped one
 * drops) — irrelevant to where-used itself, but every consumer of the
 * information-system utilities shares the one injected result set, the same
 * way `handleGetObjectsByType.ts` does for its own unrelated member.
 */

import type {
  AdtSearchType,
  AdtTypeCode,
  IAdtError,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import {
  type ProjectionVariant,
  WHERE_USED_CODES,
  WHERE_USED_NAMES,
  type WhereUsedCode,
  whereUsedTypeDescription,
} from '../../../lib/adtProjections';
import { acceptedCodeOf, notAccepted } from '../../../lib/adtTypeCode';
import {
  answerFailure,
  answerPayload,
  answerThrown,
  failedPayloadOf,
  failureEntry,
  isCredentialPayload,
  type ListedAnswer,
  listedAnswer,
  type McpResult,
} from '../../../lib/answer';
import { failureOf } from '../../../lib/auth/failures';
import {
  type PhaseResult,
  runPhase,
  withSequentialFallback,
} from '../../../lib/batch/phases';
import { adtClientOf, variantOf } from '../../../lib/clients';
import { systemKindOf } from '../../../lib/connectionFactory';
import {
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import {
  about,
  asJsonResult,
  asTextResult,
  byListing,
  type DetailLevel,
  declared,
  entries,
  type Head,
  headShape,
  type LabelOf,
  type ListAnswerTable,
  type Listing,
  listAnswerAt,
  listingModes,
  OBJECT_COUNT_HEADS,
  objectCountHeads,
  omitting,
  opensWith,
  partsOf,
  type RowSchemas,
  rows,
  type TextResult,
  terseListing,
  values,
  type Written,
  wireAnswer,
  writeJson,
  writeJsonList,
  writeListing,
} from '../../../lib/detail';
import { objectsListCache } from '../../../lib/getObjectsListCache';
import {
  type RuleVariant,
  stated,
  withInCallSchema,
} from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { type JsonValue, jsonFields } from '../../../lib/json';
import { analyseException } from '../../../lib/readings';
import {
  offersValue,
  toolFields,
  type ViewTool,
} from '../../../lib/resources/providerView';
import { servesScriptRun } from '../../../lib/scriptRuns/tools';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import {
  checkModuleReferences,
  groupedModuleName,
} from '../../../lib/strategies/functionModuleGroup';
import { whereUsedScopeTypesOf } from '../../../lib/strategies/metadataFields';
import type { AdtReading } from '../../../lib/strategies/reading';
import { withStep } from '../../../lib/strategies/step';
import { usageSnippetsOn } from '../../../lib/strategies/usageSnippets';
import {
  fetchWhereUsedReferences,
  presentScopeOptions,
  type UsageLines,
  usageRows,
  usagesWithLines,
  usingObject,
  type WhereUsedListRead,
  type WhereUsedListResult,
  type WhereUsedRow,
  type WhereUsedRows,
  type WhereUsedScopeParams,
  type WhereUsedSource,
  whereUsedRows,
  withUsageSnippets,
} from '../../../lib/strategies/whereUsedList';
import { whereUsedSourceOf } from '../../../lib/strategies/whereUsedMembers';
import {
  answerWithStructure,
  itemError,
  projectedAnswer,
  structureAt,
  type TypedLevel,
  typedFailurePayload,
  withStructuredFailure,
} from '../../../lib/structuredAnswers';
import {
  identity,
  listingStructure,
  type ObjectTotals,
  recordTotals,
  type WhereUsedQuery,
  type WhereUsedRecord,
  WhereUsedSchema,
} from '../../../lib/structuredAnswers/listings';
import { return_error } from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';
import type { XmlRead } from '../../../lib/xml/tree';

/** Whose text elements `PROG/PX` names, as the tool takes it. */
export type TextElementsContainer = 'program' | 'function_group';

/**
 * `container`: whose text elements `PROG/PX` names. Where-used of a
 * program's and of a function group's text elements answered
 * `globalType="PROG/PX"` on premise and on the cloud (measured,
 * `texts-translation.md` §11, §12.6, §13.6); the address decides which.
 */
export const CONTAINER_FIELD = z
  .enum(['program', 'function_group'])
  .optional()
  .describe(
    'With object_type PROG/PX, required: whose text elements they are, program or function_group. Taken by PROG/PX alone.',
  );

/** The text elements' where-used code. */
const TEXT_ELEMENTS_CODE = 'PROG/PX' satisfies AdtTypeCode;
const PACKAGE_CODE = 'DEVC/K' satisfies AdtTypeCode;

/** Whether `type` names the text elements' code, in either case. */
function isTextElementsType(type: string): boolean {
  return type.trim().toUpperCase() === TEXT_ELEMENTS_CODE;
}

/**
 * The refusal of a `container` that does not fit `type`: required with
 * `PROG/PX`, refused with any other type (the library's rule,
 * `IGetWhereUsedParams`); `undefined` when it fits.
 */
export function containerRefusal(
  type: string,
  container: TextElementsContainer | undefined,
): string | undefined {
  if (isTextElementsType(type)) {
    return container === undefined
      ? 'container is required with PROG/PX: program or function_group; nothing was sent'
      : undefined;
  }
  return container === undefined
    ? undefined
    : `container is taken by PROG/PX alone, not by ${type}; nothing was sent`;
}

/** One `objects` entry's `container` against its `object_type`. */
function containerRule(
  entry: { object_type: string; container?: TextElementsContainer | undefined },
  ctx: z.RefinementCtx,
): void {
  const wrong = containerRefusal(entry.object_type, entry.container);
  if (wrong !== undefined)
    ctx.addIssue({ code: 'custom', message: wrong, path: ['container'] });
}

/**
 * The where-used target of `name`, `code` and `container`, as the library
 * takes it: `PROG/PX` with its container, any other code alone. A
 * container that does not fit the code is refused in fixed words.
 */
export function whereUsedTargetOf(
  name: string,
  code: WhereUsedCode<'onprem'> | WhereUsedCode<'cloud'>,
  container: TextElementsContainer | undefined,
): WhereUsedScopeParams | string {
  const wrong = containerRefusal(code, container);
  if (wrong !== undefined) return wrong;
  if (code === 'PROG/PX') {
    return {
      object_name: name,
      object_type: code,
      container: container === 'function_group' ? 'functionGroup' : 'program',
    };
  }
  return { object_name: name, object_type: code };
}

/**
 * The URI of a row whose name and type do not tell where it is — one SAP
 * listed without a name, or without a type and with no node of the list at
 * its `parentUri` — as SAP sent it; `''` for any other.
 */
function untoldUri(row: WhereUsedRow) {
  return row.name === '' || row.type === '' ? (row.uri ?? '') : '';
}

/**
 * The object a usage in a method or section belongs to, as its `# in`
 * line names it — `TYPE NAME` —; `''` for a row that names no element.
 */
function ownerOf(row: WhereUsedRow): string {
  // Only an object of a known type and name: a reference SAP left
  // unresolved keeps its plain row, its URI what tells where it is.
  return row.element === undefined || row.type === '' || row.name === ''
    ? ''
    : `${row.type} ${row.name}`;
}

/**
 * The lists a WhereUsedRows listing writes: what its description states —
 * with `code`, each row's source line (an `in_object` answer).
 */
function whereUsedLists(withCode: boolean): RowSchemas<WhereUsedRows> {
  return {
    references: about(
      withCode
        ? 'for each usage inside the object named, its method or section and its source line'
        : 'for each object that uses it, under its package',
      rows('references', {
        columns: [
          {
            name: 'type',
            means:
              'its type (a usage in a method or section: on its # in line)',
            cell: (row: WhereUsedRow) => (ownerOf(row) === '' ? row.type : ''),
          },
          {
            name: 'name',
            means:
              'its name (a usage in a method or section: on its # in line)',
            cell: (row: WhereUsedRow) => (ownerOf(row) === '' ? row.name : ''),
          },
          {
            name: 'element',
            means:
              'the method or section the use is in, under the # in line of the object it belongs to',
            cell: (row: WhereUsedRow) => row.element ?? '',
          },
          {
            name: 'uri',
            means: 'its URI when SAP lists it without a name or a type',
            cell: untoldUri,
          },
          {
            name: 'usage',
            means: 'how it uses the object, where SAP tells it',
            cell: (row: WhereUsedRow) =>
              row.usage_information === COMMON_USAGE
                ? ''
                : (row.usage_information ?? ''),
          },
          ...(withCode
            ? [
                {
                  name: 'code',
                  means: 'the source line the use is on, where it is in code',
                  cell: (row: WhereUsedRow) => row.code ?? '',
                },
              ]
            : []),
        ],
        header: 'always',
        groups: [
          {
            label: 'package',
            means: 'the package its usages are in',
            of: (row: WhereUsedRow) => row.package_name ?? '',
            mode: 'gathered',
          },
          // A usage in a method or section under one line naming the object
          // it belongs to by its type and name, written once; every other
          // usage a plain row, before those lines.
          {
            label: 'in',
            means:
              'the type and name of the object the method or section with its usages belongs to',
            of: ownerOf,
            mode: 'gathered',
            unless: { value: '', means: 'usages in no method or section' },
          },
        ],
        // The terse shape (approved): usages only — the package and
        // container nodes of SAP's tree carry no usage, and leave.
        omit: omitting(
          (row: WhereUsedRow) =>
            row.usage_information === undefined ? 'node' : 'usage',
          {
            node: 'the packages and containers SAP groups the usages under are left out',
          },
        ),
      }),
    ),
  };
}

/** The lists of a where-used answer: where each usage is. */
export const WHERE_USED_LISTS: RowSchemas<WhereUsedRows> =
  whereUsedLists(false);

/** The lists of an `in_object` answer: each usage with its source line. */
export const WHERE_USED_CODE_LISTS: RowSchemas<WhereUsedRows> =
  whereUsedLists(true);

/** The head that says SAP keeps no where-used list for the object: the first one, where it is there. */
const NOT_ANSWERED_HEAD = headShape(
  'not_answered',
  'where SAP keeps no where-used list for the object: the count is then no answer about its users',
);

/** The head that names what reads on. */
const NEXT_HEAD = headShape(
  'next',
  'where a function module has no usage listed: what reads its callers, with its args',
);

/** The heads every where-used listing opens with. */
export const WHERE_USED_HEADS = [
  NOT_ANSWERED_HEAD,
  headShape('total', 'how many references SAP counts'),
  ...OBJECT_COUNT_HEADS,
  NEXT_HEAD,
];

/** The heads an `in_object` listing opens with. */
export const WHERE_USED_IN_OBJECT_HEADS = [
  NOT_ANSWERED_HEAD,
  headShape('total', 'how many references SAP counts'),
  headShape(
    'in_object',
    'the object asked about, and how many usages are inside it',
  ),
  headShape(
    'no_snippet_sent',
    'how many usages SAP sent no code line for, where there are any',
  ),
  headShape(
    'snippet_refused',
    "a usage whose own line read SAP refused, with SAP's error",
  ),
  ...OBJECT_COUNT_HEADS,
  NEXT_HEAD,
];

/**
 * `in_object`: one object that uses the one asked for. With it the answer
 * is that object's usages only, each with the source line it is on (one
 * `usageSnippets` read over their identifiers).
 */
export const IN_OBJECT_FIELD = z
  .object({
    object_type: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Its type as the where-used answer names it, e.g. CLAS/OC, PROG/P, FUGR/F',
      ),
    object_name: z.string().trim().min(1).describe('Its name'),
  })
  .optional()
  .describe(
    "One object that uses it, as a where-used answer names it (type and name): the answer is then that object's usages only, each with its method or section and the source line it is on. Call once for each using object whose code lines are wanted; without it the answer is where each usage is, with no code lines.",
  );

/** The arguments `object_identifiers` is not taken with: each means a list read. */
const LIST_READ_ARGUMENTS = [
  'object_name',
  'object_type',
  'container',
  'objects',
  'in_object',
  'enable_only_types',
  'disable_types',
] as const;

/**
 * `object_identifiers`: the usages whose code lines are wanted, as a full
 * answer names them. Their lines alone are read.
 */
export const OBJECT_IDENTIFIERS_FIELD = z
  .array(z.string().min(1))
  .min(1)
  .optional()
  .describe(
    'The usages whose source lines are wanted, each by its object_identifier as an answer at detail full gives it: the answer names each by it, with its lines. Only the lines are read, no where-used list: for the lines of many using objects, read the list once at full and ask its identifiers here, a few per call (4 was fastest, measured). Taken alone: not with an object, objects, in_object or a type filter.',
  );

/**
 * The refusal of `object_identifiers` beside an argument that means a list
 * read: the argument and the words; `undefined` when it stands alone, or is
 * not given.
 */
function identifiersRefusal(
  args: {
    readonly object_identifiers?: readonly string[] | undefined;
    readonly enable_all_types?: boolean | undefined;
  } & {
    readonly [K in (typeof LIST_READ_ARGUMENTS)[number]]?:
      | string
      | object
      | undefined;
  },
): { readonly argument: string; readonly words: string } | undefined {
  if (args.object_identifiers === undefined) return undefined;
  const beside =
    LIST_READ_ARGUMENTS.find((name) => args[name] !== undefined) ??
    (args.enable_all_types === true ? 'enable_all_types' : undefined);
  if (beside !== undefined) {
    return {
      argument: beside,
      words: `object_identifiers is taken alone: it reads the lines of usages already listed, and ${beside} asks for a list; nothing was sent`,
    };
  }
  return args.object_identifiers.length === 0 ||
    args.object_identifiers.some((identifier) => identifier.trim() === '')
    ? {
        argument: 'object_identifiers',
        words:
          'object_identifiers needs at least one identifier, none blank; nothing was sent',
      }
    : undefined;
}

/** One row of a code-line answer: a usage's line, or the usage with none. */
export interface UsageLineRow {
  readonly object_identifier: string;
  readonly uri?: string | undefined;
  readonly code?: string | undefined;
  readonly snippets_absent?: true | undefined;
  readonly snippets_refused?: string | undefined;
}

/** What a code-line answer lists. */
export interface UsageLineRows {
  readonly lines: readonly UsageLineRow[];
}

/** The rows of `usages`: one per line, one with no line for a usage that has none. */
function usageLineRows(usages: readonly UsageLines[]): UsageLineRows {
  return {
    lines: usages.flatMap(
      ({
        object_identifier,
        snippets,
        snippets_absent,
        snippets_refused,
      }): UsageLineRow[] =>
        snippets === undefined || snippets.length === 0
          ? [{ object_identifier, snippets_absent, snippets_refused }]
          : snippets.map((snippet) => ({
              object_identifier,
              uri: snippet.uri,
              code: snippet.content.trim(),
            })),
    ),
  };
}

/** The list of an `object_identifiers` answer: each usage with its source lines. */
export const USAGE_LINE_LISTS: RowSchemas<UsageLineRows> = {
  lines: about(
    'for each usage asked, its source lines',
    rows('lines', {
      columns: [
        {
          name: 'uri',
          means: "the line's position",
          cell: (row: UsageLineRow) => row.uri ?? '',
        },
        {
          name: 'code',
          means: 'the source line the use is on, where it is in code',
          cell: (row: UsageLineRow) => row.code ?? '',
        },
      ],
      header: 'always',
      groups: [
        {
          label: 'usage',
          means: 'the identifier of the usage the lines are of',
          of: (row: UsageLineRow) => row.object_identifier,
          mode: 'gathered',
        },
      ],
    }),
  ),
};

/** The heads an `object_identifiers` listing opens with. */
export const USAGE_LINE_HEADS = [
  headShape('usages', 'how many usages were asked for'),
  headShape(
    'no_snippet_sent',
    'how many usages SAP sent no code line for, where there are any',
  ),
  headShape(
    'snippet_refused',
    "a usage whose own line read SAP refused, with SAP's error",
  ),
];

/** An `object_identifiers` listing: its heads and each usage's source lines. */
const USAGE_LINES_DECLARATION = {
  heads: USAGE_LINE_HEADS,
  lists: USAGE_LINE_LISTS,
};

/** A where-used listing: its heads and where each usage is. */
const WHERE_USED_DECLARATION = {
  heads: WHERE_USED_HEADS,
  lists: WHERE_USED_LISTS,
};

/** An `in_object` listing: its heads and each usage with its source line. */
const WHERE_USED_IN_OBJECT_DECLARATION = {
  heads: WHERE_USED_IN_OBJECT_HEADS,
  lists: WHERE_USED_CODE_LISTS,
};

/** A list call's lists: each object asked a part, its usages or its failure. */
const WHERE_USED_LIST_CALL_LISTS = {
  answered: partsOf(
    'answered',
    ({ asked, answer, read }: AnsweredObject) => [
      {
        head: 'object' as const,
        value: `${asked?.object_type ?? ''} ${asked?.object_name ?? ''}`,
      },
      ...(read === undefined
        ? [
            {
              head: 'error' as const,
              value: JSON.stringify(answer),
            },
          ]
        : []),
    ],
    'read',
    byListing(
      WHERE_USED_DECLARATION,
      (rows, { totals, notAnswered, next }: AnsweredObject) =>
        whereUsedListing(
          rows,
          totals === undefined ? [] : objectCountHeads(totals),
          notAnswered,
          next,
        ).heads,
    ),
    opensWith(headShape('object', "the object's type and name"), [
      headShape('error', 'what SAP answered when its read failed'),
    ]),
  ),
};

/** A list call's listing: no heads of its own, a part per object. */
const WHERE_USED_LIST_CALL_DECLARATION = {
  heads: [],
  lists: WHERE_USED_LIST_CALL_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'GetWhereUsed',
  listing: listingModes({
    whereUsed: {
      when: [
        { argument: 'objects', stated: false },
        { argument: 'in_object', given: false },
        { argument: 'object_identifiers', given: false },
      ],
      declaration: WHERE_USED_DECLARATION,
    },
    whereUsedInObject: {
      when: [
        { argument: 'objects', stated: false },
        { argument: 'in_object', given: true },
        { argument: 'object_identifiers', given: false },
      ],
      declaration: WHERE_USED_IN_OBJECT_DECLARATION,
    },
    whereUsedListCall: {
      when: [
        { argument: 'objects', stated: true },
        { argument: 'object_identifiers', given: false },
      ],
      declaration: WHERE_USED_LIST_CALL_DECLARATION,
    },
    usageLines: {
      when: [{ argument: 'object_identifiers', given: true }],
      declaration: USAGE_LINES_DECLARATION,
    },
  }),
  outputSchema: WhereUsedSchema,
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: toolDescription({
      tag: 'read-only',
      purpose: purpose(
        'Reads where an ABAP class, function module, table or other repository object is used: every object that uses, calls or references it.',
      ),
      notes: [longRunning],
    }),
    inputSchema: whereUsedSchema(variant, variant),
  })),
  // No variant stated: its type list unread (the call reads it).
  inputSchema: whereUsedSchema('onprem', undefined),
} as const;

/**
 * GetWhereUsed's input, described on `variant`, its type list read on
 * `rules` (none: unread), its in-the-call twin beside it.
 */
function whereUsedSchema(variant: ProjectionVariant, rules: RuleVariant) {
  const fields = whereUsedFields(variant);
  const rule = oneWhereUsedForm(rules);
  return withInCallSchema(
    z
      .object({ background: LONG_BACKGROUND_FIELD, ...fields })
      .superRefine(rule),
    z.object(fields).superRefine(rule),
  );
}

/**
 * One object — `object_name` and `object_type`, not blank, the type one
 * `variant` takes —, a non-empty `objects` alone, or `object_identifiers`
 * alone.
 */
function oneWhereUsedForm(variant: RuleVariant) {
  return (
    args: {
      object_name?: string | undefined;
      object_type?: string | undefined;
      container?: TextElementsContainer | undefined;
      objects?: readonly object[] | undefined;
      in_object?: object | undefined;
      object_identifiers?: readonly string[] | undefined;
      enable_all_types?: boolean | undefined;
      enable_only_types?: readonly string[] | undefined;
      disable_types?: readonly string[] | undefined;
    },
    ctx: z.RefinementCtx,
  ): void => {
    const refuse = (message: string, path: string) =>
      ctx.addIssue({ code: 'custom', message, path: [path] });
    if (args.object_identifiers !== undefined) {
      const wrong = identifiersRefusal(args);
      if (wrong !== undefined) refuse(wrong.words, wrong.argument);
      return;
    }
    if (args.objects === undefined) {
      if (!stated(args.object_name)) {
        refuse('Object name is required', 'object_name');
      } else if (!stated(args.object_type)) {
        refuse('Object type is required', 'object_type');
      } else if (
        variant !== undefined &&
        whereUsedCodeOn(variant, args.object_type) === undefined
      ) {
        refuse(notWhereUsedOn(variant, args.object_type), 'object_type');
      } else {
        const wrong = containerRefusal(args.object_type, args.container);
        if (wrong !== undefined) refuse(wrong, 'container');
      }
      return;
    }
    if (args.container !== undefined) {
      refuse(
        'container goes in each objects entry beside its object_type',
        'container',
      );
    }
    if (args.in_object !== undefined) {
      refuse(
        'in_object is taken with one object (object_name and object_type), not with objects',
        'in_object',
      );
    }
    if (
      args.object_name !== undefined ||
      args.object_type !== undefined ||
      args.objects.length === 0
    ) {
      refuse(
        'Give exactly one of object_name and object_type, or objects (a non-empty list of { object_name, object_type })',
        'objects',
      );
    }
  };
}

/** GetWhereUsed's arguments on `variant` but `background`. */
function whereUsedFields(variant: ProjectionVariant) {
  return {
    object_name: z
      .string()
      .optional()
      .describe(
        "Name of the ABAP object (with object_type; or give objects). A function module as 'GROUP|FM_NAME' (function group, pipe, module) or its name alone: then the group the repository search names. A message class (MSAG/N) by its name alone: its list answers for all its messages; one message (MSAG/NN) as 'CLASS|NUMBER' (message class, pipe, a number of one to three digits). A static list: a use by a name held in a variable is not listed.",
      ),
    object_type: z
      .string()
      .optional()
      .describe(whereUsedTypeDescription(variant)),
    container: CONTAINER_FIELD,
    objects: z
      .array(
        z
          .object({
            object_name: z
              .string()
              .describe(
                "Name of the ABAP object; a function module as 'GROUP|FM_NAME' or its name alone; a message as 'CLASS|NUMBER'",
              ),
            object_type: z
              .string()
              .describe('Type of the ABAP object, as object_type takes it'),
            container: CONTAINER_FIELD,
          })
          .superRefine(containerRule),
      )
      .optional()
      .describe(
        'Several objects, read together (give this or object_name and object_type). The type filters apply to every object.',
      ),
    enable_all_types: z
      .boolean()
      .default(false)
      .optional()
      .describe(
        "If true, expands the scope to all available object types (Eclipse 'select all' behavior) by flipping every isSelected flag in the scope XML. Default: false (SAP default scope). Note: on large systems this can make the search significantly slower.",
      ),
    enable_only_types: z
      .array(z.string())
      .optional()
      .describe(
        "Restrict the search to ONLY these ADT object types (e.g. ['TABL/DS','TABL/DT'] for structures, ['DDLS/DF'] for CDS sources). SAP applies the selection server-side, so unwanted types (e.g. hundreds of CLAS/OC) are never searched nor returned — use this instead of enable_all_types to avoid huge result sets. Values must be object-type codes from THIS object's where-used scope (the searchable categories, e.g. 'CLAS/OC','INTF/OI','FUGR/FF','DDLS/DF', not result-row codes like 'FUGR/F'). If any value is not searchable for the object the call returns an error listing the supported types — it never falls back to the unfiltered default set. Takes precedence over enable_all_types.",
      ),
    disable_types: z
      .array(z.string())
      .optional()
      .describe(
        "Remove these ADT object types from the default scope, keeping the rest (e.g. ['CLAS/OC'] to drop class usages). Applied on top of the default scope or of enable_only_types/enable_all_types.",
      ),
    in_object: IN_OBJECT_FIELD,
    object_identifiers: OBJECT_IDENTIFIERS_FIELD,
    ...ASSEMBLED_DETAIL_SHAPE,
  };
}

type WhereUsedArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * The boundary of `object_type` on the variant declared for `connection`: a
 * where-used code (`WHERE_USED_CODES`), a name standing for one
 * (`WHERE_USED_NAMES`) or a main type or search name one where-used code
 * has, by the case rule of {@link acceptedCodeOf};
 * `undefined` for any other text.
 */
function whereUsedCodeOf(connection: object, text: string) {
  return whereUsedCodeOn(variantOf(connection), text);
}

/** {@link whereUsedCodeOf} on `variant`. */
function whereUsedCodeOn(variant: ProjectionVariant, text: string) {
  return acceptedCodeOf(
    text,
    WHERE_USED_CODES[variant],
    WHERE_USED_NAMES[variant],
  );
}

/** The refusal of an `object_type` outside its projection: what it takes. */
function notWhereUsed(connection: object, text: string): string {
  return notWhereUsedOn(variantOf(connection), text);
}

/** {@link notWhereUsed} on `variant`. */
function notWhereUsedOn(variant: ProjectionVariant, text: string): string {
  return notAccepted(
    'object_type',
    text,
    [...WHERE_USED_CODES[variant], ...WHERE_USED_NAMES[variant]],
    WHERE_USED_CODES[variant],
  );
}

/** The usage most usages carry: its cell is left empty at terse. */
const COMMON_USAGE = 'gradeDirect,includeProductive';

/** What a level formats: the list read, the arguments it was read for, and the step that reads on. */
interface WhereUsedRead {
  result: WhereUsedListRead;
  args: WhereUsedArgs;
  /** Where the list leaves the question open: what answers it (`nextStepOf`). */
  next?: string | undefined;
}

/** The library script that reads callers and message uses from SAP's cross-reference index. */
export const READ_CALLERS_URI = 'mcp-abap://library/workaround/read-callers.js';

/**
 * Whether this server lists the library script `uri` to the caller: a
 * pointer names a script only where the model can find and run it.
 */
function libraryListed(context: HandlerContext, uri: string): boolean {
  return (
    context.resources?.listProvided().some((entry) => entry.uri === uri) ??
    false
  );
}

/** The main type SAP gives a customer-exit function group, and so what is in it. */
const EXIT_GROUP_TYPE: AdtSearchType = 'FUGS';

/**
 * What to say first where SAP keeps no where-used list for the object asked
 * about: it answers 200 with 0 results, as for an object nobody uses. The
 * type SAP gives the object in that answer tells the two apart — measured on
 * premise, 2026-12-30: the modules of six customer-exit function groups, one
 * of each, and two such groups are typed FUGS and have no list; the modules
 * of other groups are FUGR/FF and have one, empty or not. Never the words
 * SAP sends.
 */
function notAnsweredOf(result: WhereUsedListResult): string | undefined {
  const type = result.askedType;
  return type?.split('/')[0] === EXIT_GROUP_TYPE && result.totalReferences === 0
    ? `this is no answer about its users: SAP types the object ${type}, of a customer-exit function group, and keeps no where-used list for those; the 0 counts nothing`
    : undefined;
}

/** Whether one of `tools` runs a library script. */
function runsScripts(tools: ReadonlyMap<string, ViewTool>): boolean {
  return [...tools.values()].some((tool) =>
    servesScriptRun(tool.name, (action) => offersValue(tool, action)),
  );
}

/** The tools that take an SQL SELECT, core and compact. */
const SQL_TOOLS = ['GetSqlQuery', 'HandlerGetData'] as const;

/**
 * What reads the callers of `module` from SAP's cross-reference index, by
 * what the call's caller is served: the library script, else the SQL read of
 * the index; `undefined` where it has neither.
 */
function callersRoute(
  context: HandlerContext,
  module: string,
  sql: boolean,
): string | undefined {
  const tools = context.servedTools?.();
  if (
    libraryListed(context, READ_CALLERS_URI) &&
    (tools === undefined || runsScripts(tools))
  ) {
    return `run ${READ_CALLERS_URI} with args { modules: ['${module}'] }`;
  }
  const reader = SQL_TOOLS.find((name) => {
    const tool = tools?.get(name);
    return tool !== undefined && toolFields(tool).has('sql_query');
  });
  return sql && reader !== undefined
    ? `${reader} with sql_query "SELECT include FROM cross WHERE type = 'F' AND name = '${module}'"`
    : undefined;
}

/**
 * The step that reads on (`next`) where a function module's list holds no
 * usage: SAP keeps none for a customer exit ({@link notAnsweredOf}), and no
 * list names a call by a name held in a variable; the cross-reference index
 * names the static callers. Named only where the caller is served it
 * ({@link callersRoute}). A pointer: the tool reads no table.
 */
function nextStepOf(
  context: HandlerContext,
  code: string,
  args: WhereUsedArgs,
  result: WhereUsedListRead,
): string | undefined {
  if (code !== FUNCTION_MODULE_CODE) return undefined;
  const name = args.object_name ?? '';
  const module = name.slice(name.indexOf('|') + 1).toUpperCase();
  if (notAnsweredOf(result) !== undefined) {
    const route = callersRoute(context, module, true);
    return route === undefined
      ? undefined
      : `its callers from SAP's cross-reference index, which can miss a call: ${route}`;
  }
  if (
    args.in_object !== undefined ||
    result.references.some((ref) => ref.usage_information !== undefined)
  ) {
    return undefined;
  }
  const route = callersRoute(context, module, false);
  return route === undefined
    ? undefined
    : `no usage listed: SAP answers no where-used list for a customer exit, and lists no call by a name in a variable. The callers from SAP's cross-reference index: ${route}`;
}

/** The where-used code of a function module, addressed as GROUP|FM. */
const FUNCTION_MODULE_CODE: ReturnType<typeof whereUsedCodeOf> = 'FUGR/FF';

/** The where-used code of a message class. */
const MESSAGE_CLASS_CODE: ReturnType<typeof whereUsedCodeOf> = 'MSAG/N';

/** The where-used code of one message, addressed as CLASS|NUMBER. */
const MESSAGE_CODE: ReturnType<typeof whereUsedCodeOf> = 'MSAG/NN';

/**
 * `target` with a message class type and a name `CLASS|NUMBER` typed as
 * the one message it names (MSAG/NN): SAP reads `CLASS|NUMBER` as a class
 * of that name and answers an empty list, which reads as "nobody uses it".
 */
function asMessage<
  T extends {
    object_type?: string | undefined;
    object_name?: string | undefined;
  },
>(connection: object, target: T): T {
  const { object_name: name, object_type: type } = target;
  return name !== undefined &&
    type !== undefined &&
    name.includes('|') &&
    whereUsedCodeOf(connection, type) === MESSAGE_CLASS_CODE
    ? { ...target, object_type: MESSAGE_CODE }
    : target;
}

/** `args` with every message named under a message class type read as the message ({@link asMessage}). */
function withMessages(connection: object, args: WhereUsedArgs): WhereUsedArgs {
  const one = asMessage(connection, args);
  return one.objects === undefined
    ? one
    : {
        ...one,
        objects: one.objects.map((item) => asMessage(connection, item)),
      };
}

type ReferenceNode = Pick<
  WhereUsedListResult['references'][number],
  'type' | 'name' | 'package_name' | 'parent_uri' | 'uri'
>;

/** Follow SAP's own links, not the spelling of a reference URI. */
function* referenceAncestors(
  uri: string | undefined,
  nodeAt: (uri: string) => ReferenceNode | undefined,
): Generator<ReferenceNode, void, undefined> {
  const seen = new Set<string>();
  while (uri && !seen.has(uri)) {
    seen.add(uri);
    const node = nodeAt(uri);
    if (node === undefined) return;
    yield node;
    uri = node.parent_uri;
  }
}

/**
 * The structured records of a read, and their totals with the distinct
 * objects counted (identity by `uri`): what the structured query and the
 * terse count heads both answer from — one count, never a second.
 */
function queryRecords(read: WhereUsedRead): {
  items: z.infer<typeof WhereUsedRecord>[];
  totals: ObjectTotals;
} {
  const items = queryItems(read);
  return { items, totals: recordTotals(items, { objects: true }) };
}

/** Project the original references before the listing writer groups their rows. */
function queryOf(
  read: WhereUsedRead,
  code: string,
): z.infer<typeof WhereUsedQuery> {
  const { result, args, next } = read;
  const { items, totals } = queryRecords(read);
  const notAnswered = notAnsweredOf(result);
  return {
    ...(notAnswered === undefined ? {} : { not_answered: notAnswered }),
    ...queryScope(args, code),
    items,
    errors: [],
    result_description: result.resultDescription,
    next,
    totals: {
      ...totals,
      references_sap: result.reportedTotal,
      references_returned: result.references.filter(
        (ref) => ref.usage_information !== undefined,
      ).length,
      snippets_absent:
        args.in_object === undefined
          ? undefined
          : result.references.filter((ref) => ref.snippets_absent).length,
    },
  };
}

/** The records of a read: one per usage row (full: one per reference), its containers too but at terse. */
function queryItems(read: WhereUsedRead): z.infer<typeof WhereUsedRecord>[] {
  const { result, args } = read;
  const level = levelOf(args);
  const nodes = new Map<string, WhereUsedListResult['references'][number]>();
  for (const node of result.references) {
    if (node.uri && !nodes.has(node.uri)) nodes.set(node.uri, node);
  }
  const nodeAt = (uri: string): ReferenceNode | undefined => {
    const original = result.referenceNodes?.get(uri);
    return original === undefined
      ? nodes.get(uri)
      : {
          type: original.type ?? original.unknownType,
          name: original.name,
          package_name: original.packageName,
          parent_uri: original.parentUri,
          uri: original.uri,
        };
  };
  const items: z.infer<typeof WhereUsedRecord>[] = result.references.flatMap(
    (reference) => {
      const role =
        reference.usage_information === undefined ? 'container' : 'result';
      if (level === 'terse' && role === 'container') return [];
      const node =
        reference.parent_uri === undefined
          ? undefined
          : nodeAt(reference.parent_uri);
      const parent =
        reference.parent_uri === undefined
          ? null
          : {
              ...identity(
                node?.type,
                node?.name,
                containingPackage(node?.type, node?.name, node?.package_name),
              ),
              uri: reference.parent_uri,
            };
      const rows =
        level === 'full' ? [usingObject(reference)] : usageRows(reference);
      // An untyped usage is an element, not a repository object in its own
      // right. The first named object above it owns the usage. A package is
      // a grouping node, never a substitute for a missing object identity.
      // A typed usage can omit its packageRef while its container names
      // the package. Stop at the nearest evidence; never guess from a URI.
      let owner: ReferenceNode | undefined;
      let ancestorPackage: string | undefined;
      let withinObject = true;
      if (role === 'result') {
        for (const ancestor of referenceAncestors(
          reference.parent_uri,
          nodeAt,
        )) {
          if (ancestor.type === PACKAGE_CODE) withinObject = false;
          if (
            reference.type === '' &&
            withinObject &&
            owner === undefined &&
            ancestor.type &&
            ancestor.name
          )
            owner = ancestor;
          ancestorPackage ||=
            ancestor.type === PACKAGE_CODE
              ? ancestor.name || ancestor.package_name
              : ancestor.package_name;
          if (
            ancestorPackage &&
            (reference.type !== '' || owner || !withinObject)
          )
            break;
        }
      }
      return rows.map((row, index) => ({
        ...identity(
          owner?.type ?? row.type,
          owner?.name ?? row.name,
          containingPackage(
            owner?.type ?? row.type,
            owner?.name ?? row.name,
            owner?.package_name ||
              (reference.element === undefined
                ? row.package_name
                : node?.package_name || row.package_name),
          ) || (role === 'result' ? ancestorPackage : undefined),
        ),
        parent,
        role,
        uri:
          owner?.uri ??
          (reference.element !== undefined
            ? reference.parent_uri
            : reference.uri),
        reference_uri: reference.uri,
        reference_name:
          (owner?.name ?? row.name) !== reference.name
            ? reference.name
            : undefined,
        reference_type:
          (owner?.type ?? row.type) !== reference.type
            ? reference.type
            : undefined,
        parent_uri: reference.parent_uri,
        parent_type: node?.type ?? reference.parent_type,
        parent_name: node?.name ?? reference.parent_name,
        parent_package: node?.package_name ?? reference.parent_package,
        element:
          owner === undefined ? row.element : reference.name || row.element,
        responsible: reference.responsible,
        usage_information: reference.usage_information,
        object_identifier: reference.object_identifier,
        code: row.code,
        snippets_absent: reference.snippets_absent,
        snippets_refused: reference.snippets_refused,
        snippet: level === 'full' ? undefined : reference.snippets?.[index],
        snippets: level === 'full' ? reference.snippets : undefined,
      }));
    },
  );
  return items;
}

function containingPackage(
  type?: string,
  name?: string,
  owner?: string,
): string | undefined {
  return type === PACKAGE_CODE && name === owner ? undefined : owner;
}

function queryScope(args: WhereUsedArgs, code?: string) {
  return {
    target: identity(code, args.object_name),
    container: args.container,
    in_object:
      args.in_object === undefined
        ? undefined
        : identity(args.in_object.object_type, args.in_object.object_name),
    enable_all_types: args.enable_all_types,
    enable_only_types: args.enable_only_types,
    disable_types: args.disable_types,
  };
}

function whereStructure(
  level: TypedLevel,
  queries: z.infer<typeof WhereUsedQuery>[],
) {
  return listingStructure({
    answer: { kind: 'answer', detail: level, data: { queries, errors: [] } },
  });
}

/** {@link fullWhereUsed} as the JSON value the cache keeps. */
function fullWhereUsedJson(
  result: WhereUsedListResult,
  args: WhereUsedArgs,
): JsonValue {
  const full = fullWhereUsed(result, args);
  return jsonFields({ ...full, references: full.references.map(jsonFields) });
}

/** The answer GetWhereUsed gave before `detail`: `full`; `next` where a step reads on. */
function fullWhereUsed(
  result: WhereUsedListResult,
  args: WhereUsedArgs,
  next?: string | undefined,
) {
  const notAnswered = notAnsweredOf(result);
  return {
    ...(notAnswered === undefined ? {} : { not_answered: notAnswered }),
    object_name: args.object_name,
    object_type: args.object_type,
    container: args.container,
    enable_all_types: args.enable_all_types || false,
    enable_only_types: args.enable_only_types,
    disable_types: args.disable_types,
    in_object: args.in_object,
    total_references: result.totalReferences,
    result_description: result.resultDescription,
    references: result.references,
    ...(next === undefined ? {} : { next }),
  };
}

/**
 * The usages as TSV, grouped by package (terse). A reference is a usage when
 * SAP gave it `usageInformation`; the package and container nodes of its
 * tree carry none, and leave — each usage names its package on the group
 * line. Every usage is answered: nothing is cut.
 */
function whereUsedListing(
  result: WhereUsedRows,
  counts: readonly Head<LabelOf<typeof OBJECT_COUNT_HEADS>>[],
  notAnswered: string | undefined,
  next: string | undefined,
): Listing<WhereUsedRows, LabelOf<typeof WHERE_USED_HEADS>> {
  return {
    declaration: TOOL_DEFINITION.listing[declared].whereUsed,
    heads: [
      ...notAnsweredHeads(notAnswered),
      { head: 'total' as const, value: String(result.totalReferences) },
      ...counts,
      ...(next === undefined ? [] : [{ head: 'next' as const, value: next }]),
    ],
    reading: result,
  };
}

/** The head that says SAP keeps no list for the object, where that is so. */
function notAnsweredHeads(words: string | undefined) {
  return words === undefined
    ? []
    : [{ head: 'not_answered' as const, value: words }];
}

/** The head that counts the usages SAP's line answer left out. */
function noSnippetSent(absent: number) {
  return {
    head: 'no_snippet_sent' as const,
    value: `${absent} usage(s): SAP sent no code line for them`,
  };
}

/** The lines of the usages whose own line read SAP refused: each with SAP's error. */
function snippetRefusals(
  usages: readonly {
    readonly object_identifier?: string | undefined;
    readonly snippets_refused?: string | undefined;
  }[],
) {
  return usages.flatMap(({ object_identifier, snippets_refused }) =>
    snippets_refused === undefined
      ? []
      : [
          {
            head: 'snippet_refused' as const,
            value: `${object_identifier ?? ''} ${snippets_refused}`,
          },
        ],
  );
}

/**
 * The usages inside one object (`in_object`) as TSV: the count SAP gave,
 * then how many are inside it — `0` said plainly, not an error —, each
 * with its source line.
 */
function inObjectListing(
  result: WhereUsedRows,
  usages: number,
  absent: number,
  inObject: { object_type: string; object_name: string },
  refusals: ReturnType<typeof snippetRefusals>,
  counts: readonly Head<LabelOf<typeof OBJECT_COUNT_HEADS>>[],
  notAnswered: string | undefined,
  next: string | undefined,
): Listing<WhereUsedRows, LabelOf<typeof WHERE_USED_IN_OBJECT_HEADS>> {
  return {
    declaration: TOOL_DEFINITION.listing[declared].whereUsedInObject,
    heads: [
      ...notAnsweredHeads(notAnswered),
      { head: 'total' as const, value: String(result.totalReferences) },
      {
        head: 'in_object' as const,
        value: `${inObject.object_type} ${inObject.object_name}: ${usages} usage(s)`,
      },
      // An identifier SAP's usageSnippets answer left out: said, never
      // read as a usage with no line.
      ...(absent === 0 ? [] : [noSnippetSent(absent)]),
      ...refusals,
      ...counts,
      ...(next === undefined ? [] : [{ head: 'next' as const, value: next }]),
    ],
    reading: result,
  };
}

/**
 * What GetWhereUsed answers at each `detail`, selected before the requests
 * (`src/lib/detail`): terse the object count heads of the structured
 * totals, then the usages ({@link whereUsedListing}, its nodes an `omit` kind); medium every
 * reference with every field read, without its uri; full the answer before
 * `detail`; raw SAP's document. The list is adt-strategies'
 * `utilWhereUsedReferences` (the util set's where-used slot), package nodes
 * kept.
 */
const WHERE_USED_ANSWERS: ListAnswerTable<WhereUsedRead, string | object> = {
  // Every usage (terse) or reference (medium, full), written from the
  // list's own references by the listing writers.
  terse: (read) => {
    const { result, args, next } = read;
    // The count heads from the structured totals' own value.
    const counts = objectCountHeads(queryRecords(read).totals);
    const notAnswered = notAnsweredOf(result);
    return writeListing(
      args.in_object === undefined
        ? whereUsedListing(whereUsedRows(result), counts, notAnswered, next)
        : inObjectListing(
            whereUsedRows(result),
            result.references.length,
            result.references.filter(
              (reference) => reference.snippets_absent === true,
            ).length,
            args.in_object,
            snippetRefusals(result.references),
            counts,
            notAnswered,
            next,
          ),
    );
  },
  medium: ({ result, next }) => {
    const notAnswered = notAnsweredOf(result);
    return writeJson(
      {
        ...(notAnswered === undefined ? {} : { not_answered: notAnswered }),
        total_references: result.totalReferences,
        result_description: result.resultDescription,
        ...(next === undefined ? {} : { next }),
      },
      whereUsedRows(result),
      {
        // Every row (`usageRows`: one per code line) with every field but
        // the URIs — the URI kept for a row SAP listed without a name or a
        // type, what tells it apart.
        references: entries('references', (row: WhereUsedRow) => {
          const { uri, parent_uri, ...fields } = row;
          return untoldUri(row) === '' || uri === undefined
            ? fields
            : { ...fields, uri };
        }),
      },
    );
  },
  // The answer before `detail`, as it is.
  full: ({ result, args, next }) => fullWhereUsed(result, args, next),
  raw: ({ result }) => result.document,
};

/**
 * What `object_identifiers` answers at each `detail`: terse the lines under
 * the identifier of their usage; medium the same rows as JSON; full each
 * usage with SAP's snippets as they came.
 */
const USAGE_LINE_ANSWERS: ListAnswerTable<
  readonly UsageLines[],
  string | object
> = {
  terse: (usages) => {
    const absent = usages.filter((usage) => usage.snippets_absent).length;
    return writeListing({
      declaration: TOOL_DEFINITION.listing[declared].usageLines,
      heads: [
        { head: 'usages' as const, value: String(usages.length) },
        ...(absent === 0 ? [] : [noSnippetSent(absent)]),
        ...snippetRefusals(usages),
      ],
      reading: usageLineRows(usages),
    });
  },
  medium: (usages) =>
    writeJson({ usages: usages.length }, usageLineRows(usages), {
      lines: entries('lines', (row: UsageLineRow) => row),
    }),
  full: (usages) => ({ references: usages }),
  raw: (usages) => ({ references: usages }),
};

/** The records of a code-line answer: one per usage asked, its object not read. */
function usageLinesQuery(
  usages: readonly UsageLines[],
): z.infer<typeof WhereUsedQuery> {
  const items = usages.map(
    (usage): z.infer<typeof WhereUsedRecord> => ({
      ...identity(),
      parent: null,
      role: 'result',
      ...usage,
    }),
  );
  return {
    target: identity(),
    items,
    errors: [],
    totals: {
      ...recordTotals(items),
      snippets_absent: usages.filter((usage) => usage.snippets_absent).length,
    },
  };
}

/** The code lines of the usages `identifiers` name: no where-used list is read. */
function usageLinesOf(
  context: HandlerContext,
  args: WhereUsedArgs,
  identifiers: readonly string[],
): Promise<McpResult> {
  const shown = listAnswerAt(USAGE_LINE_ANSWERS, levelOf(args));
  return answerWithStructure(
    { tool: 'GetWhereUsed', detail: detailOf(args) },
    () =>
      usagesWithLines(
        usageSnippetsOn(context, context.connection),
        identifiers,
      ),
    shown,
    structureAt(levelOf(args), (usages: readonly UsageLines[], level) =>
      whereStructure(level, [usageLinesQuery(usages)]),
    ),
    identity(),
  );
}

/**
 * Returns where-used references for ABAP objects using AdtClient utilities.
 */
async function whereUsedOf(
  context: HandlerContext,
  args: WhereUsedArgs,
): Promise<McpResult> {
  const { connection, logger } = context;

  if (!args?.object_name) {
    return return_error('Object name is required');
  }
  if (!args?.object_type) {
    return return_error('Object type is required');
  }
  const objectType = whereUsedCodeOf(connection, args.object_type);
  if (objectType === undefined) {
    return return_error(notWhereUsed(connection, args.object_type));
  }
  const target = whereUsedTargetOf(
    args.object_name,
    objectType,
    args.container,
  );
  if (typeof target === 'string') return return_error(target);

  const typedArgs = {
    ...args,
    object_name: args.object_name,
    object_type: args.object_type,
  };
  logger?.info(
    `Resolving where-used list for ${typedArgs.object_type}/${typedArgs.object_name}`,
  );

  const utils = whereUsedSourceOf(context, adtClientOf(connection, logger));

  // Validate enable_only_types against the object's where-used scope. The
  // scope lists exactly which object types are searchable for THIS object;
  // selecting a type that is absent would otherwise leave an all-deselected
  // scope, which SAP silently treats as "default" and returns the full,
  // unfiltered result set. We refuse that: only valid scope types are
  // searched, anything else is an explicit error — so we return only what
  // was asked for, never extra.
  if (typedArgs.enable_only_types && typedArgs.enable_only_types.length > 0) {
    const scopeResponse = await utils.getAnalysedWhereUsedScope(target, {
      analyse: analyseException,
    });
    if (!scopeResponse.ok) {
      return answerFailure(
        withStep(scopeResponse.getError(), 'read where-used scope'),
        { tool: 'GetWhereUsed', detail: detailOf(args) },
      );
    }
    const scopeXml = scopeResponse.getResult().value?.raw ?? '';
    const available = new Set<string>(whereUsedScopeTypesOf(scopeXml));
    const unknown = typedArgs.enable_only_types.filter(
      (t) => !available.has(t),
    );
    if (unknown.length > 0) {
      return return_error(
        `enable_only_types contains object type(s) not searchable in the where-used scope of ${typedArgs.object_type}/${typedArgs.object_name}: ${unknown.join(', ')}. ` +
          `Supported types for this object: ${[...available].sort().join(', ')}.`,
      );
    }
  }

  const shown = listAnswerAt(WHERE_USED_ANSWERS, levelOf(args));
  return answerWithStructure(
    { tool: 'GetWhereUsed', detail: detailOf(args) },
    // The usages; with `in_object`, those inside it and the read of their
    // code lines (`withUsageSnippets`).
    async () => {
      const listed = await fetchWhereUsedReferences(utils, {
        ...target,
        enableAllTypes: typedArgs.enable_all_types,
        enableOnlyTypes: typedArgs.enable_only_types,
        disableTypes: typedArgs.disable_types,
      });
      const inObject = typedArgs.in_object;
      return inObject === undefined
        ? listed
        : withUsageSnippets(
            listed,
            usageSnippetsOn(context, connection),
            inObject,
          );
    },
    (result: WhereUsedListRead) => {
      // The cache keeps the full answer, whatever the level answered.
      objectsListCache.setCache({
        isError: false,
        content: [{ type: 'json', json: fullWhereUsedJson(result, typedArgs) }],
      });
      const read: WhereUsedRead = {
        result,
        args: typedArgs,
        next: nextStepOf(context, objectType, typedArgs, result),
      };
      readsOf.set(args, read);
      return shown(read);
    },
    structureAt(levelOf(typedArgs), (result: WhereUsedListRead, level) =>
      whereStructure(level, [
        queryOf(
          {
            result,
            args: typedArgs,
            next: nextStepOf(context, objectType, typedArgs, result),
          },
          objectType,
        ),
      ]),
    ),
    identity(objectType, typedArgs.object_name),
  );
}

/** Whether a filter reads the scope first, as `fetchWhereUsedReferences` decides it. */
function readsScope(args: WhereUsedArgs): boolean {
  return Boolean(
    args.enable_all_types ||
      (args.enable_only_types && args.enable_only_types.length > 0) ||
      (args.disable_types && args.disable_types.length > 0),
  );
}

/** Whether the scope is validated against `enable_only_types` first. */
function validatesScope(args: WhereUsedArgs): boolean {
  return Boolean(args.enable_only_types && args.enable_only_types.length > 0);
}

/** An answer of a phase, as the call it stands for answers: a throw for a rejection. */
async function answered<T>(result: PhaseResult<T> | undefined): Promise<T> {
  if (result === undefined) {
    throw new Error('GetWhereUsed: a read of the phases has no answer');
  }
  if (!result.ok) throw result.error;
  return result.value;
}

/** Whether a phase's answer is SAP's refusal of the credential: it ends the call. */
function refusesCredential<T>(
  result: PhaseResult<IAdtResponse<T, IAdtError>> | undefined,
  step: string,
): boolean {
  return (
    result?.ok === true &&
    !result.value.ok &&
    isCredentialPayload(failureEntry(result.value.getError(), step))
  );
}

/**
 * One object's answer from the phases' answers — the sequential version's
 * steps over the answers instead of requests: the same validation of
 * `enable_only_types`, the same failures, the same projection. The scope is
 * the one answer the phase read; where the sequential version reads it
 * again, that answer is read again.
 */
async function whereUsedFromAnswers(
  context: HandlerContext,
  given: WhereUsedArgs,
  scope: PhaseResult<IAdtResponse<AdtReading<XmlRead>, IAdtError>> | undefined,
  references:
    | PhaseResult<IAdtResponse<WhereUsedListRead, IAdtError>>
    | undefined,
) {
  const { connection, logger } = context;
  if (!given?.object_name) {
    return return_error('Object name is required');
  }
  if (!given?.object_type) {
    return return_error('Object type is required');
  }
  const typedArgs = {
    ...given,
    object_name: given.object_name,
    object_type: given.object_type,
  };
  const objectType = whereUsedCodeOf(connection, typedArgs.object_type);
  if (objectType === undefined) {
    return return_error(notWhereUsed(connection, typedArgs.object_type));
  }
  const target = whereUsedTargetOf(
    typedArgs.object_name,
    objectType,
    typedArgs.container,
  );
  if (typeof target === 'string') return return_error(target);
  logger?.info(
    `Resolving where-used list for ${typedArgs.object_type}/${typedArgs.object_name}`,
  );
  // `modifyWhereUsedScope` is local: no request.
  const utils = whereUsedSourceOf(context, adtClientOf(connection, logger));
  if (validatesScope(typedArgs)) {
    const scopeResponse = await answered(scope);
    if (!scopeResponse.ok) {
      return answerFailure(
        withStep(scopeResponse.getError(), 'read where-used scope'),
        { tool: 'GetWhereUsed', detail: detailOf(given) },
      );
    }
    const unknown = unsearchable(typedArgs, scopeResponse);
    if (unknown !== undefined) return return_error(unknown);
  }
  const shown = listAnswerAt(WHERE_USED_ANSWERS, levelOf(given));
  return answerWithStructure(
    { tool: 'GetWhereUsed', detail: detailOf(given) },
    // The usages read in envelopes: with no code lines (`in_object` is read
    // by the single call, `whereUsedOf`).
    () =>
      fetchWhereUsedReferences(
        {
          getWhereUsedScope: () => answered(scope),
          modifyWhereUsedScope: (scopeXml, options) =>
            utils.modifyWhereUsedScope(scopeXml, presentScopeOptions(options)),
          getWhereUsed: () => answered(references),
        },
        {
          ...target,
          enableAllTypes: typedArgs.enable_all_types,
          enableOnlyTypes: typedArgs.enable_only_types,
          disableTypes: typedArgs.disable_types,
        },
      ),
    (result: WhereUsedListRead) => {
      // The cache keeps the full answer, whatever the level answered.
      objectsListCache.setCache({
        isError: false,
        content: [{ type: 'json', json: fullWhereUsedJson(result, typedArgs) }],
      });
      const read: WhereUsedRead = {
        result,
        args: typedArgs,
        next: nextStepOf(context, objectType, typedArgs, result),
      };
      readsOf.set(given, read);
      return shown(read);
    },
    structureAt(levelOf(typedArgs), (result: WhereUsedListRead, level) =>
      whereStructure(level, [
        queryOf(
          {
            result,
            args: typedArgs,
            next: nextStepOf(context, objectType, typedArgs, result),
          },
          objectType,
        ),
      ]),
    ),
    identity(objectType, typedArgs.object_name),
  );
}

/**
 * The words of `enable_only_types` naming a type the scope does not offer,
 * as the sequential version words them; `undefined` when every one is
 * offered.
 */
function unsearchable(
  typedArgs: WhereUsedArgs,
  scopeResponse: IAdtResponse<AdtReading<XmlRead>, IAdtError> & { ok: true },
): string | undefined {
  const scopeXml = scopeResponse.getResult().value?.raw ?? '';
  const available = new Set<string>(whereUsedScopeTypesOf(scopeXml));
  const unknown = (typedArgs.enable_only_types ?? []).filter(
    (t) => !available.has(t),
  );
  if (unknown.length === 0) return undefined;
  return (
    `enable_only_types contains object type(s) not searchable in the where-used scope of ${typedArgs.object_type}/${typedArgs.object_name}: ${unknown.join(', ')}. ` +
    `Supported types for this object: ${[...available].sort().join(', ')}.`
  );
}

/** What the batched version answers: every object's answer, or the one that ends the call. */
type WhereUsedOutcome = { answers: McpResult[] } | { ended: McpResult };

/**
 * Every object's where-used list in ADT batch envelopes (spec §11). With a
 * type filter: (1) the where-used scope of every object; (2) the scoped
 * where-used request of every object whose scope answered (and, with
 * `enable_only_types`, offers every type asked) — two envelopes for any
 * number of objects. Each scope is read once. Without a filter: (1) the
 * where-used request of every object, in one envelope. An object without a
 * name or a type is answered as the sequential version answers it, with
 * nothing read. A credential refusal ends the call: SAP's `401` to any
 * read, the first in the order of the objects, is the call's answer, and
 * nothing is read after it; a refusal the connection throws ends it as the
 * sequential version ends it — thrown from the validating scope read,
 * answered from any other.
 */
async function whereUsedInEnvelopes(
  context: HandlerContext,
  targets: readonly WhereUsedArgs[],
  filter: WhereUsedArgs,
): Promise<WhereUsedOutcome> {
  const { logger } = context;
  const utilsOn = (connection: HandlerContext['connection']) =>
    whereUsedSourceOf(context, adtClientOf(connection, logger));
  // A target without a name, or whose type is no code of the tables, is
  // sent nothing; `whereUsedFromAnswers` answers it with its refusal.
  const readable = targets.flatMap((target, i) => {
    const name = target.object_name;
    const code = name
      ? whereUsedCodeOf(context.connection, target.object_type ?? '')
      : undefined;
    const asked =
      !name || code === undefined
        ? undefined
        : whereUsedTargetOf(name, code, target.container);
    return asked === undefined || typeof asked === 'string'
      ? []
      : [{ target, i, asked }];
  });
  const params = (entry: { asked: WhereUsedScopeParams }) => entry.asked;
  type Answered = PhaseResult<IAdtResponse<AdtReading<XmlRead>, IAdtError>>;
  type Listed = PhaseResult<IAdtResponse<WhereUsedListRead, IAdtError>>;
  const scopes = new Map<number, Answered>();
  const references = new Map<number, Listed>();
  const ended = <T>(
    answers: Map<number, PhaseResult<IAdtResponse<T, IAdtError>>>,
    step: string,
  ): number | undefined =>
    readable.find(({ i }) => refusesCredential(answers.get(i), step))?.i;
  // With every read in (the last phase), the objects before the one that
  // ends the call are answered first, as the sequential version answers them
  // before it meets the refusal: the cache holds what its cache holds.
  const endWith = async (
    i: number,
    answeredBefore: boolean,
  ): Promise<WhereUsedOutcome> => {
    for (const { target, i: j } of answeredBefore ? readable : []) {
      if (j >= i) break;
      await whereUsedFromAnswers(
        context,
        target,
        scopes.get(j),
        references.get(j),
      );
    }
    return {
      ended: whereFailure(
        context,
        targets[i],
        await whereUsedFromAnswers(
          context,
          targets[i],
          scopes.get(i),
          references.get(i),
        ),
      ),
    };
  };

  let searched = readable;
  if (readsScope(filter)) {
    let read: Answered[];
    try {
      read = await runPhase(context, readable, (entry, batch) => {
        if (validatesScope(filter)) {
          return utilsOn(batch).getAnalysedWhereUsedScope(params(entry), {
            analyse: analyseException,
          });
        }
        // Sent as `fetchWhereUsedReferences` sends it, through the members
        // it names (`WhereUsedSource`).
        const source: WhereUsedSource = utilsOn(batch);
        return source.getWhereUsedScope(params(entry));
      });
    } catch (error) {
      // The sequential version throws a refusal of the validating read and
      // answers one of the scope read `fetchWhereUsedReferences` makes.
      if (failureOf(error) === undefined || validatesScope(filter)) throw error;
      return { ended: answerThrown(error, WHERE_USED_CONTEXT) };
    }
    readable.forEach(({ i }, at) => {
      const result = read[at];
      if (result !== undefined) scopes.set(i, result);
    });
    const refused = ended(scopes, 'read where-used scope');
    if (refused !== undefined) return endWith(refused, false);
    searched = readable.filter(({ target, i }) => {
      const scope = scopes.get(i);
      if (scope?.ok !== true || !scope.value.ok) return false;
      return (
        !validatesScope(filter) ||
        unsearchable(target, scope.value) === undefined
      );
    });
  }
  if (searched.length > 0) {
    let read: Listed[];
    try {
      read = await runPhase(context, searched, (entry, batch) => {
        const { i } = entry;
        // Sent as `fetchWhereUsedReferences` sends it, through the members
        // it names (`WhereUsedSource`).
        const utils: WhereUsedSource = utilsOn(batch);
        const scope = scopes.get(i);
        const scoped = scope?.ok === true ? scope.value : undefined;
        if (scoped === undefined || !scoped.ok) {
          return utils.getWhereUsed(params(entry));
        }
        return utils.getWhereUsed({
          ...params(entry),
          scopeXml: utils.modifyWhereUsedScope(
            scoped.getResult().value?.raw ?? '',
            {
              enableAll: filter.enable_all_types,
              enableOnly: filter.enable_only_types,
              disable: filter.disable_types,
            },
          ),
        });
      });
    } catch (error) {
      if (failureOf(error) === undefined) throw error;
      return { ended: answerThrown(error, WHERE_USED_CONTEXT) };
    }
    searched.forEach(({ i }, at) => {
      const result = read[at];
      if (result !== undefined) references.set(i, result);
    });
    const refused = ended(references, 'read where-used');
    if (refused !== undefined) return endWith(refused, true);
  }

  const answers: McpResult[] = [];
  for (const [i, target] of targets.entries()) {
    const result = whereFailure(
      context,
      target,
      await whereUsedFromAnswers(
        context,
        target,
        scopes.get(i),
        references.get(i),
      ),
    );
    // A credential failure of an object's code-line read ends the call, as
    // the sequential version ends it: nothing after it is read.
    if (endsList(result)) return { ended: result };
    answers.push(result);
  }
  return { answers };
}

const WHERE_USED_CONTEXT = { tool: 'GetWhereUsed', detail: 'terse' } as const;

/**
 * Each object's list as its single answer read it, by the target it was
 * asked as: a list call writes every object's usages from these through
 * `Written`, never by splicing the single answers' texts.
 */
const readsOf = new WeakMap<WhereUsedArgs, WhereUsedRead>();

/** Whether an answer is a credential failure: it ends a call for several objects. */
function endsList(result: McpResult): boolean {
  const failed = failedPayloadOf(result, 'read where-used');
  return failed !== undefined && isCredentialPayload(failed);
}

/** What a list call answers from: the entries asked, and each one's answer. */
interface ListOf {
  readonly objects: ReadonlyArray<{
    readonly object_name: string;
    readonly object_type: string;
  }>;
  readonly targets: readonly WhereUsedArgs[];
  readonly results: readonly McpResult[];
}

/**
 * A list call's answer at each `detail`, selected through the table like
 * every other answer: terse one text written by the listing writer, the other
 * levels a JSON array of the entries.
 */
const LIST_ANSWERS: ListAnswerTable<ListOf, McpResult> = {
  terse: terseList,
  medium: jsonList,
  full: (list) => jsonList(list).answer,
  raw: (list) => jsonList(list).answer,
};

/** A list call's answer: one entry per asked, in the order asked, at the level asked. */
function listAnswer(
  context: HandlerContext,
  objects: ReadonlyArray<{
    readonly object_name: string;
    readonly object_type: string;
  }>,
  targets: readonly WhereUsedArgs[],
  results: readonly McpResult[],
  level: DetailLevel,
): McpResult {
  // The typed queries: the structured answer at every level but terse.
  const queriesOf = () =>
    targets.map((args, i): z.infer<typeof WhereUsedQuery> => {
      const code = whereUsedCodeOf(context.connection, args.object_type ?? '');
      const result = results[i];
      const read = readsOf.get(args);
      if (!result.isError && read !== undefined && code !== undefined)
        return queryOf(read, code);
      const checked = WhereUsedSchema.safeParse(result.structuredContent);
      const errors =
        checked.success && checked.data.answer.kind === 'error'
          ? checked.data.answer.errors
          : [
              itemError(
                typedFailurePayload(result) ?? {
                  message: 'The requested read failed.',
                },
                identity(code, args.object_name),
              ),
            ];
      return {
        ...queryScope(args, code),
        items: [],
        totals: { items: 0, containers: 0 },
        errors,
      };
    });
  return projectedAnswer(
    { objects, targets, results },
    listAnswerAt(LIST_ANSWERS, level),
    structureAt(level, (_list, typed) => whereStructure(typed, queriesOf())),
  );
}

/** The rows of a list read, when there is one. */
function rowsOf(
  read: WhereUsedListResult | undefined,
): WhereUsedRows | undefined {
  return read === undefined ? undefined : whereUsedRows(read);
}

/** A list call's terse text. */
function terseList({ objects, targets, results }: ListOf): Written<TextResult> {
  // Every object's text written by the listing writer: its name escaped in
  // its `# object` line, its usages as its own terse listing, a failure as
  // one escaped `# error` line — a name cannot add a row.
  const text = writeListing({
    declaration: TOOL_DEFINITION.listing[declared].whereUsedListCall,
    heads: [],
    reading: {
      answered: results.map((result, i): AnsweredObject => {
        const read = result.isError ? undefined : readsOf.get(targets[i] ?? {});
        return {
          asked: objects[i],
          answer: answerPayload(result),
          read: rowsOf(read?.result),
          // Each object's totals, the value its count heads are written from.
          totals: read === undefined ? undefined : queryRecords(read).totals,
          notAnswered:
            read === undefined ? undefined : notAnsweredOf(read.result),
          next: read?.next,
        };
      }),
    },
  });
  return asTextResult(text);
}

/** One object of a list call: what was asked, its answer, and its read when answered. */
export interface AnsweredObject {
  readonly asked: ListOf['objects'][number] | undefined;
  readonly answer: JsonValue;
  readonly read: WhereUsedRows | undefined;
  /** Its structured totals, objects counted: none for a failed read. */
  readonly totals: ObjectTotals | undefined;
  /** What to say first where SAP keeps no where-used list for it. */
  readonly notAnswered: string | undefined;
  /** The step that reads on, where its list leaves the question open. */
  readonly next: string | undefined;
}

/** A list call's entries as a JSON array. */
function jsonList({ objects, targets, results }: ListOf): Written<TextResult> {
  // Every answer one entry, written by the listing writer.
  return asJsonResult(
    writeJsonList(
      { answered: results.map(listedAnswer) },
      values('answered', ({ isError, answer, i }: ListedAnswer) =>
        ((isError, answer, i) => {
          const asked = objects[i];
          return isError
            ? {
                object_name: asked.object_name,
                object_type: asked.object_type,
                error: answer,
              }
            : answer;
        })(isError, answer, i),
      ),
    ),
  );
}

/**
 * SAP ignores the group of a function module's address (#2): every
 * `GROUP|FM_NAME` target's group is checked against the module's metadata,
 * one read each, before any scope, reference or batch request. The first
 * refusal is the call's answer; `undefined` when every group holds its
 * module (or no target names a module).
 */
async function refusedModule(
  context: HandlerContext,
  targets: readonly WhereUsedArgs[],
): Promise<McpResult | undefined> {
  const references = targets.flatMap((target) => {
    const name = target?.object_name;
    const type = target?.object_type;
    if (!name || !type) return [];
    const code = whereUsedCodeOf(context.connection, type);
    const [group, module, ...more] = name.split('|');
    if (code === undefined || more.length > 0 || !group || !module) return [];
    return [{ type: code, name: module, parentName: group }];
  });
  const refused = await checkModuleReferences(context, references);
  return refused === undefined
    ? undefined
    : answerFailure(refused.getError(), WHERE_USED_CONTEXT);
}

/**
 * The targets with every function module addressed under its group: a
 * module named alone (no `|`) gets the group SAP's repository search names,
 * one search each, and is named `GROUP|MODULE` from then on; `checked` are
 * the targets whose group the caller gave, which the group check reads
 * (`refusedModule`) — a searched group is SAP's own and is not read again.
 * The first failed search is the call's answer.
 */
async function groupedTargets(
  context: HandlerContext,
  targets: readonly WhereUsedArgs[],
): Promise<
  | { readonly answer: McpResult }
  | { readonly targets: WhereUsedArgs[]; readonly checked: WhereUsedArgs[] }
> {
  const grouped: WhereUsedArgs[] = [];
  const checked: WhereUsedArgs[] = [];
  for (const target of targets) {
    const name = target?.object_name;
    const type = target?.object_type;
    if (
      !name ||
      !type ||
      name.includes('|') ||
      whereUsedCodeOf(context.connection, type) !== 'FUGR/FF'
    ) {
      grouped.push(target);
      checked.push(target);
      continue;
    }
    const named = await groupedModuleName(context, name);
    if (!named.ok) {
      return {
        answer: answerFailure(named.getError(), WHERE_USED_CONTEXT),
      };
    }
    grouped.push({ ...target, object_name: named.getResult().value });
  }
  return { targets: grouped, checked };
}

/** One answer of the batched version: an object's, or the one that ended the call. */
const onlyAnswer = (outcome: WhereUsedOutcome): McpResult =>
  'ended' in outcome ? outcome.ended : outcome.answers[0];

/**
 * Where-used lists of one object or several, read in ADT batch envelopes
 * where a call sends more than one request; the sequential reads where the
 * destination has no communication batch. One object without a type filter
 * is one request, sent as itself.
 *
 * With `object_identifiers` no list is read: the code lines alone.
 *
 * At `raw` what ADT sent: the documents the call's reads answered, read
 * with the tool at full (`wireAnswer`, `src/lib/detail/wire.ts`).
 */
export async function handleGetWhereUsed(
  context: HandlerContext,
  given: WhereUsedArgs,
) {
  const args = withMessages(context.connection, given);
  // Before any request on any path — a function module's group read, the
  // scope, the usages: a blank in_object field names no object.
  const blank = args?.in_object;
  if (
    blank !== undefined &&
    (blank.object_type.trim() === '' || blank.object_name.trim() === '')
  ) {
    return withStructuredFailure(
      return_error(
        'in_object needs a type and a name, neither blank; nothing was sent',
      ),
      identity(undefined, args.object_name),
    );
  }
  const misplaced = identifiersRefusal(args);
  if (misplaced !== undefined) {
    return withStructuredFailure(return_error(misplaced.words), identity());
  }
  // Every call assembles reads — the scope with the usages, or several
  // objects: at `raw` the array of the documents, whatever the call.
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetWhereUsed',
        shape: 'assembled',
        structuredErrors: (result) => {
          const parsed = WhereUsedSchema.safeParse(result.structuredContent);
          return parsed.success &&
            parsed.data.answer.kind === 'answer' &&
            parsed.data.answer.detail === 'full'
            ? parsed.data.answer.data.queries.flatMap((q) => q.errors)
            : [];
        },
      },
      async () =>
        whereFailure(
          context,
          args,
          await answeredGetWhereUsed(context, { ...args, detail: 'full' }),
        ),
    );
  }
  return whereFailure(context, args, await answeredGetWhereUsed(context, args));
}

function whereFailure(
  context: HandlerContext,
  args: WhereUsedArgs,
  result: McpResult,
) {
  if (!result.isError || result.structuredContent !== undefined) return result;
  const variant = systemKindOf(context.connection);
  return withStructuredFailure(
    result,
    identity(
      variant === undefined
        ? undefined
        : whereUsedCodeOn(variant, args.object_type ?? ''),
      args.object_name,
    ),
  );
}

async function answeredGetWhereUsed(
  context: HandlerContext,
  args: WhereUsedArgs,
) {
  // The schema holds the rule: one object, a non-empty `objects`, or the
  // identifiers of usages alone.
  if (args?.object_identifiers !== undefined) {
    return usageLinesOf(context, args, args.object_identifiers);
  }
  const listed = args?.objects;
  if (listed === undefined) {
    const grouped = await groupedTargets(context, [args]);
    if ('answer' in grouped) return grouped.answer;
    const refused = await refusedModule(context, grouped.checked);
    if (refused !== undefined) return refused;
    const one = grouped.targets[0] ?? args;
    // `in_object` reads its code lines after the usages: the single call.
    if (
      !one?.object_name ||
      !one?.object_type ||
      !readsScope(one) ||
      one.in_object !== undefined
    ) {
      return whereUsedOf(context, one);
    }
    return withSequentialFallback<McpResult>(
      context,
      async () => onlyAnswer(await whereUsedInEnvelopes(context, [one], one)),
      () => whereUsedOf(context, one),
    );
  }
  if (args.in_object !== undefined) {
    return return_error(
      'in_object is taken with one object (object_name and object_type), not with objects; nothing was sent',
    );
  }
  const objects = listed.map((o) => ({
    object_name: o?.object_name,
    object_type: o?.object_type,
    container: o?.container,
  }));
  const { objects: _list, ...rest } = args;
  const grouped = await groupedTargets(
    context,
    objects.map((o) => ({ ...rest, ...o })),
  );
  if ('answer' in grouped) return grouped.answer;
  const refused = await refusedModule(context, grouped.checked);
  if (refused !== undefined) return refused;
  const targets = grouped.targets;
  // A module named alone answers under its GROUP|MODULE name.
  targets.forEach((target, at) => {
    const object = objects[at];
    if (object !== undefined && target.object_name !== undefined)
      object.object_name = target.object_name;
  });
  return withSequentialFallback<McpResult>(
    context,
    async () => {
      const outcome = await whereUsedInEnvelopes(context, targets, args);
      return 'ended' in outcome
        ? outcome.ended
        : listAnswer(context, objects, targets, outcome.answers, levelOf(args));
    },
    async () => {
      // One object after another, each as the single call reads it; a
      // credential failure ends the call, and nothing after it is read.
      const results: McpResult[] = [];
      for (const target of targets) {
        const result = whereFailure(
          context,
          target,
          await whereUsedOf(context, target),
        );
        if (endsList(result)) return result;
        results.push(result);
      }
      return listAnswer(context, objects, targets, results, levelOf(args));
    },
  );
}
