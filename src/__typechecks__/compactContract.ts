/**
 * The compact contract's type (spec §12.2, `src/lib/compact/contract.ts`),
 * checked by `test:check`; never emitted: a group may not declare a shared
 * name as its own field, nor build one outside the shared module (a
 * literal, a spread of a declaration with another type, a `new` here), nor
 * give an `objects` item a shared name of its own, nor name
 * a field it does not declare, nor name an action its facts do not — but
 * where the shared table lists the exception. Each refusal below is a
 * `@ts-expect-error`: the check stops the moment the type lets one through.
 */
import * as z from 'zod';
import { groupContract } from '../lib/compact/contract';
import {
  SharedField,
  sharedObjects,
  sharedString,
} from '../lib/compact/sharedFields';

const OWN = { schema: z.string(), text: 'A field of its own.' };
const actionText = () => 'The action.';

/** A group that states its contract whole. */
export const whole = groupContract({
  tool: 'HandlerHelp',
  actions: ['find_tool'],
  own: { mode: OWN },
  shared: { object_name: sharedString('object_name') },
  fields: {
    find_tool: { takes: ['mode', 'object_name'], needs: ['object_name'] },
  },
  actionText,
});

/** A shared name declared as the group's own: refused. */
export const sharedAsOwn = groupContract({
  tool: 'HandlerHelp',
  actions: ['find_tool'],
  // @ts-expect-error object_name is a shared name: the shared module declares it
  own: { object_name: OWN },
  shared: {},
  fields: { find_tool: { takes: [], needs: [] } },
  actionText,
});

/** A shared field built outside the shared module: refused. */
export const sharedBuiltHere = groupContract({
  tool: 'HandlerHelp',
  actions: ['find_tool'],
  own: {},
  shared: {
    // @ts-expect-error a shared declaration carries the shared module's mark
    object_name: { name: 'object_name', schema: z.string(), textFor: () => '' },
  },
  fields: { find_tool: { takes: [], needs: [] } },
  actionText,
});

/** A shared declaration spread with another type: refused (the schema is typed per name). */
export const sharedRedeclared = groupContract({
  tool: 'HandlerHelp',
  actions: ['find_tool'],
  own: {},
  shared: {
    object_name: {
      ...sharedString('object_name'),
      // @ts-expect-error object_name's type is a string: the schema is typed per name
      schema: z.number(),
      textFor: () => 'mine',
    },
  },
  fields: { find_tool: { takes: [], needs: [] } },
  actionText,
});

/** A shared declaration spread with its own type but other words: refused (the class is nominal). */
export const sharedRespread = groupContract({
  tool: 'HandlerHelp',
  actions: ['find_tool'],
  own: {},
  shared: {
    // @ts-expect-error a spread is no declaration: it loses the private members
    object_name: { ...sharedString('object_name'), textFor: () => 'mine' },
  },
  fields: { find_tool: { takes: [], needs: [] } },
  actionText,
});

/** A declaration made outside the shared module: refused (the token is the module's). */
export const sharedConstructedHere = new SharedField(
  // @ts-expect-error only the shared module holds the token its constructor takes
  Symbol('compact shared field'),
  'object_name',
  z.string(),
  () => '',
);

/** An `objects` item of shared declarations, one optional, and fields of its own: compiles. */
export const objectItem = sharedObjects(
  {
    tool: 'HandlerWrite',
    shared: {
      object_name: sharedString('object_name'),
      parent_name: sharedString('parent_name'),
    },
    optional: ['parent_name'],
    own: { uri: OWN },
  },
  'The objects.',
);

/** An item's optional field the item does not take: refused. */
export const objectItemOptionalUntaken = sharedObjects(
  {
    tool: 'HandlerWrite',
    shared: { object_name: sharedString('object_name') },
    // @ts-expect-error parent_name is no shared field of this item
    optional: ['parent_name'],
    own: {},
  },
  'The objects.',
);

/** An `objects` item declaring a shared name as its own: refused. */
export const objectItemSharedAsOwn = sharedObjects(
  {
    tool: 'HandlerWrite',
    shared: {},
    // @ts-expect-error object_name is a shared name: the item takes the shared declaration
    own: { object_name: OWN },
  },
  'The objects.',
);

/** Search's item type, which the shared table lists at `objects[].object_type`: compiles as its own. */
export const searchItemException = sharedObjects(
  {
    tool: 'HandlerSearch',
    shared: { object_name: sharedString('object_name') },
    own: { object_type: OWN },
  },
  'The objects.',
);

/** The same item field in another group, which the table does not list: refused. */
export const itemExceptionElsewhere = sharedObjects(
  {
    tool: 'HandlerWrite',
    shared: { object_name: sharedString('object_name') },
    // @ts-expect-error only HandlerSearch lists objects[].object_type
    own: { object_type: OWN },
  },
  'The objects.',
);

/** Search's top-level object_type, which the shared table lists: compiles as its own. */
export const searchTopLevelException = groupContract({
  tool: 'HandlerSearch',
  actions: ['where_used'],
  own: { object_type: OWN },
  shared: {},
  fields: { where_used: { takes: ['object_type'], needs: [] } },
  actionText,
});

/** An item path is no top-level exception: Search's top-level object_type is, its object_name is not. */
export const searchTopLevel = groupContract({
  tool: 'HandlerSearch',
  actions: ['where_used'],
  // @ts-expect-error object_name is no Search exception
  own: { object_type: OWN, object_name: OWN },
  shared: {},
  fields: { where_used: { takes: ['object_type'], needs: [] } },
  actionText,
});

/** An `objects` item whose shared field is another name's declaration: refused. */
export const objectItemMismatched = sharedObjects(
  {
    tool: 'HandlerWrite',
    // @ts-expect-error object_name takes the object_name declaration, not query's
    shared: { object_name: sharedString('query') },
    own: {},
  },
  'The objects.',
);

/** A field an action takes that the group does not declare: refused. */
export const undeclared = groupContract({
  tool: 'HandlerHelp',
  actions: ['find_tool'],
  own: { mode: OWN },
  shared: {},
  // @ts-expect-error depth is declared nowhere
  fields: { find_tool: { takes: ['depth'], needs: [] } },
  actionText,
});

/** An action its group's facts do not name: refused. */
export const factless = groupContract({
  tool: 'HandlerHelp',
  // @ts-expect-error get is no action of HandlerHelp's facts
  actions: ['find_tool', 'get'],
  own: {},
  shared: {},
  fields: {
    find_tool: { takes: [], needs: [] },
    // @ts-expect-error nor is a field list of it
    get: { takes: [], needs: [] },
  },
  actionText,
});

/** A group with no facts: refused. */
export const groupless = groupContract({
  // @ts-expect-error HandlerExample carries no facts
  tool: 'HandlerExample',
  // @ts-expect-error so no action is one of its facts
  actions: ['find_tool'],
  own: {},
  shared: {},
  fields: { find_tool: { takes: [], needs: [] } },
  actionText,
});

/** The listed exception: Feed's object_name is a filter of its own. */
export const listedException = groupContract({
  tool: 'HandlerFeed',
  actions: ['list'],
  own: { object_name: OWN },
  shared: {},
  fields: { list: { takes: ['object_name'], needs: [] } },
  actionText,
});

/** The same name of another group, which the table does not list: refused. */
export const unlistedException = groupContract({
  tool: 'HandlerSearch',
  actions: ['where_used'],
  // @ts-expect-error only HandlerFeed declares object_name its own way
  own: { object_name: OWN },
  shared: {},
  fields: { where_used: { takes: ['object_name'], needs: [] } },
  actionText,
});
