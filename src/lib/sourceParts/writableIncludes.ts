/**
 * The include a partial update may write (spec §3): the link must be one of
 * the object's include links, compared in lower case as SAP writes them, by
 * plain string code (no regular expression, no request). It names the row and
 * the lock target; anything else is `include_not_member`, and the function
 * group's own main source is `not_writable`.
 */

import type { LibRefusal, SourceObject } from './types';

export type WritableRow =
  | 'class_main'
  | 'class_implementations'
  | 'class_definitions'
  | 'class_macros'
  | 'class_testclasses'
  | 'interface'
  | 'program'
  | 'program_include'
  | 'function_include'
  | 'function_module';

export interface WritableInclude {
  row: WritableRow;
  include: string;
  lockTarget: {
    kind:
      | 'class'
      | 'interface'
      | 'program'
      | 'include'
      | 'function_include'
      | 'function_module';
    name: string;
    group?: string;
  };
}

const ADT = '/sap/bc/adt/';
const MAIN = '/source/main';

const CLASS_INCLUDES: readonly [string, WritableRow][] = [
  ['/source/main', 'class_main'],
  ['/includes/implementations', 'class_implementations'],
  ['/includes/definitions', 'class_definitions'],
  ['/includes/macros', 'class_macros'],
  ['/includes/testclasses', 'class_testclasses'],
];

/** A name as a link writes it: lower case, a namespace slash as `%2f`. */
function linked(name: string): string {
  return encodeURIComponent(name.toLowerCase()).toLowerCase();
}

/** A link's name segment back as a name: `%2f` is the namespace slash. */
function unlinked(segment: string): string {
  return segment.split('%2f').join('/');
}

/** `rest` after `prefix`, or undefined when `link` does not start with it. */
function after(link: string, prefix: string): string | undefined {
  return link.startsWith(prefix) ? link.slice(prefix.length) : undefined;
}

/** `<segment><suffix>` with one non-empty segment, or undefined. */
function segmentBefore(rest: string, suffix: string): string | undefined {
  if (!rest.endsWith(suffix)) return undefined;
  const segment = rest.slice(0, rest.length - suffix.length);
  return segment === '' || segment.includes('/') ? undefined : segment;
}

function notMember(include: string): LibRefusal {
  return { code: 'include_not_member', include };
}

function own(
  object: SourceObject,
  link: string,
  include: string,
): WritableInclude | LibRefusal | undefined {
  const named = linked(object.name);
  switch (object.type) {
    case 'CLAS/OC': {
      const rest = after(link, `${ADT}oo/classes/${named}`);
      const row = CLASS_INCLUDES.find(([suffix]) => rest === suffix)?.[1];
      return row === undefined
        ? undefined
        : { row, include, lockTarget: { kind: 'class', name: object.name } };
    }
    case 'INTF/OI':
      return link === `${ADT}oo/interfaces/${named}${MAIN}`
        ? {
            row: 'interface',
            include,
            lockTarget: { kind: 'interface', name: object.name },
          }
        : undefined;
    case 'PROG/P':
      if (link === `${ADT}programs/programs/${named}${MAIN}`) {
        return {
          row: 'program',
          include,
          lockTarget: { kind: 'program', name: object.name },
        };
      }
      return programInclude(link, include);
    case 'PROG/I':
      return programInclude(link, include, linked(object.name), object.name);
    case 'FUGR/F':
      return groupLink(object.name, undefined, link, include);
    case 'FUGR/FF':
      return groupLink(object.group, object.name, link, include);
  }
}

/** `only`: the object's own include (`PROG/I`); absent: any (`PROG/P`'s). */
function programInclude(
  link: string,
  include: string,
  only?: string,
  ownName?: string,
): WritableInclude | undefined {
  const rest = after(link, `${ADT}programs/includes/`);
  const name = rest === undefined ? undefined : segmentBefore(rest, MAIN);
  if (name !== undefined && only !== undefined && name !== only) {
    return undefined;
  }
  return name === undefined
    ? undefined
    : {
        row: 'program_include',
        include,
        lockTarget: { kind: 'include', name: ownName ?? unlinked(name) },
      };
}

/** A function group's links; `module` is the object's own for `FUGR/FF`. */
function groupLink(
  group: string,
  module: string | undefined,
  link: string,
  include: string,
): WritableInclude | LibRefusal | undefined {
  const base = `${ADT}functions/groups/${linked(group)}`;
  if (link === `${base}${MAIN}`) {
    return module === undefined ? { code: 'not_writable', include } : undefined;
  }
  const functionInclude = after(link, `${base}/includes/`);
  if (module === undefined && functionInclude !== undefined) {
    const name = segmentBefore(functionInclude, MAIN);
    if (name !== undefined) {
      return {
        row: 'function_include',
        include,
        lockTarget: { kind: 'function_include', name: unlinked(name), group },
      };
    }
  }
  const fmodule = after(link, `${base}/fmodules/`);
  const name = fmodule === undefined ? undefined : segmentBefore(fmodule, MAIN);
  if (name === undefined) return undefined;
  if (module !== undefined && name !== linked(module)) return undefined;
  return {
    row: 'function_module',
    include,
    lockTarget: {
      kind: 'function_module',
      name: module ?? unlinked(name),
      group,
    },
  };
}

/** The row an `include` link is for the object, or why it is not writable. */
export function writableIncludeOf(
  object: SourceObject,
  include: string,
): WritableInclude | LibRefusal {
  return own(object, include.toLowerCase(), include) ?? notMember(include);
}
