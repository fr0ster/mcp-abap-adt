/**
 * Core's operation prompts as the release served them (spec §3: core's
 * fixtures do not change; review 3, I1).
 *
 * - `tests/fixtures/tools/release-core-prompts.json` holds the operation
 *   prompts of core's stdio and Streamable HTTP listings of v26.5.14, copied
 *   unchanged from `git show v26.5.14:tests/fixtures/tools/listed-prompts.json`.
 *   Every core line of `listed-prompts.json` equals its release line byte for
 *   byte once the additions made since are taken out — a closed list: the
 *   types `ADDED_TYPES` (their names and their tools) and the `unit_test`
 *   prompt on `--set ro`. Anything else, an order above all, is a difference.
 * - Core's order is its own (`CORE_ORDER`): every core operation prompt
 *   completes its types in that order, and the served rows of a core listing
 *   do not move when a compact tool's members do.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import {
  activatePrompt,
  checkPrompt,
  createPrompt,
  deletePrompt,
  getPrompt,
  servedRows,
} from '../../../lib/prompts/objectPrompts';
import {
  COMPACT_ROWS,
  CORE_ORDER,
  FULL_ROWS,
  type PromptObjectType,
} from '../../../lib/prompts/objectRows';
import type {
  AbapPrompt,
  ObjectOperation,
  PromptSource,
} from '../../../lib/prompts/types';
import { updatePrompt } from '../../../lib/prompts/updatePrompt';
import type { AbapSystemKind } from '../../../lib/systemKind';
import { fullToolSet } from '../../../lib/toolSet';
import { completionOf, promptOf } from '../../helpers/promptCalls';
import { promptSourceFor } from '../../helpers/promptSources';
import { repositoryRoot } from '../../helpers/repoRoot';

const FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
);

/** A recorded prompt: its listing, completions and the tools it names. */
interface RecordedValue {
  readonly prompt: {
    readonly name: string;
    readonly description: string;
    readonly arguments: readonly {
      readonly name: string;
      readonly description: string;
      readonly required: boolean;
    }[];
  };
  readonly completions: Readonly<Record<string, readonly string[]>>;
  readonly tools: readonly string[];
}

/** A recorded file: the prompts, each with the listings serving one value. */
interface Recorded {
  readonly listings: Readonly<Record<string, readonly string[]>>;
  readonly prompts: Readonly<
    Record<
      string,
      readonly {
        readonly listedBy: readonly string[];
        readonly value: RecordedValue;
      }[]
    >
  >;
}

function read(name: string): Recorded {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
}

const release = read('release-core-prompts.json');
const current = read('listed-prompts.json');

/** The types core serves since the release, the only additions allowed. */
const ADDED_TYPES: readonly PromptObjectType[] = [
  'ADOBE_FORM',
  'ENHANCEMENT_IMPLEMENTATION',
  'ENHANCEMENT_SPOT',
];
const ADDED_NAMES = new Set(ADDED_TYPES.map((type) => type.toLowerCase()));
/** The tools of the added types, in every operation. */
const ADDED_TOOLS = new Set(
  Object.values(FULL_ROWS).flatMap((rows) =>
    ADDED_TYPES.flatMap((type) => rows[type]?.tool ?? []),
  ),
);
const TYPE_WORDS = "The object's type: ";

/** `value` with the added types and their tools taken out. */
function withoutAdditions(value: RecordedValue): RecordedValue {
  return {
    prompt: {
      ...value.prompt,
      arguments: value.prompt.arguments.map((argument) =>
        argument.name === 'object_type' &&
        argument.description.startsWith(TYPE_WORDS) &&
        argument.description.endsWith('.')
          ? {
              ...argument,
              description: `${TYPE_WORDS}${argument.description
                .slice(TYPE_WORDS.length, -1)
                .split(', ')
                .filter((type) => !ADDED_NAMES.has(type))
                .join(', ')}.`,
            }
          : argument,
      ),
    },
    completions: Object.fromEntries(
      Object.entries(value.completions).map(([name, values]) => [
        name,
        name === 'object_type'
          ? values.filter((type) => !ADDED_NAMES.has(type))
          : values,
      ]),
    ),
    tools: value.tools.filter((tool) => !ADDED_TOOLS.has(tool)),
  };
}

/** The current listing a release listing became: the full profile, its set. */
function currentListing(listing: string): string {
  const readOnly = listing.endsWith('-ro');
  const binary = readOnly ? listing.slice(0, -'-ro'.length) : listing;
  return `${binary} --set ${readOnly ? 'ro' : 'rw'} --profile full`;
}

function recordedValue(
  recorded: Recorded,
  name: string,
  listing: string,
): RecordedValue | undefined {
  return recorded.prompts[name]?.find((entry) =>
    entry.listedBy.includes(listing),
  )?.value;
}

describe("core's operation prompts equal the release's (review 3, I1)", () => {
  const listings = Object.keys(release.listings);

  it('the release fixture holds every core listing of stdio and Streamable HTTP', () => {
    assert.equal(listings.length, 16);
    for (const listing of listings) {
      assert.ok(
        current.listings[currentListing(listing)] !== undefined,
        `${listing} has no current listing`,
      );
    }
  });

  for (const listing of listings) {
    it(`${listing}: every prompt is the release's, byte for byte, but for the additions`, () => {
      const now = currentListing(listing);
      const listedNow = (current.listings[now] ?? []).filter(
        (name) => release.prompts[name] !== undefined,
      );
      // The unit_test prompt is served on ro since the release (a read),
      // where an object prompt is served at all (not on legacy).
      const released = release.listings[listing] ?? [];
      const expected =
        now.includes('--set ro') && released.includes('get')
          ? [...released, 'unit_test']
          : released;
      assert.deepEqual(
        [...listedNow].sort(),
        [...expected].sort(),
        'the prompts listed',
      );
      for (const name of released) {
        const was = recordedValue(release, name, listing);
        const is = recordedValue(current, name, now);
        assert.ok(was !== undefined && is !== undefined, name);
        assert.equal(
          JSON.stringify(withoutAdditions(is)),
          JSON.stringify(was),
          `${name} on ${now}`,
        );
      }
    });
  }
});

const OPERATIONS: readonly ObjectOperation[] = [
  'create',
  'get',
  'update',
  'delete',
  'activate',
  'check',
];

/** Core's prompt of each operation. */
const PROMPTS: Readonly<
  Record<ObjectOperation, (source: PromptSource) => AbapPrompt | undefined>
> = {
  create: createPrompt,
  get: getPrompt,
  update: updatePrompt,
  delete: deletePrompt,
  activate: activatePrompt,
  check: checkPrompt,
};

function coreSource(kind: AbapSystemKind | undefined): PromptSource {
  return promptSourceFor(fullToolSet, kind, {
    transport: 'stdio',
    backgroundRuns: true,
  });
}

describe("core's order is its own (CORE_ORDER)", () => {
  const kinds: readonly (AbapSystemKind | undefined)[] = [
    'onprem',
    'cloud',
    undefined,
  ];
  for (const kind of kinds) {
    for (const operation of OPERATIONS) {
      it(`${operation} on ${kind ?? 'no kind'} completes in core's order`, async () => {
        const completed = await completionOf(
          promptOf(PROMPTS[operation], coreSource(kind)),
          'object_type',
        );
        const order = CORE_ORDER[operation].map((type) => type.toLowerCase());
        assert.deepEqual(
          completed,
          order.filter((type) => completed.includes(type)),
        );
        assert.ok(completed.includes('class'));
      });
    }
  }

  it('every type of FULL_ROWS is in its operation’s CORE_ORDER', () => {
    for (const operation of OPERATIONS) {
      const order = CORE_ORDER[operation];
      for (const type of Object.keys(FULL_ROWS[operation])) {
        assert.ok(
          order.some((ordered) => ordered === type),
          `${operation} ${type}`,
        );
      }
    }
  });

  it("a core listing's rows do not move when a compact tool's members do", () => {
    const source = coreSource('onprem');
    const reordered = {
      ...COMPACT_ROWS.update,
      members: [...COMPACT_ROWS.update.members].reverse(),
    };
    const types = (rows: readonly { readonly type: string }[]) =>
      rows.map((row) => row.type);
    const served = types(
      servedRows(
        source,
        FULL_ROWS.update,
        COMPACT_ROWS.update,
        CORE_ORDER.update,
      ),
    );
    assert.deepEqual(
      types(servedRows(source, FULL_ROWS.update, reordered, CORE_ORDER.update)),
      served,
    );
    assert.deepEqual(
      served,
      CORE_ORDER.update.filter((type) => served.includes(type)),
    );
  });
});
