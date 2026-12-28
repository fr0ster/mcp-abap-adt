/**
 * What `HandlerWrite`'s object writes check per type, beyond the contract
 * (spec §12): the contract checks what each action takes; here, what each
 * type of update and delete takes (`COMPACT_UPDATE_TAKES`,
 * `COMPACT_DELETE_TAKES`, the tables their targets read) and what an
 * update needs. A create's type is its target's to check
 * (`handleCreateOnly`). Each refusal is at its argument, before anything is
 * sent. The answer's detail needs no default here: every target reads an
 * absent one as terse (`detailOf`), as the routes' schemas defaulted it.
 */

import { isMessageClassType } from '../compactObjectTypes';
import { COMPACT_DELETE_TAKES, COMPACT_UPDATE_TAKES } from '../compactSchemas';
import { type ArgumentIssue, misplacedArguments } from '../messageArguments';
import { refusalPath } from '../refusalPath';
import type { PlacedAction, PlacedWriteArgs } from './arguments';

/** The fields of update that `part: edits` alone takes. */
const EDITS_ONLY = ['edits', 'source_hash', 'version'] as const;

/**
 * Per object write, what its types take and need: the table of what each
 * type takes, the fields only another form of the action takes, and what
 * every type needs but those that take their own locks (a message class
 * and its messages).
 */
export const WRITE_TYPE_RULES = {
  create: { takes: undefined, editsOnly: [], needs: [] },
  update: {
    takes: COMPACT_UPDATE_TAKES,
    editsOnly: EDITS_ONLY,
    needs: ['lock_handle'],
  },
  delete: { takes: COMPACT_DELETE_TAKES, editsOnly: [], needs: [] },
} as const satisfies {
  readonly [A in PlacedAction]: {
    readonly takes:
      | typeof COMPACT_UPDATE_TAKES
      | typeof COMPACT_DELETE_TAKES
      | undefined;
    readonly editsOnly: readonly string[];
    readonly needs: readonly 'lock_handle'[];
  };
};

/**
 * The refusals of `args` of `action` by its type: a field only `part:
 * edits` takes, given to another update, alone; else each field the type
 * does not take, then each it needs and was not given.
 */
export function writeTypeIssues(
  action: PlacedAction,
  args: PlacedWriteArgs,
): ArgumentIssue[] {
  const rules = WRITE_TYPE_RULES[action];
  const editsOnly: ArgumentIssue[] = [];
  for (const field of rules.editsOnly) {
    const value = args[field];
    if (value === undefined) continue;
    const message = `${field} is taken by ${action} with part edits alone`;
    editsOnly.push({
      code: 'custom',
      path: refusalPath([field], message),
      message,
      input: value,
    });
  }
  if (editsOnly.length > 0) return editsOnly;
  const issues =
    rules.takes === undefined ? [] : misplacedArguments(rules.takes, args);
  if (!isMessageClassType(args.object_type)) {
    for (const field of rules.needs) {
      if (args[field] !== undefined) continue;
      const message = `${field} is required for ${action}`;
      issues.push({
        code: 'custom',
        path: refusalPath([field], message),
        message,
        input: undefined,
      });
    }
  }
  return issues;
}

/**
 * The needed fields an action reads as not given when blank: an unlock's
 * `lock_handle` names the lock it releases, and a blank one names none
 * (the contract's `needs` holds it given; this, that it says something).
 */
export const WRITE_FILLED_NEEDS = {
  unlock: ['lock_handle'],
} as const satisfies {
  readonly [A in 'unlock']: readonly 'lock_handle'[];
};

/** The refusals of `args` of `action` by a needed field given blank, in the contract's words. */
export function blankNeedIssues(
  action: keyof typeof WRITE_FILLED_NEEDS,
  args: { readonly lock_handle?: string | undefined },
): ArgumentIssue[] {
  const issues: ArgumentIssue[] = [];
  for (const field of WRITE_FILLED_NEEDS[action]) {
    const value = args[field];
    if (value !== undefined && value.trim() !== '') continue;
    const message = `${field} is required for ${action}`;
    issues.push({
      code: 'custom',
      path: refusalPath([field], message),
      message,
      input: value,
    });
  }
  return issues;
}
