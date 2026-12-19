/**
 * RunScripts and HandlerScriptRuns in the access decision (RunScripts
 * design, "Access control"): each takes its base tool's verdict —
 * `RunScript`'s, `HandlerScriptRun`'s — whatever produced it (deny, allow,
 * a pattern, the rules beside a script-only list), unless its own name is
 * listed exactly: an exact deny closes it alone, an exact allow opens it
 * even while the base is closed. Under a model
 * ceiling the lists decide as they do without one.
 * A script-only list cannot name either exactly: refused at startup as
 * `RunScript` is.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type AllowedEntry,
  type DeniedActions,
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
  type ToolActionPolicy,
} from '../../../lib/access/deniedActions';
import {
  SCRIPT_MODEL_CEILING,
  type ToolAccess,
  toolAccess,
} from '../../../lib/access/toolAccess';
import { CompactScriptRunHandlersGroup } from '../../../lib/compact/scriptRuns/group';
import { readAccessRestrictions } from '../../../lib/config/accessRestrictions';
import { ParameterRefusal } from '../../../lib/config/authParameters';
import { ScriptRunHandlersGroup } from '../../../lib/handlers/groups/ScriptRunHandlersGroup';
import type { IHandlerGroup } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';

interface Lists {
  readonly allow?: readonly string[];
  readonly scriptOnly?: readonly string[];
  readonly deny?: readonly string[];
  readonly defaultAction?: 'allow' | 'deny';
  readonly modelCeiling?: ReadonlySet<string>;
}

function accessOf(lists: Lists): ToolAccess {
  const denied: DeniedActions = (lists.deny ?? []).map((entry) =>
    parseDeniedEntry(entry, 'deny'),
  );
  const allowed: AllowedEntry[] | undefined = lists.allow?.map((entry) =>
    parseAllowedEntry(entry, 'allow'),
  );
  const scriptOnly = lists.scriptOnly?.map((entry) =>
    parseScriptOnlyEntry(entry, 'script-only'),
  );
  const policy: ToolActionPolicy = {
    ...(allowed === undefined ? {} : { allowedActions: allowed }),
    ...(lists.defaultAction === undefined
      ? {}
      : { defaultAction: lists.defaultAction }),
    ...(scriptOnly === undefined ? {} : { scriptOnlyActions: scriptOnly }),
  };
  return toolAccess(
    denied,
    policy,
    lists.modelCeiling === undefined
      ? {}
      : { modelCeiling: lists.modelCeiling },
  );
}

/** Both script-run groups, as the sets serve them. */
const groups = (): IHandlerGroup[] => [
  new ScriptRunHandlersGroup(noConnectionContext()),
  new CompactScriptRunHandlersGroup(noConnectionContext()),
];

const namesOf = (view: readonly IHandlerGroup[]): string[] =>
  view.flatMap((group) =>
    group.getHandlers().map((entry) => entry.toolDefinition.name),
  );

/** Whether the model sees `name`: `may` and `forModel` agree, else the case fails. */
function open(access: ToolAccess, name: string): boolean {
  const may = access.may('model', name);
  const listed = namesOf(access.forModel(groups())).includes(name);
  assert.equal(may, listed, `${name}: may and forModel disagree`);
  return may;
}

const PAIRS = [
  {
    base: 'RunScript',
    alias: 'RunScripts',
    prefix: 'Run*',
    ownPrefix: 'RunScripts*',
  },
  {
    base: 'HandlerScriptRun',
    alias: 'HandlerScriptRuns',
    prefix: 'Handler*',
    ownPrefix: 'HandlerScriptRuns*',
  },
] as const;

for (const { base, alias, prefix, ownPrefix } of PAIRS) {
  describe(`${alias} takes ${base}'s verdict unless named exactly`, () => {
    /** [case, lists, base open, alias open]. */
    const CASES: ReadonlyArray<readonly [string, Lists, boolean, boolean]> = [
      ['nothing configured', {}, true, true],
      [`exact deny ${base}`, { deny: [base] }, false, false],
      [
        `allow ${base} under deny *`,
        { deny: ['*'], allow: [base] },
        true,
        true,
      ],
      [`exact deny ${alias}`, { deny: [alias] }, true, false],
      [
        `exact allow ${alias} under deny ${base}`,
        { deny: [base], allow: [alias] },
        false,
        true,
      ],
      [`deny ${prefix}`, { deny: [prefix] }, false, false],
      // A deny matching the plural alone is its own: never ignored.
      [`deny ${ownPrefix}`, { deny: [ownPrefix] }, true, false],
      [
        `beside a script-only list, deny ${ownPrefix}`,
        { scriptOnly: ['GetClass'], deny: [ownPrefix] },
        true,
        false,
      ],
      [
        `exact allow ${alias} beats deny ${ownPrefix}`,
        { deny: [ownPrefix], allow: [alias] },
        // The allowlist closes the base by default.
        false,
        true,
      ],
      ['deny *', { deny: ['*'] }, false, false],
      [`an allowlist naming neither`, { allow: ['GetClass'] }, false, false],
      [
        `beside a script-only list, deny ${prefix}`,
        { scriptOnly: ['GetClass'], deny: [prefix] },
        true,
        true,
      ],
      [
        'beside a script-only list, deny *',
        { scriptOnly: ['GetClass'], deny: ['*'] },
        true,
        true,
      ],
      [
        `beside a script-only list, script-only ${prefix}`,
        { scriptOnly: [prefix] },
        true,
        true,
      ],
      [
        `beside a script-only list, exact deny ${base}`,
        { scriptOnly: ['GetClass'], deny: [base] },
        false,
        false,
      ],
      [
        `beside a script-only list, exact deny ${alias}`,
        { scriptOnly: ['GetClass'], deny: [alias] },
        true,
        false,
      ],
      [
        'beside a script-only list, a stated default-action deny',
        { scriptOnly: ['GetClass'], defaultAction: 'deny' },
        false,
        false,
      ],
      [
        `beside a script-only list, a stated default-action deny, allow ${alias}`,
        { scriptOnly: ['GetClass'], defaultAction: 'deny', allow: [alias] },
        false,
        true,
      ],
    ];
    for (const [name, lists, baseOpen, aliasOpen] of CASES) {
      it(name, () => {
        const access = accessOf(lists);
        assert.equal(open(access, base), baseOpen, base);
        assert.equal(open(access, alias), aliasOpen, alias);
      });
    }

    // An allow entry is an exact name: `allow: ${ownPrefix}` under
    // `deny: ${base}` opens nothing — it is refused before any verdict, so
    // only an exact `allow: ${alias}` opens the plural while the base is closed.
    it(`allow ${ownPrefix} under deny ${base} is refused: allow names exactly`, () => {
      assert.throws(
        () => accessOf({ deny: [base], allow: [ownPrefix] }),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words ===
            `Invalid allow entry "${ownPrefix}": allow entries require an exact tool or action name`,
      );
    });

    it(`script-only ${alias} is refused as script-only ${base} is`, () => {
      for (const name of [base, alias]) {
        assert.throws(
          () => parseScriptOnlyEntry(name, 'scriptOnlyActions'),
          (error: unknown) =>
            error instanceof Error &&
            error.message ===
              `Invalid scriptOnlyActions entry "${name}": the script-run tools start scripts; hide them with a deny entry`,
        );
      }
    });

    it(`--script-only-actions=${alias} stops the start, naming --deny-actions`, () => {
      assert.throws(
        () =>
          readAccessRestrictions([`--script-only-actions=${alias}`], {}, null),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words.includes('--script-only-actions') &&
          error.words.includes('hide them with --deny-actions'),
      );
    });

    describe("under tiny's model ceiling", () => {
      it('the ceiling carries both', () => {
        assert.equal(SCRIPT_MODEL_CEILING.has(base), true);
        assert.equal(SCRIPT_MODEL_CEILING.has(alias), true);
      });

      it('every list gives the verdict it gives without the ceiling', () => {
        const LISTS: readonly Lists[] = [
          {},
          ...[[base], [alias], [ownPrefix], [prefix], ['*']].flatMap((deny) => [
            { deny },
            { deny, scriptOnly: ['GetClass'] },
            { deny, allow: [alias] },
          ]),
          { allow: ['GetClass'] },
          { allow: [base] },
          { defaultAction: 'deny' },
          { defaultAction: 'deny', scriptOnly: ['GetClass'] },
        ];
        for (const lists of LISTS) {
          const whole = accessOf(lists);
          const ceiled = accessOf({
            ...lists,
            modelCeiling: SCRIPT_MODEL_CEILING,
          });
          for (const name of [base, alias]) {
            assert.equal(
              open(ceiled, name),
              open(whole, name),
              `${JSON.stringify(lists)}: ${name}`,
            );
          }
        }
      });

      it(`a ceiling naming ${base} alone keeps ${alias} with it`, () => {
        const access = accessOf({ modelCeiling: new Set([base]) });
        assert.equal(open(access, alias), true);
      });

      it(`an embedder's ceiling naming ${base}: deny ${alias} removes it alone`, () => {
        for (const deny of [[alias], [ownPrefix]]) {
          const access = accessOf({ deny, modelCeiling: new Set([base]) });
          assert.equal(open(access, base), true, `${deny}: ${base}`);
          assert.equal(open(access, alias), false, `${deny}: ${alias}`);
        }
      });
    });
  });
}
