import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import {
  about,
  declared,
  headShape,
  type ListAnswerTable,
  listAnswerAt,
  type RowSchemas,
  rows,
  sections,
  toolListing,
  wireAnswer,
  writeListing,
  writeWhole,
} from '../../../lib/detail';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { JsonValue } from '../../../lib/json';
import { analyseException } from '../../../lib/readings';
import {
  type CatalogueCheck,
  type CatalogueParameter,
  parseCheckCatalogue,
} from '../../../lib/strategies/atcCheckCatalogue';
import { checkParametersOf } from '../../../lib/strategies/atcCheckParameters';
import { checkCatalogueDocuments } from '../../../lib/strategies/atcConfigurationDocuments';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { succeeded } from '../../../lib/strategies/stepResponse';

/** A check as the whole catalogue lists it. */
export type ListedCheck = Omit<CatalogueCheck, 'parameters'>;

/** A parameter of a check asked by name: with the value the check uses when a variant sets none. */
export interface AskedParameter extends CatalogueParameter {
  /** Absent when the check's defaults do not name the parameter. */
  readonly default?: JsonValue | undefined;
}

/** A check asked by name. */
export interface AskedCheck extends ListedCheck {
  readonly parameters: readonly AskedParameter[];
}

/** What a call answers: the whole catalogue, or the checks asked with the names it does not hold. */
type Checks =
  | { readonly checks: readonly ListedCheck[] }
  | {
      readonly unknown: readonly string[];
      readonly asked: readonly AskedCheck[];
    };

/** The reading the terse listing writes: one of the two lists. */
export interface ChecksListing {
  readonly checks?: readonly ListedCheck[];
  readonly asked?: readonly AskedCheck[];
}

/** The heads a check asked by name opens with. */
const ASKED_HEADS = [
  headShape('check', 'its name'),
  headShape('title', 'its title'),
  headShape('category', 'its category'),
  headShape('class', 'the class that implements it'),
];

const PARAMETER_LISTS: RowSchemas<AskedCheck> = {
  parameters: about(
    'for each parameter of the check',
    rows('parameters', {
      columns: [
        { name: 'parameter', means: 'its name', cell: (each) => each.name },
        {
          name: 'default',
          means: 'its default value',
          cell: ({ default: value }) =>
            value === undefined
              ? ''
              : typeof value === 'string'
                ? value
                : JSON.stringify(value),
        },
        {
          name: 'description',
          means: 'what it is',
          cell: (each) => each.description,
        },
      ],
      header: 'when-rows',
    }),
  ),
};

const CHECKS_LISTS: RowSchemas<ChecksListing> = {
  checks: about(
    'for each check',
    rows('checks', {
      columns: [
        {
          name: 'category',
          means: 'its category',
          cell: (each: ListedCheck) => each.category,
        },
        {
          name: 'check',
          means: 'its name',
          cell: (each: ListedCheck) => each.check,
        },
        {
          name: 'title',
          means: 'its title',
          cell: (each: ListedCheck) => each.title,
        },
      ],
      header: 'always',
    }),
  ),
  asked: about(
    'for each check asked by name',
    sections(
      'asked',
      (each: AskedCheck) => [
        { head: 'check' as const, value: each.check },
        { head: 'title' as const, value: each.title },
        { head: 'category' as const, value: each.category },
        { head: 'class' as const, value: each.class },
      ],
      PARAMETER_LISTS,
      ASKED_HEADS,
    ),
  ),
};

/** What the listing writes besides the reading: its heads and its lists. */
const CHECKS_DECLARATION = {
  heads: [
    headShape('unknown', 'a name the catalogue does not hold'),
    headShape('count', 'how many checks are answered'),
  ],
  lists: CHECKS_LISTS,
};

/**
 * The checks a check variant can hold (`atcCheckCatalogue.ts`): the whole
 * catalogue in one read, or the checks asked, each with its parameters and
 * their defaults — one read more per check that has any.
 */
export const TOOL_DEFINITION = {
  name: 'GetATCChecks',
  listing: toolListing(CHECKS_DECLARATION),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose(
        'Reads the ATC checks a check variant can hold: all of them by category, or the named ones with their class, parameters and default values.',
      ),
    }),
  ),
  inputSchema: z.object({
    check_names: z
      .array(z.string())
      .optional()
      .describe(
        'Checks to read with their parameters, by name or class; absent: every check, without parameters.',
      ),
    ...ASSEMBLED_DETAIL_SHAPE,
  }),
} as const;

type GetATCChecksArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetATCChecks(
  context: HandlerContext,
  args: GetATCChecksArgs,
) {
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetATCChecks',
        shape: 'assembled',
      },
      () => answeredChecks(context, { ...args, detail: 'full' }),
    );
  }
  return answeredChecks(context, args);
}

function answeredChecks(context: HandlerContext, args: GetATCChecksArgs) {
  const names = [
    ...new Set(
      (args.check_names ?? [])
        .map((name) => name.trim().toUpperCase())
        .filter((name) => name !== ''),
    ),
  ];
  return answer(
    { tool: 'GetATCChecks', detail: detailOf(args) },
    () => readChecks(context, names),
    (checks) => listAnswerAt(CHECKS_ANSWERS, levelOf(args))(checks),
  );
}

/** The catalogue, or the checks of `names` with their defaults, one read after another. */
async function readChecks(
  context: HandlerContext,
  names: readonly string[],
): Promise<IAdtResponse<Checks, IAdtError>> {
  const { connection, logger } = context;
  const catalogue = new AdtRuntimeClient(
    connection,
    logger,
  ).getAtcCheckCatalogue(checkCatalogueDocuments);
  const template = await catalogue.readFormTemplate({
    analyse: analyseException,
  });
  if (!template.ok) return template;
  const all = parseCheckCatalogue(template.getResult().value);
  if (names.length === 0) {
    return succeeded({
      checks: all.map(({ parameters: _, ...listed }) => listed),
    });
  }
  // A check variant names its checks by their classes, so a class finds its
  // check too.
  const found = new Map(
    names.map((name) => [
      name,
      all.filter((each) => each.check === name || each.class === name),
    ]),
  );
  const asked: AskedCheck[] = [];
  for (const check of new Set([...found.values()].flat())) {
    if (check.parameters.length === 0) {
      asked.push(check);
      continue;
    }
    const read = await catalogue.readCheckDefaults(check.check, {
      analyse: analyseException,
    });
    if (!read.ok) return read;
    const defaults = checkParametersOf(read.getResult().value);
    if (defaults === undefined) {
      throw new Error(
        `The default values of ${check.check} are not a JSON document.`,
      );
    }
    const values = new Map(defaults.map((each) => [each.name, each.value]));
    asked.push({
      ...check,
      parameters: check.parameters.map((parameter) => {
        const value = values.get(parameter.name);
        return {
          ...parameter,
          ...(value === undefined ? {} : { default: value }),
        };
      }),
    });
  }
  return succeeded({
    unknown: names.filter((name) => found.get(name)?.length === 0),
    asked,
  });
}

/** The whole reading, the names the catalogue does not hold first. */
function wholeChecks(checks: Checks) {
  if ('checks' in checks) {
    return { success: true, count: checks.checks.length, ...checks };
  }
  const { unknown, asked } = checks;
  return {
    success: true,
    ...(unknown.length === 0 ? {} : { unknown }),
    count: asked.length,
    checks: asked,
  };
}

/** What the tool answers at each `detail`; raw is the responses (`wireAnswer`). */
const CHECKS_ANSWERS: ListAnswerTable<Checks, string | object> = {
  terse: (checks) => {
    const unknown = 'checks' in checks ? [] : checks.unknown;
    const answered = 'checks' in checks ? checks.checks : checks.asked;
    return writeListing({
      declaration: TOOL_DEFINITION.listing[declared],
      heads: [
        ...unknown.map((name) => ({ head: 'unknown' as const, value: name })),
        { head: 'count' as const, value: String(answered.length) },
      ],
      reading:
        'checks' in checks
          ? { checks: checks.checks }
          : { asked: checks.asked },
    });
  },
  medium: (checks) => writeWhole(wholeChecks(checks)),
  full: wholeChecks,
  raw: wholeChecks,
};
