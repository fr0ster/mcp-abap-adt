/**
 * The compact tool contract (spec §12), typed: what every group definition
 * states, and the one builder of its listed schema. A group task fills a
 * `CompactGroupContract` with its actions; it never re-decides a field.
 *
 * What the type holds:
 * - the action enum is the group's actions (`actions`), each one its facts
 *   name (§12.5, `GROUP_FACTS`: the one source of whether it reads and is
 *   ordered), with the fields it takes and requires (§12.3, as data);
 *   whether it may go in HandlerBatch is the batch table's alone (§12.6,
 *   `tools/batch-handlers.json`), stated nowhere else;
 * - a field of its own may not carry a shared name (§12.2) unless the shared
 *   table lists it for the group (`SHARED_EXCEPTIONS`); a shared field is the
 *   shared module's declaration (`sharedFields.ts`), never one built here;
 * - every field an action takes or requires is one the group declares.
 *
 * What the type cannot hold is checked by the contract test
 * (`compactContract.test.ts`) on every group at every matrix start: the
 * listed schema against this contract and the shared declarations, the
 * batch table's actions against the group's, the action and field
 * spellings, a requirement only some action has.
 *
 * {@link contractSchema} builds the flat listed schema (§12.3, no `oneOf`)
 * of the actions open: only the fields they take, each text scoped by the
 * actions that take it (`fieldPrefix`), in `required` what every open
 * action needs, and per action, at run time, `<field> is required for
 * <action>` (SC12).
 */
import * as z from 'zod';
import { notArgumentsOf } from '../handlers/createArguments';
import { listedValues } from '../handlers/listedValues';
import type { FactsActionOf, FactsGroup } from './actionFacts';
import type { ExceptionFieldOf } from './objectContract';
import { refusalPath, undeclaredWithoutPath } from './refusalPath';
import {
  fieldPrefix,
  requiredForWords,
  type SharedField,
  type SharedFieldName,
  type SharedSchemaOf,
  withFacts,
} from './sharedFields';

/** A field of the group's own: its type, its words, and its words for one action, said where that action is open. */
export interface OwnField {
  readonly schema: z.ZodType;
  readonly text: string;
  readonly facts?: Readonly<Record<string, string>>;
}

/**
 * The group's own fields: a shared name is `never` here, so declaring one
 * does not compile, but where the shared table lists it for `Tool`.
 */
export type OwnFields<Tool extends string, O extends string> = {
  readonly [K in O]: K extends SharedFieldName
    ? K extends ExceptionFieldOf<Tool>
      ? OwnField
      : never
    : OwnField;
};

/** What one action takes and what of that it requires (SC12: data, not a `oneOf`). */
export interface ActionFields<F extends string> {
  readonly takes: readonly F[];
  readonly needs: readonly F[];
}

/**
 * The arguments a group's own fields declare, each given or absent: the
 * output of each field's schema, read from the declarations (`own` kept as
 * typed, not as {@link OwnFields}).
 */
export type OwnArgs<Own> = {
  readonly [K in keyof Own]?:
    | (Own[K] extends { readonly schema: infer T extends z.ZodType }
        ? z.output<T>
        : never)
    | undefined;
};

/** The arguments a group's shared fields declare, each given or absent: each the output of its shared declaration's type. */
export type SharedArgs<Shared> = {
  readonly [K in keyof Shared]?:
    | (Shared[K] extends SharedField<infer N>
        ? z.output<SharedSchemaOf<N>>
        : never)
    | undefined;
};

/** One compact group, as every group task states it. */
export interface CompactGroupContract<
  Tool extends FactsGroup,
  A extends FactsActionOf<Tool>,
  O extends string,
  S extends SharedFieldName,
> {
  /** `Handler<Domain>` (§12.1). */
  readonly tool: Tool;
  /** Every action the group serves somewhere, in the enum's order: each one its facts name (`GROUP_FACTS`). */
  readonly actions: readonly [A, ...A[]];
  /** A read group (D1): it never serves a write (checked against `GROUP_FACTS`). */
  readonly readGroup?: true;
  /** The group's own fields. */
  readonly own: OwnFields<Tool, O>;
  /** The shared fields it takes, each the shared module's declaration. */
  readonly shared: { readonly [K in S]: SharedField<K> };
  /** What each action takes and requires. */
  readonly fields: { readonly [K in A]: ActionFields<NoInfer<O | S>> };
  /** The `action` field's words with `open` the actions served. */
  actionText(open: readonly A[]): string;
}

/** Any group's contract, as the contract test holds it: every group's is one. */
export interface AnyGroupContract {
  readonly tool: FactsGroup;
  readonly actions: readonly string[];
  readonly readGroup?: true;
  readonly own: Readonly<Record<string, OwnField>>;
  readonly shared: { readonly [K in SharedFieldName]?: SharedField<K> };
  readonly fields: Readonly<Record<string, ActionFields<string>>>;
}

/** `contract` as it is, its type parameters inferred: the one way a group states it. */
export function groupContract<
  const Tool extends FactsGroup,
  A extends FactsActionOf<Tool>,
  O extends string,
  S extends SharedFieldName,
>(
  contract: CompactGroupContract<Tool, A, O, S>,
): CompactGroupContract<Tool, A, O, S> {
  return contract;
}

/** A declared field: its name, its type and its words with the actions open. */
interface Declared {
  readonly name: string;
  readonly schema: z.ZodType;
  text(open: readonly string[]): string;
}

/** The fields `contract` declares, its own then the shared, in its order: each from its declaration, none looked up. */
function declarationsOf<
  Tool extends FactsGroup,
  A extends FactsActionOf<Tool>,
  O extends string,
  S extends SharedFieldName,
>(contract: CompactGroupContract<Tool, A, O, S>): Declared[] {
  const own: Readonly<Record<string, OwnField>> = contract.own;
  const shared: { readonly [K in SharedFieldName]?: SharedField<K> } =
    contract.shared;
  return [
    ...Object.entries(own).map(([name, field]) => ({
      name,
      schema: field.schema,
      text: (open: readonly string[]) =>
        withFacts(field.text, field.facts, open),
    })),
    ...Object.values(shared).map((field) => ({
      name: field.name,
      schema: field.schema,
      text: (open: readonly string[]) => field.textFor(open),
    })),
  ];
}

/**
 * The group's flat listed schema with `open` served (§12.3, §12.4): the
 * `action` enum of `open`, the fields they take in the order the group
 * declares them (its own, then the shared), each text scoped by action
 * (`fieldPrefix`), required in the schema where every open action needs
 * it; at run time a name no open action declares is refused as
 * `<field> is not an argument of <tool>`, a field the called action does
 * not take as `<field> is not an argument of action <action>`, and one it
 * needs, required in the schema or not, as `<field> is required for
 * <action>` (SC12). A field a host adds on top (`withStateHandle`) is the
 * host's: the action's check does not read it.
 */
export function contractSchema<
  Tool extends FactsGroup,
  A extends FactsActionOf<Tool>,
  O extends string,
  S extends SharedFieldName,
>(contract: CompactGroupContract<Tool, A, O, S>, open: readonly A[]) {
  const takers = (name: string) =>
    open.filter((action) =>
      contract.fields[action].takes.some((field) => field === name),
    );
  const needers = (name: string) =>
    open.filter((action) =>
      contract.fields[action].needs.some((field) => field === name),
    );
  const shape: Record<string, z.ZodType> = {};
  for (const { name, schema, text } of declarationsOf(contract)) {
    const takes = takers(name);
    if (takes.length === 0) continue;
    const needs = needers(name);
    const words = `${fieldPrefix(open, takes, needs)}${text(open)}`;
    shape[name] =
      needs.length === open.length
        ? schema.describe(words)
        : schema.optional().describe(words);
  }
  return z
    .object({
      action: listedValues(open).describe(contract.actionText(open)),
      ...shape,
    })
    .catchall(
      // A name no open action declares is refused by name, never dropped (§12.3).
      z
        .never({
          error: ({ path }) =>
            notArgumentsOf([String(path?.at(-1))], contract.tool),
        })
        .optional(),
    )
    .superRefine(
      (args, ctx) => {
        undeclaredWithoutPath(
          ctx,
          (name) => Object.hasOwn(shape, name) || name === 'action',
          contract.tool,
        );
        const action = open.find((each) => each === args.action);
        if (action === undefined) return;
        const { takes, needs } = contract.fields[action];
        const present = new Set<string>();
        for (const [name, value] of Object.entries(args)) {
          // A name the contract does not declare is not the action's to
          // judge: an undeclared one is refused above, and one a host
          // declares on top (`withStateHandle`) is the host's.
          if (value === undefined || !Object.hasOwn(shape, name)) continue;
          present.add(name);
          if (!takes.some((field) => field === name)) {
            const message = `${name} is not an argument of action ${action}`;
            ctx.addIssue({
              code: 'custom',
              path: refusalPath([name], message),
              message,
            });
          }
        }
        for (const field of needs) {
          if (present.has(field)) continue;
          // A field every open action needs is required in the schema too:
          // its own "expected, received undefined" gives way to §12.3's words.
          const own = ctx.issues.findIndex(
            (issue) =>
              issue.input === undefined &&
              issue.path?.length === 1 &&
              issue.path[0] === field,
          );
          if (own !== -1) ctx.issues.splice(own, 1);
          const message = requiredForWords(field, action);
          ctx.addIssue({
            code: 'custom',
            path: refusalPath([field], message),
            message,
          });
        }
      },
      // Run when a field's own check failed too, so a missing field that
      // every open action needs is refused in the same words.
      { when: () => true },
    );
}
