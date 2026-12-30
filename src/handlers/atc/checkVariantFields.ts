/**
 * The fields a check variant's update takes, for the core tool and the
 * compact write alike, and the changes they ask for.
 */
import * as z from 'zod';
import type { CheckVariantChanges } from '../../lib/strategies/checkVariantPatch';

/** The words of the update's own fields. */
export const CHECK_VARIANT_TEXTS = {
  checks:
    'Checks to add, or to set values of where the variant holds them; every other check stays.',
  check: 'Check name.',
  parameters:
    "Values to set; the check's other parameters keep theirs, or their defaults in an added check.",
  parameter_name: 'Parameter name.',
  parameter_value: 'Its value, or its whole list of values.',
  remove_checks: 'Checks to remove.',
} as const;

/** The words of a check to set: each tool family passes its own. */
export interface CheckWords {
  readonly check: string;
  readonly parameters: string;
  readonly parameter_name: string;
  readonly parameter_value: string;
}

/** The checks an update sets, said in `words`. */
export const checksField = (words: CheckWords) =>
  z.array(
    z.object({
      check: z.string().describe(words.check),
      parameters: z
        .array(
          z.object({
            name: z.string().describe(words.parameter_name),
            value: z
              .union([z.string(), z.array(z.string())])
              .describe(words.parameter_value),
          }),
        )
        .optional()
        .describe(words.parameters),
    }),
  );

export const CHECKS_FIELD = checksField(CHECK_VARIANT_TEXTS);

export const REMOVE_CHECKS_FIELD = z.array(z.string());

/** What an update of a check variant asks for, as its schema parsed it. */
export interface CheckVariantUpdate {
  readonly description?: string | undefined;
  readonly checks?: z.output<typeof CHECKS_FIELD> | undefined;
  readonly remove_checks?: z.output<typeof REMOVE_CHECKS_FIELD> | undefined;
}

const checkName = (name: string) => name.trim().toUpperCase();

/** The changes `args` ask for, or why they are none; nothing is sent for it. */
export function checkVariantChanges(
  args: CheckVariantUpdate,
): CheckVariantChanges | Error {
  const checks = (args.checks ?? []).map(({ check, parameters }) => ({
    check: checkName(check),
    parameters: parameters ?? [],
  }));
  const removeChecks = (args.remove_checks ?? []).map(checkName);
  const named = [...checks.map(({ check }) => check), ...removeChecks];
  if (named.includes('')) return new Error('A check is named by its name');
  const twice = named.find((name, at) => named.indexOf(name) !== at);
  if (twice !== undefined) {
    return new Error(`${twice} is named twice in checks and remove_checks`);
  }
  if (named.length === 0 && !args.description) {
    return new Error('One of description, checks or remove_checks is required');
  }
  return {
    ...(args.description ? { description: args.description } : {}),
    checks,
    removeChecks,
  };
}
