/**
 * The use cases of the user's own work, the group `tiny`: classes of tasks
 * of somebody who keeps on the server a script, a prompt, a guide or a tool
 * profile of their own. They make no profile: the tools they call are those
 * every profile holds (`checkOwnWork`), so they are listed under each.
 *
 * The text of each writing call is the example its prompt shows, in the
 * tools of its family; a second example calls the resource tools alone, for
 * a server that serves no script the calls of the first (`legacy`). The words
 * on a format are lib's, those a refused write is answered with. A `profile`
 * is in no example here: the prompt adds the one in use, which only a server
 * knows.
 */
import {
  GUIDE_FORMAT_WORDS,
  PROFILE_FORMAT_WORDS,
  PROMPT_FORMAT_WORDS,
} from '@mcp-abap-adt/lib/embeddable';
import type {
  ByFamily,
  DescribedArgument,
  OwnExample,
  UseCase,
  UseCaseCall,
} from './types.js';

/** What is asked for, and the stored one where it is a change. */
function argumentsOf(
  request: string,
  what: string,
): readonly DescribedArgument[] {
  return [
    { name: 'request', description: request, required: true },
    {
      name: 'uri',
      description: `The URI of the stored ${what} to change. Not given, a new one is written.`,
      required: false,
    },
  ];
}

type Family = 'core' | 'compact';

/** `of` for each family of tools. */
const each = <T>(of: (family: Family) => T): ByFamily<T> => ({
  core: of('core'),
  compact: of('compact'),
});

/** What is done with the resources. */
type StoreAction = 'read' | 'write' | 'list' | 'discard';

const CORE_STORE: Readonly<Record<StoreAction, string>> = {
  read: 'ReadResource',
  write: 'WriteResource',
  list: 'ListResources',
  discard: 'DiscardResource',
};

/** The resource tool doing `action` in `family`'s words: core's tool, compact's `HandlerResource` action. */
const store = (family: Family, action: StoreAction): string =>
  family === 'core' ? CORE_STORE[action] : `HandlerResource ${action}`;

/** The same, as text names a tool: in backticks. */
const storeNamed = (family: Family, action: StoreAction): string =>
  family === 'core'
    ? `\`${CORE_STORE[action]}\``
    : `\`HandlerResource\` \`${action}\``;

/** The call doing `action` with `args` in `family`. */
const storeCall = (
  family: Family,
  action: StoreAction,
  args: UseCaseCall['args'],
): UseCaseCall =>
  family === 'core'
    ? { tool: CORE_STORE[action], args }
    : { tool: 'HandlerResource', args: { action, ...args } };

/** A use of the resource tool doing `action` in `family`. */
const storeUse = (family: Family, action: StoreAction) =>
  family === 'core'
    ? { tool: CORE_STORE[action] }
    : { tool: 'HandlerResource', value: action };

/** A change: the old one read, and discarded for the new copy. */
const CHANGE: ByFamily<readonly UseCaseCall[]> = each((family) => [
  storeCall(family, 'read', { uri: '<uri of the stored one>' }),
  storeCall(family, 'discard', { uri: '<uri of the stored one>' }),
]);

const otherOf = (family: Family): Family =>
  family === 'core' ? 'compact' : 'core';

/** What is left alone where the name must be free first: a discarded one could not be written again. */
const keepName = (family: Family): string =>
  `Its name stays taken as long as the old one is stored. One whose \`tools\` is \`${otherOf(family)}\` this server cannot write: leave it as it is and tell the user. For any other, to keep the name, keep its text, discard it with ${storeNamed(family, 'discard')} and write the new one.`;

/** What becomes of the prompt that names the changed `what`; `by`: what it names it by. */
const namedBy = (family: Family, what: string, by: string): string =>
  `Where a stored prompt names the ${what}, the discard is refused and says which. Read that prompt first. One whose \`tools\` is \`${otherOf(family)}\` this server cannot write again: leave it and the old ${what} stored, and tell the user. For any other, keep its text, discard it, as it keeps its name taken, write it again with ${by}, and discard the old ${what} last.`;

const neverInPlace = (family: Family, what: string): string =>
  `A stored ${what} is never updated in place. To change the one at \`uri\`, read it with ${storeNamed(family, 'read')}`;

/**
 * A script of `body` over the list `args.<list>`: its lanes work side by side,
 * as many as the run's calls in flight, each on a session key of its own.
 */
const inLanes = (list: string, body: string): string => `
const waiting = [...args.${list}];
const found = [];
// One lane per call in flight, each on a session key of its own.
const lane = async (session) => {
  while (waiting.length > 0) {
    const one = waiting.shift();
${body}
  }
};
const lanes = Math.min(mcp.parallelCalls, waiting.length);
await Promise.all(Array.from({ length: lanes }, (_, n) => lane(n)));
return { found };
`;

const SCRIPT_OF_USERS = `/**
 * @script object-users
 * @description Who uses each of the objects given: a stored list per object.
 * @input {"type": "object", "properties": {"objects": {"type": "array", "items": {"type": "object"}, "description": "The objects, each with object_type and object_name."}}, "required": ["objects"]}
 * @output {"type": "object", "description": "found: each object with its number of users and the URI of their list."}
 */${inLanes(
   'objects',
   `    // At detail full the answer is data; by default it is a short text.
    const answer = await mcp.call(
      'GetWhereUsed',
      { ...one, detail: 'full' },
      { session },
    );
    if (answer.isError) throw new Error(answer.content[0].text);
    const [query] = answer.structuredContent.answer.data.queries;
    const users = query.items
      .filter(({ role }) => role === 'result')
      .map(({ object_type, object_name }) => ({ object_type, object_name }));
    const stored = await mcp.call(
      'WriteResource',
      {
        kind: 'transfer',
        description: 'Users of ' + one.object_name,
        text: JSON.stringify(users),
      },
      { session },
    );
    if (stored.isError) throw new Error(stored.content[0].text);
    const { uri } = JSON.parse(stored.content[0].text);
    found.push({ object: one.object_name, users: users.length, uri });`,
 )}`;

/** The script of a server whose scripts reach no where-used: it calls the store alone (core's words; compact's: `SCRIPTS`). */
const SCRIPT_OF_TEXTS = `/**
 * @script stored-texts
 * @description Which stored texts are about each of the words given.
 * @input {"type": "object", "properties": {"words": {"type": "array", "items": {"type": "string"}, "description": "The words to look for."}}, "required": ["words"]}
 * @output {"type": "object", "description": "found: each word with the URIs of its texts."}
 */${inLanes(
   'words',
   `    const answer = await mcp.call('ListResources', { query: one }, { session });
    if (answer.isError) throw new Error(answer.content[0].text);
    const { resources } = JSON.parse(answer.content[0].text);
    found.push({ word: one, uris: resources.map(({ uri }) => uri) });`,
 )}`;

/** The tools of one family an example calls, as its text names them. */
interface Names {
  readonly users: string;
  readonly source: string;
  readonly uses: OwnExample['uses'];
}

const CHANGE_CALLS: ByFamily<Names> = {
  core: {
    users: 'GetWhereUsed',
    source: 'GetClass',
    uses: [{ tool: 'GetWhereUsed' }, { tool: 'GetClass' }],
  },
  compact: {
    users: 'HandlerSearch (where_used)',
    source: 'HandlerRead',
    uses: [
      { tool: 'HandlerSearch', value: 'where_used' },
      { tool: 'HandlerRead', value: 'CLASS' },
    ],
  },
};

const STORE_CALLS: ByFamily<OwnExample['uses']> = each((family) => [
  storeUse(family, 'list'),
  storeUse(family, 'read'),
]);

const SCRIPTS: ByFamily<readonly OwnExample[]> = each((family) => [
  {
    text:
      family === 'core'
        ? SCRIPT_OF_USERS
        : SCRIPT_OF_USERS.replace(
            "'GetWhereUsed',\n      { ...one,",
            "'HandlerSearch',\n      { action: 'where_used', ...one,",
          ).replace(
            "'WriteResource',\n      {\n        kind:",
            "'HandlerResource',\n      {\n        action: 'write',\n        kind:",
          ),
    uses: [...CHANGE_CALLS[family].uses.slice(0, 1), storeUse(family, 'write')],
  },
  {
    text:
      family === 'core'
        ? SCRIPT_OF_TEXTS
        : SCRIPT_OF_TEXTS.replace(
            "mcp.call('ListResources', { query: one }",
            "mcp.call('HandlerResource', { action: 'list', query: one }",
          ),
    uses: STORE_CALLS[family].slice(0, 1),
  },
]);

const PROMPTS: ByFamily<readonly OwnExample[]> = each((family) => {
  const { users, source, uses } = CHANGE_CALLS[family];
  return [
    {
      text: `---
name: class-change
description: Who is affected by a change of a class.
tools: ${family}
arguments:
  - name: class
    description: The class to be changed.
    required: true
---
Find the users of the class with ${users} and read the code of each with ${source}; where you are not shown these tools, let a script call them. Say which of them the change breaks, and why.
`,
      uses,
    },
    {
      text: `---
name: what-is-known
description: What the stored texts say of a subject.
tools: ${family}
arguments:
  - name: subject
    description: What is asked about.
    required: true
---
Find the stored texts on the subject with ${store(family, 'list')} and read each with ${store(family, 'read')}. Say what is known, where it stands, and what no text says.
`,
      uses: STORE_CALLS[family],
    },
  ];
});

const GUIDES: ByFamily<readonly OwnExample[]> = each((family) => {
  const { users, source, uses } = CHANGE_CALLS[family];
  return [
    {
      text: `---
name: class-change
description: How a change of a class is examined here. Read it before a public method is changed.
---
1. Find the users of the class with ${users}.
2. Read the code of each with ${source}, and look for the parameters that change.
3. Name the users the change breaks, the ones outside the package first.
`,
      uses,
    },
    {
      text: `---
name: what-is-known
description: How stored texts are used here. Read it before something is examined anew.
---
1. Find the texts on the subject with ${store(family, 'list')}, by one word at a time.
2. Read each that fits with ${store(family, 'read')}, and note from when it is.
3. Examine only what no text answers, and store what was found.
`,
      uses: STORE_CALLS[family],
    },
  ];
});

/** A profile that shows `allow`, each entry a tool or `Tool.value`. */
const profileOf = (
  family: Family,
  [name, purpose]: readonly [string, string],
  allow: readonly string[],
): OwnExample => ({
  text: `name: ${name}
purpose: ${purpose}
tools: ${family}
allow-actions:
${allow.map((entry) => `  - ${entry}\n`).join('')}`,
  uses: allow.map((entry) => {
    const [tool = entry, value] = entry.split('.');
    return value === undefined ? { tool } : { tool, value };
  }),
});

const REVIEW = [
  'class-review',
  'Find who uses a class and read the code that does.',
] as const;

const PROFILES: ByFamily<readonly OwnExample[]> = each((family) => [
  profileOf(
    family,
    REVIEW,
    family === 'core'
      ? [
          'SearchObject',
          'GetWhereUsed',
          'GetClass',
          'ReadResource',
          'RunScript',
        ]
      : [
          'HandlerSearch.search_object',
          'HandlerSearch.where_used',
          'HandlerRead.CLASS',
          'HandlerResource.read',
          'HandlerScript.run',
        ],
  ),
  profileOf(
    family,
    ['stored-texts', 'Find and read what is stored on this server.'],
    family === 'core'
      ? ['ListResources', 'ReadResource']
      : ['HandlerResource.list', 'HandlerResource.read'],
  ),
]);

/**
 * The call that writes the first of `examples` in `family`, with the
 * argument its text goes into: core's WriteScript for a script, compact's
 * `HandlerResource` `write` for every kind.
 */
const writing = (
  family: Family,
  kind: 'prompt' | 'guide' | 'profile' | 'script',
  [example]: readonly OwnExample[],
): UseCaseCall => {
  const text = example?.text ?? '';
  return family === 'core' && kind === 'script'
    ? { tool: 'WriteScript', args: { script: text } }
    : storeCall(family, 'write', { kind, text });
};

const ONLY_WRITE_RESOURCE = {
  core: ['WriteResource'],
  compact: ['HandlerResource.write'],
} as const;

export const OWN_USE_CASES: readonly UseCase[] = [
  {
    name: 'write-script',
    title: 'Write a script',
    group: 'tiny',
    task: 'Write a script for work that is done again and again, or over many objects, and store it to be run again; or change a stored one.',
    arguments: argumentsOf(
      'What the script is for, in your own words: the work it does and what it answers.',
      'script',
    ),
    own: {
      kind: 'script',
      format:
        'A script is the body of an async JavaScript function: it calls the tools with `mcp.call(tool, args)`, takes its input from `args` and returns its answer. It does a class of tasks, not one: what changes from one to the next comes in `args`. Independent calls run in parallel, as many as `mcp.parallelCalls`, each lane on a session key of its own (`{ session: n }`). It answers `{ summary, data }`: the summary is what the model reads first. A result above the size limit of the server comes back as its summary and session resources (`data_stored`); store a resource yourself only for what another script reads next. A comment at its top states its interface, which the list of resources shows: @script, @description, and @input and @output as JSON schemas.',
      change: each(
        (family) =>
          `${neverInPlace(family, 'script')} and write the changed text as a new copy; it has a URI of its own. The name after \`@script\` stays taken as long as the old one is stored: to keep the name, keep its text, discard it with ${storeNamed(family, 'discard')} and write the new one.`,
      ),
      examples: SCRIPTS,
    },
    onlyWith: { core: ['WriteScript'], compact: ['HandlerResource.write'] },
    core: [
      writing('core', 'script', SCRIPTS.core),
      {
        tool: 'RunScript',
        args: {
          script_uri: '<uri from the write>',
          args: {
            objects: [{ object_type: 'class', object_name: 'ZCL_DEMO' }],
          },
        },
      },
      ...CHANGE.core,
    ],
    compact: [
      writing('compact', 'script', SCRIPTS.compact),
      {
        tool: 'HandlerScript',
        args: {
          action: 'run',
          runs: [
            {
              script_uri: '<uri from the write>',
              args: {
                objects: [{ object_type: 'class', object_name: 'ZCL_DEMO' }],
              },
            },
          ],
        },
      },
      ...CHANGE.compact,
    ],
  },
  {
    name: 'write-prompt',
    title: 'Write a prompt',
    group: 'tiny',
    task: 'Write a prompt for a request that is made again and again, or change a stored one: it is listed by its name and gives the goal with the values of each time.',
    arguments: argumentsOf(
      'What the prompt is for, in your own words: the goal, and what changes from one time to the next.',
      'prompt',
    ),
    own: {
      kind: 'prompt',
      format: `${PROMPT_FORMAT_WORDS} The text states the goal, and what a good answer says. A guide or a profile it names is stored before it, in the same scope.`,
      change: each(
        (family) =>
          `${neverInPlace(family, 'prompt')} and write the changed text as a new copy. ${keepName(family)}`,
      ),
      examples: PROMPTS,
    },
    onlyWith: ONLY_WRITE_RESOURCE,
    core: [writing('core', 'prompt', PROMPTS.core), ...CHANGE.core],
    compact: [writing('compact', 'prompt', PROMPTS.compact), ...CHANGE.compact],
  },
  {
    name: 'write-guide',
    title: 'Write a guide',
    group: 'tiny',
    task: 'Write a guide on how a kind of work is done here, or change a stored one: it is found by its name and description, and read before the work.',
    arguments: argumentsOf(
      'What the guide is for, in your own words: the work, and what must be known to do it well.',
      'guide',
    ),
    own: {
      kind: 'guide',
      format: `${GUIDE_FORMAT_WORDS} The description says what the guide covers and when to read it: by these words it is found.`,
      change: each(
        (family) =>
          `${neverInPlace(family, 'guide')}, write the changed text as a new copy, then discard the old one with ${storeNamed(family, 'discard')}; the new copy has a URI of its own. ${namedBy(family, 'guide', 'the new URI')}`,
      ),
      examples: GUIDES,
    },
    onlyWith: ONLY_WRITE_RESOURCE,
    core: [writing('core', 'guide', GUIDES.core), ...CHANGE.core],
    compact: [writing('compact', 'guide', GUIDES.compact), ...CHANGE.compact],
  },
  {
    name: 'write-profile',
    title: 'Write a tool profile',
    group: 'tiny',
    task: 'Write a tool profile for one kind of work, or change a stored one: it states which tools are shown for it, and a script reaches the others all the same.',
    arguments: argumentsOf(
      'What the profile is for, in your own words: the work its tools are to do.',
      'profile',
    ),
    own: {
      kind: 'profile',
      format: PROFILE_FORMAT_WORDS,
      change: each(
        (family) =>
          `${neverInPlace(family, 'profile')} and write the changed text as a new copy. ${keepName(family)} ${namedBy(family, 'profile', 'the name of the new one, which is another then')}`,
      ),
      examples: PROFILES,
    },
    onlyWith: ONLY_WRITE_RESOURCE,
    core: [writing('core', 'profile', PROFILES.core), ...CHANGE.core],
    compact: [
      writing('compact', 'profile', PROFILES.compact),
      ...CHANGE.compact,
    ],
  },
];
