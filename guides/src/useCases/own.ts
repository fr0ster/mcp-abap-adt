/**
 * The use cases of the user's own work, the group `tiny`: classes of tasks
 * of somebody who keeps on the server a script, a prompt, a guide or a tool
 * profile of their own. They make no profile: the tools they call are those
 * every profile holds (`checkOwnWork`), so they are listed under each.
 *
 * The text of each writing call is the example its prompt shows, in the
 * tools of its family. The words on a format are lib's, those a refused
 * write is answered with. A `profile` is in no example here: the prompt adds
 * the one in use, which only a server knows.
 */
import {
  GUIDE_FORMAT_WORDS,
  PROFILE_FORMAT_WORDS,
  PROMPT_FORMAT_WORDS,
} from '@mcp-abap-adt/lib/embeddable';
import type { DescribedArgument, UseCase, UseCaseCall } from './types.js';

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

/** A change: the old one read, and discarded for the new copy. */
const CHANGE: readonly UseCaseCall[] = [
  { tool: 'ReadResource', args: { uri: '<uri of the stored one>' } },
  { tool: 'DiscardResource', args: { uri: '<uri of the stored one>' } },
];

const KEEP_NAME =
  'Its name stays taken as long as the old one is stored: to keep the name, discard the old one with `DiscardResource` first, and keep its text until the new one is written.';

const CORE_SCRIPT = `/**
 * @script class-users
 * @description Who uses each of the classes given.
 * @input {"type": "object", "properties": {"classes": {"type": "array", "items": {"type": "string"}, "description": "The names of the classes."}}, "required": ["classes"]}
 * @output {"type": "object", "description": "users: the answer for each class."}
 */
const users = {};
for (const name of args.classes) {
  const answer = await mcp.call('GetWhereUsed', {
    object_type: 'class',
    object_name: name,
  });
  users[name] = JSON.parse(answer.content[0].text);
}
return { users };
`;
const COMPACT_SCRIPT = CORE_SCRIPT.replace(
  "mcp.call('GetWhereUsed', {",
  "mcp.call('HandlerSystem', {\n    action: 'where_used',",
);

/** The example of a prompt in the tools of one family. */
const promptOf = (
  family: 'core' | 'compact',
  users: string,
  source: string,
): string => `---
name: class-change
description: Who is affected by a change of a class.
tools: ${family}
arguments:
  - name: class
    description: The class to be changed.
    required: true
---
Find the users of the class with ${users} and read the code of each with ${source}; where you are not shown these tools, let a script call them. Say which of them the change breaks, and why.
`;

const guideOf = (users: string, source: string): string => `---
name: class-change
description: How a change of a class is examined here. Read it before a public method is changed.
---
1. Find the users of the class with ${users}.
2. Read the code of each with ${source}, and look for the parameters that change.
3. Name the users the change breaks, the ones outside the package first.
`;

const profileOf = (
  family: 'core' | 'compact',
  allow: readonly string[],
): string => `name: class-review
purpose: Find who uses a class and read the code that does.
tools: ${family}
allow-actions:
${allow.map((entry) => `  - ${entry}\n`).join('')}`;

const writing = (
  kind: 'prompt' | 'guide' | 'profile',
  text: string,
): UseCaseCall => ({ tool: 'WriteResource', args: { kind, text } });

const ONLY_WRITE_RESOURCE = {
  core: ['WriteResource'],
  compact: ['WriteResource'],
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
        'A script is the body of an async JavaScript function: it calls the tools with `mcp.call(tool, args)`, takes its input from `args` and returns its answer. A comment at its top states its interface, which the list of resources shows: @script, @description, and @input and @output as JSON schemas.',
      change:
        'A stored script is never updated in place. To change the one at `uri`, read it with `ReadResource`, write the changed text as a new copy, then discard the old one with `DiscardResource`; the new copy has a URI of its own.',
    },
    onlyWith: { core: ['WriteScript'], compact: ['WriteScript'] },
    core: [
      { tool: 'WriteScript', args: { script: CORE_SCRIPT } },
      {
        tool: 'RunScript',
        args: {
          script_uri: '<uri from the write>',
          args: { classes: ['ZCL_DEMO'] },
        },
      },
      ...CHANGE,
    ],
    compact: [
      { tool: 'WriteScript', args: { script: COMPACT_SCRIPT } },
      {
        tool: 'HandlerScriptRun',
        args: {
          script_uri: '<uri from the write>',
          args: { classes: ['ZCL_DEMO'] },
        },
      },
      ...CHANGE,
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
      change: `A stored prompt is never updated in place. To change the one at \`uri\`, read it with \`ReadResource\` and write the changed text as a new copy. ${KEEP_NAME}`,
    },
    onlyWith: ONLY_WRITE_RESOURCE,
    core: [
      writing('prompt', promptOf('core', 'GetWhereUsed', 'GetClass')),
      ...CHANGE,
    ],
    compact: [
      writing(
        'prompt',
        promptOf('compact', 'HandlerSystem (where_used)', 'HandlerGet'),
      ),
      ...CHANGE,
    ],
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
      change:
        'A stored guide is never updated in place. To change the one at `uri`, read it with `ReadResource`, write the changed text as a new copy, then discard the old one with `DiscardResource`; the new copy has a URI of its own. Where a stored prompt names the guide, the discard is refused: first write that prompt again with the new URI (discard the stored prompt, as it keeps its name taken, and write it anew), then discard the old guide.',
    },
    onlyWith: ONLY_WRITE_RESOURCE,
    core: [writing('guide', guideOf('GetWhereUsed', 'GetClass')), ...CHANGE],
    compact: [
      writing('guide', guideOf('HandlerSystem (where_used)', 'HandlerGet')),
      ...CHANGE,
    ],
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
      change: `A stored profile is never updated in place. To change the one at \`uri\`, read it with \`ReadResource\` and write the changed text as a new copy. ${KEEP_NAME} Where a stored prompt names the profile, the discard is refused: write the new profile under a new name, then that prompt again with this name (discard the stored prompt, as it keeps its name taken, and write it anew), and discard the old profile last.`,
    },
    onlyWith: ONLY_WRITE_RESOURCE,
    core: [
      writing(
        'profile',
        profileOf('core', [
          'SearchObject',
          'GetWhereUsed',
          'GetClass',
          'ReadResource',
          'RunScript',
        ]),
      ),
      ...CHANGE,
    ],
    compact: [
      writing(
        'profile',
        profileOf('compact', [
          'HandlerSystem.search_object',
          'HandlerSystem.where_used',
          'HandlerGet.CLASS',
          'ReadResource',
          'HandlerScriptRun',
        ]),
      ),
      ...CHANGE,
    ],
  },
];
