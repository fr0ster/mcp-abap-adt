/**
 * The compact contract's type (spec §12.2, `src/lib/compact/contract.ts`),
 * checked by `test:check`; never emitted: a group may not declare a shared
 * name as its own field, nor build one outside the shared module (a
 * literal, a spread of a declaration with another type, a `new` here), nor
 * give an `objects` item a shared name of its own, nor name
 * a field it does not declare, nor leave an action without its facts — but
 * where the shared table lists the exception. Each refusal below is a
 * `@ts-expect-error`: the check stops the moment the type lets one through.
 */
import * as z from 'zod';
import { FACTS } from '../lib/compact/actionFacts';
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
  tool: 'HandlerExample',
  actions: ['get'],
  facts: { get: FACTS.read },
  batch: { get: true },
  own: { mode: OWN },
  shared: { object_name: sharedString('object_name') },
  fields: { get: { takes: ['mode', 'object_name'], needs: ['object_name'] } },
  actionText,
});

/** A shared name declared as the group's own: refused. */
export const sharedAsOwn = groupContract({
  tool: 'HandlerExample',
  actions: ['get'],
  facts: { get: FACTS.read },
  batch: { get: true },
  // @ts-expect-error object_name is a shared name: the shared module declares it
  own: { object_name: OWN },
  shared: {},
  fields: { get: { takes: [], needs: [] } },
  actionText,
});

/** A shared field built outside the shared module: refused. */
export const sharedBuiltHere = groupContract({
  tool: 'HandlerExample',
  actions: ['get'],
  facts: { get: FACTS.read },
  batch: { get: true },
  own: {},
  shared: {
    // @ts-expect-error a shared declaration carries the shared module's mark
    object_name: { name: 'object_name', schema: z.string(), textFor: () => '' },
  },
  fields: { get: { takes: [], needs: [] } },
  actionText,
});

/** A shared declaration spread with another type: refused (the schema is typed per name). */
export const sharedRedeclared = groupContract({
  tool: 'HandlerExample',
  actions: ['get'],
  facts: { get: FACTS.read },
  batch: { get: true },
  own: {},
  shared: {
    object_name: {
      ...sharedString('object_name'),
      // @ts-expect-error object_name's type is a string: the schema is typed per name
      schema: z.number(),
      textFor: () => 'mine',
    },
  },
  fields: { get: { takes: [], needs: [] } },
  actionText,
});

/** A shared declaration spread with its own type but other words: refused (the class is nominal). */
export const sharedRespread = groupContract({
  tool: 'HandlerExample',
  actions: ['get'],
  facts: { get: FACTS.read },
  batch: { get: true },
  own: {},
  shared: {
    // @ts-expect-error a spread is no declaration: it loses the private members
    object_name: { ...sharedString('object_name'), textFor: () => 'mine' },
  },
  fields: { get: { takes: [], needs: [] } },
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
    tool: 'HandlerObject',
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
    tool: 'HandlerObject',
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
    tool: 'HandlerObject',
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
    tool: 'HandlerObject',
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
  facts: { where_used: FACTS.read },
  batch: { where_used: true },
  own: { object_type: OWN },
  shared: {},
  fields: { where_used: { takes: ['object_type'], needs: [] } },
  actionText,
});

/** An item path is no top-level exception: Search's top-level object_type is, its object_name is not. */
export const searchTopLevel = groupContract({
  tool: 'HandlerSearch',
  actions: ['where_used'],
  facts: { where_used: FACTS.read },
  batch: { where_used: true },
  // @ts-expect-error object_name is no Search exception
  own: { object_type: OWN, object_name: OWN },
  shared: {},
  fields: { where_used: { takes: ['object_type'], needs: [] } },
  actionText,
});

/** An `objects` item whose shared field is another name's declaration: refused. */
export const objectItemMismatched = sharedObjects(
  {
    tool: 'HandlerObject',
    // @ts-expect-error object_name takes the object_name declaration, not query's
    shared: { object_name: sharedString('query') },
    own: {},
  },
  'The objects.',
);

/** A field an action takes that the group does not declare: refused. */
export const undeclared = groupContract({
  tool: 'HandlerExample',
  actions: ['get'],
  facts: { get: FACTS.read },
  batch: { get: true },
  own: { mode: OWN },
  shared: {},
  // @ts-expect-error depth is declared nowhere
  fields: { get: { takes: ['depth'], needs: [] } },
  actionText,
});

/** An action without its facts: refused. */
export const factless = groupContract({
  tool: 'HandlerExample',
  actions: ['get', 'list'],
  // @ts-expect-error list has no facts
  facts: { get: FACTS.read },
  batch: { get: true, list: true },
  own: {},
  shared: {},
  fields: { get: { takes: [], needs: [] }, list: { takes: [], needs: [] } },
  actionText,
});

/** The listed exception: Feed's object_name is a filter of its own. */
export const listedException = groupContract({
  tool: 'HandlerFeed',
  actions: ['list'],
  facts: { list: FACTS.read },
  batch: { list: true },
  own: { object_name: OWN },
  shared: {},
  fields: { list: { takes: ['object_name'], needs: [] } },
  actionText,
});

/** The same name of another group, which the table does not list: refused. */
export const unlistedException = groupContract({
  tool: 'HandlerSearch',
  actions: ['list'],
  facts: { list: FACTS.read },
  batch: { list: true },
  // @ts-expect-error only HandlerFeed declares object_name its own way
  own: { object_name: OWN },
  shared: {},
  fields: { list: { takes: ['object_name'], needs: [] } },
  actionText,
});
