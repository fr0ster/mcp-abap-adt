/**
 * Plan step 10.4: a tool's description is assembled — its purpose (the
 * function, the main part), then the facts of what it gives back, then its
 * notes — and every purpose and every fact keeps to the rules of
 * `descriptionRules.ts`. Every tool every binary serves — the full, the
 * read-only and the compact sets, on every transport — is assembled.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  longRunning,
  pairsPurpose,
  partsOfDescription,
  purpose,
  toolDescription,
  withArticle,
} from '../../../lib/description';
import { withTypeCodes } from '../../../lib/description/purpose';
import { startsScriptRun } from '../../../lib/scriptRuns/tools';
import { LEVEL_SENTENCES, levelWords } from '../../../lib/strategies/detail';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  type Listing,
  listBinaries,
  SERVED_STARTS,
} from '../../helpers/servedTools';
import {
  BATCH_RULE_TOOL,
  compactFaults,
  detailFaults,
  ENUM_WORD_EXEMPTIONS,
  FORM_MARKERS,
  noteFaults,
  PURPOSE_LIMIT,
  parameterTypeFaults,
  purposeFaults,
  TAGS,
  typeEnumsOf,
  WHAT_COMES_BACK,
} from './descriptionRules';

/** The `object_type` values a listed schema offers at its top level. */
function objectTypesOf(inputSchema: unknown): string[] {
  const field = memberOf(memberOf(inputSchema, 'properties'), 'object_type');
  const values = memberOf(field, 'enum');
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : [];
}

/** A compact fault list without the words of what comes back: compact may say them. */
function withoutComesBack(faults: readonly string[]): string[] {
  return faults.filter(
    (fault) => !WHAT_COMES_BACK.some((word) => fault === `says "${word}"`),
  );
}

/** Every parameter text of a listed schema, with where it sits. */
function parameterTextsOf(
  value: unknown,
  at: string,
  into: Array<readonly [string, string]>,
): void {
  if (typeof value !== 'object' || value === null) return;
  for (const key of Object.keys(value)) {
    const member: unknown = Reflect.get(value, key);
    if (key === 'description' && typeof member === 'string') {
      into.push([at, member]);
    } else parameterTextsOf(member, `${at}.${key}`, into);
  }
}

/** A member of a listed schema (outside the type system), or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

describe('the type codes beside the objects', () => {
  it('writes the ADT object type after the first naming of each object', () => {
    assert.equal(
      withTypeCodes('Reads the source code of a RAP behavior definition.'),
      'Reads the source code of a RAP behavior definition (BDEF).',
    );
    assert.equal(
      withTypeCodes(
        'Reads an ABAP class, program, function module or CDS view, or another class.',
      ),
      'Reads an ABAP class (CLAS), program (PROG), function module (FUGR) or CDS view (DDLS), or another class.',
    );
    // The longest noun wins: a table type is no table, a behavior
    // implementation class no class.
    assert.equal(
      withTypeCodes(
        'Creates a table type for a behavior implementation class.',
      ),
      'Creates a table type (TTYP) for a behavior implementation class (CLAS).',
    );
    // A plural is the object too.
    assert.equal(
      withTypeCodes('Reads the classes of packages.'),
      'Reads the classes (CLAS) of packages (DEVC).',
    );
  });

  it('leaves alone what only sounds like an object', () => {
    for (const text of [
      'Reads the local test classes of nothing.',
      'Updates its data class and delivery class.',
      'Reads a value table.',
      "Reads a repository object's structure.",
      'Reads a profiler trace view.',
      "Reads a class's local types.",
      'Reads a classic thing.',
    ]) {
      assert.equal(withTypeCodes(text), text);
    }
    // An OData service binding is a service binding: `data ` only as a word.
    assert.equal(
      withTypeCodes('Deletes an OData service binding.'),
      'Deletes an OData service binding (SRVB).',
    );
  });

  it('every purpose minted carries its codes', () => {
    assert.equal(
      purpose('Deletes an ABAP data element.').text,
      'Deletes an ABAP data element (DTEL).',
    );
    assert.equal(
      pairsPurpose(['deletes a domain', 'deletes a package']).text,
      'Deletes a domain (DOMA), deletes a package (DEVC).',
    );
  });
});

describe('the purpose rules', () => {
  it('takes one sentence of the function, in domain words', () => {
    assert.deepStrictEqual(
      purposeFaults('Reads the objects a package holds, with their types.'),
      [],
    );
  });

  it(`refuses a purpose longer than ${PURPOSE_LIMIT} characters`, () => {
    const long = `${'a'.repeat(PURPOSE_LIMIT)}.`;
    assert.ok(purposeFaults(long).some((fault) => fault.startsWith('longer')));
    assert.deepStrictEqual(
      purposeFaults(`${'a'.repeat(PURPOSE_LIMIT - 1)}.`),
      [],
    );
  });

  it('refuses two sentences, and one without its full stop', () => {
    assert.ok(
      purposeFaults('Reads a class. Writes it too.').includes(
        'holds more than one sentence',
      ),
    );
    assert.ok(
      purposeFaults('Reads a class').includes('does not end with a full stop'),
    );
    assert.ok(
      purposeFaults('Reads a class.\tWrites it too.').includes(
        'holds more than one sentence',
      ),
    );
  });

  for (const marker of FORM_MARKERS) {
    it(`refuses the marker "${marker}" in a purpose`, () => {
      const text = `Reads the ${marker} of a class.`;
      assert.ok(purposeFaults(text).includes(`says "${marker}"`), text);
    });
  }

  it('refuses ".." and a line break inside the sentence', () => {
    assert.ok(purposeFaults('Reads a class.. fast.').includes('holds ".."'));
    assert.ok(purposeFaults('Reads a\nclass.').includes('holds a line break'));
  });

  it('matches a word marker on word boundaries only', () => {
    assert.deepStrictEqual(
      purposeFaults('Reads the arrows and the entryway.'),
      [],
    );
  });
});

describe('the compact rules', () => {
  const TYPES = ['CLASS', 'FUNCTION_GROUP', 'PACKAGE', 'STRUCTURE'];

  it('refuses an object_type value said as a word, a word run read for its underscores', () => {
    assert.deepStrictEqual(
      compactFaults('HandlerCreate', 'Creates a class or a program.', TYPES),
      ['names the type CLASS as a word'],
    );
    assert.deepStrictEqual(
      compactFaults('HandlerCreate', 'Creates a function group.', TYPES),
      ['names the type FUNCTION_GROUP as a word'],
    );
    // A word inside another is no match: classes, subpackage.
    assert.deepStrictEqual(
      compactFaults('HandlerCreate', 'Creates classes in a subpackage.', TYPES),
      [],
    );
  });

  it("passes a tool's exempt word, and that word only", () => {
    assert.deepStrictEqual(ENUM_WORD_EXEMPTIONS, {
      HandlerUpdatePartial: ['INCLUDE'],
    });
    assert.deepStrictEqual(
      compactFaults(
        'HandlerGet',
        "Reads a repository object's structure.",
        TYPES,
      ),
      ['names the type STRUCTURE as a word'],
    );
    assert.deepStrictEqual(
      compactFaults('HandlerCreate', 'Creates a structure.', TYPES),
      ['names the type STRUCTURE as a word'],
    );
  });

  it('refuses "every X but Y" and "any X but Y"', () => {
    assert.equal(
      compactFaults('HandlerFeed', 'Reads every feed but the dumps.', [])
        .length,
      1,
    );
    assert.equal(
      compactFaults('HandlerFeed', 'When object_type is any value but X.', [])
        .length,
      1,
    );
    assert.deepStrictEqual(
      compactFaults('HandlerFeed', 'Reads every feed of the system.', []),
      [],
    );
  });

  it(`states the batch rule in ${BATCH_RULE_TOOL} alone`, () => {
    const rule = 'In batch mode a call that cannot be recorded is refused.';
    assert.deepStrictEqual(compactFaults(BATCH_RULE_TOOL, rule, []), []);
    assert.deepStrictEqual(compactFaults('HandlerGet', rule, []), [
      'states the batch rule ("batch mode")',
    ]);
    assert.deepStrictEqual(
      compactFaults('HandlerGet', 'Recordable: a call is numbered.', []),
      ['states the batch rule ("recordable")'],
    );
  });

  it('refuses a parameter text listing types, listing codes, or giving an example of a type', () => {
    const TYPES = [new Set(['CLASS', 'PROGRAM', 'INTERFACE'])];
    assert.deepStrictEqual(
      parameterTypeFaults('Required for CLASS and PROGRAM.', TYPES),
      ['lists the types CLASS, PROGRAM: "Required for CLASS and PROGRAM."'],
    );
    assert.deepStrictEqual(
      parameterTypeFaults('Codes of the scope, CLAS/OC or PROG/P.', TYPES),
      [
        'lists the type codes CLAS/OC, PROG/P: "Codes of the scope, CLAS/OC or PROG/P."',
      ],
    );
    assert.deepStrictEqual(
      parameterTypeFaults('The code of the object (e.g. CLAS/OC).', TYPES),
      ['gives an example of a type: "The code of the object (e.g. CLAS/OC)."'],
    );
    assert.deepStrictEqual(
      parameterTypeFaults('A type such as INTERFACE.', TYPES),
      ['gives an example of a type: "A type such as INTERFACE."'],
    );
  });

  it('passes a fact of one value in each clause', () => {
    const TYPES = [new Set(['CLASS', 'PROGRAM'])];
    assert.deepStrictEqual(
      parameterTypeFaults(
        'For CLASS, the class name; for PROGRAM, the program. With PROG/PX, the group.',
        TYPES,
      ),
      [],
    );
    assert.deepStrictEqual(
      parameterTypeFaults('A name like the one listed.', TYPES),
      [],
    );
  });

  it('says what comes back in one sentence at most', () => {
    assert.deepStrictEqual(
      compactFaults('HandlerFeed', 'Reads the feeds. Each comes as a row.', []),
      [],
    );
    assert.deepStrictEqual(
      compactFaults(
        'HandlerFeed',
        'Reads the feeds as rows. Each row has fields.',
        [],
      ),
      ['says what comes back in 2 sentences'],
    );
  });
});

describe('the notes and the tags', () => {
  it('the long-running note says no word of form', () => {
    assert.deepStrictEqual(noteFaults(longRunning.text, 'long'), []);
  });

  it('the shared detail text names the levels and no other word of form', () => {
    assert.deepStrictEqual(
      detailFaults(levelWords(['terse', 'medium', 'full', 'raw'])),
      [],
    );
    assert.ok(detailFaults('"terse" rows as TSV.').length > 0);
  });

  it('a note saying a word of form is refused', () => {
    assert.ok(noteFaults('Returns a JSON array.', 'long').length > 0);
  });

  it('renders each tag as one of the tags', () => {
    for (const tag of ['read-only', 'low-level'] as const) {
      const text = toolDescription({
        tag,
        purpose: purpose('Reads a class.'),
      });
      assert.ok(
        TAGS.some((each) => text.startsWith(`${each} `)),
        text,
      );
    }
  });
});

describe('the description builder', () => {
  it('states the tag, the purpose, then the notes, and nothing else', () => {
    const text = toolDescription({
      tag: 'read-only',
      purpose: purpose('Reads the objects a package holds.'),
      notes: [longRunning],
    });
    assert.equal(
      text,
      `[read-only] Reads the objects a package (DEVC) holds. ${longRunning.text}`,
    );
    assert.equal(
      toolDescription({ purpose: purpose('Reads a class.') }),
      'Reads a class (CLAS).',
    );
    // A tag written into the purpose is refused there: it comes from the flag.
    assert.ok(purposeFaults('[read-only] Reads a class.').includes('says "["'));
  });

  it("states a compact tool's purpose by its action and object pairs", () => {
    assert.equal(
      toolDescription({
        purpose: pairsPurpose(
          ['class', 'include'].map((type) => `updates ${withArticle(type)}`),
          ', under its lock.',
        ),
      }),
      'Updates a class (CLAS), updates an include (PROG), under its lock.',
    );
    // The pairs are generated: the length rule counts them as one word.
    const many = pairsPurpose(
      Array.from({ length: 40 }, () => 'updates a class'),
    );
    assert.deepStrictEqual(purposeFaults(many.text, many.types), []);
    assert.ok(purposeFaults(many.text).length > 0);
  });

  it('keeps each part of an assembled description, by its text', () => {
    const parts = {
      purpose: purpose('Reads a class.'),
      notes: [longRunning],
    };
    const text = toolDescription(parts);
    assert.equal(partsOfDescription(text), parts);
    assert.equal(partsOfDescription('Written whole.'), undefined);
  });
});

/**
 * The verb a purpose opens with, by the action in the tool's name (owner):
 * `Get…` reads, `Update…` updates, `List…` lists — a read is never stated as
 * a write. A compact tool's action is the last action word of its name
 * (`HandlerBackgroundRunGet`), but where the name says otherwise.
 */
const VERBS: Readonly<Record<string, readonly string[]>> = {
  Get: ['Reads'],
  Read: ['Reads'],
  Write: ['Writes'],
  Update: ['Updates'],
  Create: ['Creates'],
  Delete: ['Deletes'],
  Activate: ['Activates'],
  Check: ['Checks'],
  Validate: ['Validates'],
  List: ['Lists'],
  Search: ['Searches', 'Finds'],
  Find: ['Finds', 'Searches'],
  Lock: ['Locks'],
  Unlock: ['Unlocks'],
  Run: ['Runs'],
  Add: ['Adds'],
  Remove: ['Removes'],
  Move: ['Moves'],
  Sort: ['Sorts'],
  Link: ['Links'],
  Unlink: ['Unlinks'],
  Pull: ['Pulls'],
  Push: ['Pushes'],
  Switch: ['Switches'],
  Open: ['Opens'],
  Close: ['Closes'],
  Logoff: ['Logs'],
  Discard: ['Discards'],
  Execute: ['Executes'],
  Set: ['Sets'],
  Wait: ['Waits'],
  Stop: ['Stops'],
  Start: ['Starts'],
  Step: ['Steps'],
  Terminate: ['Terminates'],
  Cancel: ['Cancels'],
  Analyze: ['Analyzes'],
  Take: ['Takes'],
  End: ['Ends'],
  Begin: ['Starts', 'Begins'],
  Describe: ['Describes'],
  Schedule: ['Schedules'],
};

/** The compact tools whose action is not their last action word. */
const ACTION_OF: Readonly<Record<string, string>> = {
  HandlerCheckRun: 'Check',
  // Runs several scripts: its action is Run, the plural its object's.
  HandlerScriptRuns: 'Run',
};

/** The tools whose name holds no action word: their purpose names the function. */
const NO_ACTION: readonly string[] = [
  'HandlerAbapGit',
  'HandlerBatch',
  'HandlerCdsUnitTestResult',
  'HandlerCdsUnitTestStatus',
  'HandlerDebugBatch',
  'HandlerDebugBreakpoints',
  'HandlerDebugMaintain',
  'HandlerDebugSession',
  'HandlerFeed',
  'DebugBatchAnswers',
  'HandlerProfileView',
  'HandlerRepository',
  'HandlerSession',
  'HandlerSystem',
  'HandlerTransport',
  'HandlerUnitTestResult',
  'HandlerUnitTestStatus',
  'HandlerVersionHistory',
  'MemorySnapshotDelta',
];

/** The action a tool's name states, or none. */
function actionOf(name: string): string | undefined {
  const own = ACTION_OF[name];
  if (own !== undefined) return own;
  const words = name.match(/[A-Z][a-z]*/g) ?? [];
  const actions = words.filter((word) => VERBS[word] !== undefined);
  return name.startsWith('Handler') ? actions[actions.length - 1] : actions[0];
}

describe("a purpose opens with the verb of the tool's own action", () => {
  it('reads the action of a name', () => {
    assert.equal(actionOf('GetClassVersionSource'), 'Get');
    assert.equal(actionOf('HandlerBackgroundRunGet'), 'Get');
    assert.equal(actionOf('HandlerCheckRun'), 'Check');
    assert.equal(actionOf('HandlerSystem'), undefined);
  });
});

describe('every served tool is assembled', () => {
  let standIn: AdtStandIn;
  const listings: Listing[] = [];
  let savedSystemType: string | undefined;

  before(async () => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
    savedSystemType = process.env.SAP_SYSTEM_TYPE;
    standIn = await adtStandIn();
    listings.push(...(await listBinaries(['onprem', 'cloud'], standIn)));
  });

  after(async () => {
    await standIn?.close();
    if (savedSystemType === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = savedSystemType;
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  it('reads every binary of the full, read-only, compact and tiny sets, each serving tools', () => {
    for (const { bin } of SERVED_STARTS) {
      for (const systemType of ['onprem', 'cloud'] as const) {
        const listing = listings.find(
          (each) => each.bin === bin && each.systemType === systemType,
        );
        assert.ok(
          listing !== undefined && listing.tools.length > 0,
          `${bin} on ${systemType}`,
        );
      }
    }
  });

  it("every tool's detail parameter holds the shared text over its levels, and no word of form but the level names", () => {
    const faults: string[] = [];
    for (const listing of listings) {
      for (const tool of listing.tools) {
        const detail = memberOf(
          memberOf(tool.inputSchema, 'properties'),
          'detail',
        );
        if (detail === undefined) continue;
        const levels = memberOf(detail, 'enum');
        const text = memberOf(detail, 'description');
        const offered = Array.isArray(levels)
          ? levels.filter(
              (level): level is keyof typeof LEVEL_SENTENCES =>
                typeof level === 'string' && level in LEVEL_SENTENCES,
            )
          : [];
        // A compact tool states it for the actions that take it:
        // `<actions>: <the shared text>`.
        const shared = levelWords(offered);
        // `<actions>: <shared>`, once or per group of actions: what is
        // left without the shared text is action names alone.
        const left =
          typeof text === 'string' && text.includes(shared)
            ? text.split(shared).join('')
            : undefined;
        const forActions =
          left !== undefined &&
          [...left].every(
            (character) =>
              (character >= 'a' && character <= 'z') ||
              character === '_' ||
              character === ',' ||
              character === ':' ||
              character === ' ',
          );
        if (text !== shared && !forActions) {
          faults.push(`${tool.name}: its detail text is not the shared one`);
        }
        for (const fault of detailFaults(String(text))) {
          faults.push(`${tool.name}: its detail text ${fault}`);
        }
      }
    }
    assert.deepStrictEqual([...new Set(faults)], []);
  });

  it('each served tool is assembled, and keeps the rules', () => {
    const faults: string[] = [];
    for (const listing of listings) {
      const compact = listing.bin.includes('compact');
      for (const tool of listing.tools) {
        const parts = partsOfDescription(tool.description ?? '');
        if (parts === undefined) {
          faults.push(`${tool.name}: written whole`);
          continue;
        }
        // The compact rules (owner, 2026-12-25): no type said as a word,
        // no "every X but Y", the batch rule in HandlerBatch alone, and the
        // words of what comes back allowed, in one sentence at most.
        if (compact) {
          for (const fault of compactFaults(
            tool.name,
            tool.description ?? '',
            objectTypesOf(tool.inputSchema),
          )) {
            faults.push(`${tool.name}: ${fault}`);
          }
        }
        // Types live in the schema (owner, 2026-12-25): no compact
        // parameter text lists types or codes, or gives an example of one.
        if (compact) {
          const enums = typeEnumsOf(tool.inputSchema);
          const texts: Array<readonly [string, string]> = [];
          parameterTextsOf(tool.inputSchema, tool.name, texts);
          for (const [where, text] of texts) {
            for (const fault of parameterTypeFaults(text, enums)) {
              faults.push(`${where}: ${fault}`);
            }
          }
        }
        const allowed = (each: string[]) =>
          compact ? withoutComesBack(each) : each;
        // Served exactly as assembled: nothing appended at registration.
        if (toolDescription(parts) !== tool.description) {
          faults.push(`${tool.name}: served text is not its assembled text`);
        }
        for (const fault of allowed(
          purposeFaults(parts.purpose.text, parts.purpose.types),
        )) {
          faults.push(`${tool.name}: its purpose ${fault}`);
        }
        const action = actionOf(tool.name);
        if (action === undefined) {
          if (!NO_ACTION.includes(tool.name)) {
            faults.push(`${tool.name}: its name states no action`);
          }
        } else {
          const first = parts.purpose.text.split(' ')[0] ?? '';
          if (!(VERBS[action] ?? []).includes(first)) {
            faults.push(
              `${tool.name}: its purpose opens with "${first}", its name's action is ${action}`,
            );
          }
        }
        for (const note of parts.notes ?? []) {
          const kind = note === longRunning ? 'long' : 'batch';
          for (const fault of allowed(noteFaults(note.text, kind))) {
            faults.push(`${tool.name}: its note ${fault}`);
          }
        }
        if (parts.tag !== undefined && !TAGS.includes(`[${parts.tag}]`)) {
          faults.push(`${tool.name}: its tag is none of the tags`);
        }
        // The library section is the one block exempt from these rules
        // (owner, 2026-12-15): it is generated from the library scripts'
        // typed headers — URIs, args with their types and enums — so it
        // says words of form by nature, and a model reads the tool list
        // always, the catalog only when told. Nothing hand-written passes
        // through it: only `librarySection` mints one, only the run tools
        // carry it, and `librarySection.test.ts` holds it to the headers.
        if (parts.library !== undefined && !startsScriptRun(tool.name)) {
          faults.push(`${tool.name}: carries a library section`);
        }
      }
    }
    assert.deepStrictEqual([...new Set(faults)], []);
  });
});
