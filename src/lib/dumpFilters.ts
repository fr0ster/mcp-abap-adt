/**
 * The dumps feed's filters, read by `RuntimeListFeeds` and compact
 * `HandlerFeed`: each filter's attribute and operator, and the rule a
 * call's filters keep — a leaf module, so both tools' schemas state it.
 */

import { isBlank } from './plainText';

/**
 * The dumps feed's filters and the attribute and operator each one is sent
 * as. The attributes are the ones the feed's descriptor declares
 * (`GET /sap/bc/adt/feeds`, `feed:queryAttribute`); `user` offers `equals`
 * and `notEquals` only, the others `contains` as well.
 */
export const DUMP_FILTERS = [
  ['user', 'user', 'equals'],
  ['runtime_error', 'runtimeError', 'contains'],
  ['exception', 'exception', 'contains'],
  ['object_name', 'objectName', 'contains'],
  ['package', 'package', 'contains'],
  ['component', 'component', 'contains'],
] as const;

/**
 * A value is written into the expression as it stands, so what would end an
 * operand — a blank, a comma, a parenthesis — is refused rather than sent.
 */
export function isOperand(value: string): boolean {
  if (value.length === 0) return false;
  for (const character of value) {
    if (isBlank(character) || ',()'.includes(character)) return false;
  }
  return true;
}

/** The filters SAP may have left empty for a dump. */
const MAY_BE_EMPTY: ReadonlySet<(typeof DUMP_FILTERS)[number][0]> = new Set([
  'object_name',
  'package',
  'component',
]);

/**
 * One filter's condition of the feed's `$query`. SAP leaves the object, the
 * package and the component of a dump empty where the package of the code has
 * no application component (`RS_ST22_GET_APPCOMP` raises before it hands the
 * object over), as customer packages often have none: these three also take
 * the dumps whose field is empty, so a dump that is there is not missed. The
 * empty operand is `equals ( <attribute> , )` (measured on premise,
 * 2027-01-02).
 */
export function dumpCondition(
  param: (typeof DUMP_FILTERS)[number][0],
  attribute: string,
  operator: string,
  value: string,
): string {
  const given = `${operator} ( ${attribute} , ${value} )`;
  return MAY_BE_EMPTY.has(param)
    ? `or ( ${given} , equals ( ${attribute} , ) )`
    : given;
}

/** A filter's refusal, at `path`; `fieldLed` where its words begin with that filter's name. */
export interface FilterRefusal {
  readonly words: string;
  readonly path: string;
  readonly fieldLed: boolean;
}

/**
 * The refusal of the dumps filters on `feedType` (`undefined`: none): a
 * dumps-only filter on another feed, or a filter that is not one operand.
 * The rule of a single feed's call (its schema) and of each feed of a
 * `feed_types` list (its own answer).
 */
export function dumpFiltersRefusal(
  feedType: string,
  args: {
    readonly [K in (typeof DUMP_FILTERS)[number][0]]?: string | undefined;
  },
): FilterRefusal | undefined {
  const dumpOnly = DUMP_FILTERS.filter(
    ([param]) => param !== 'user' && args[param]?.trim(),
  ).map(([param]) => param);
  const [first] = dumpOnly;
  if (feedType !== 'dumps' && first !== undefined) {
    return {
      words: `${dumpOnly.join(', ')} filter the dumps feed; feed_type is ${feedType}.`,
      path: first,
      // Led by the filter alone: several are listed before it is named.
      fieldLed: dumpOnly.length === 1,
    };
  }
  if (feedType !== 'dumps') return undefined;
  for (const [param] of DUMP_FILTERS) {
    const value = args[param]?.trim();
    if (value && !isOperand(value)) {
      return {
        words: `${param} must not contain blanks, commas or parentheses: "${value}"`,
        path: param,
        fieldLed: true,
      };
    }
  }
  return undefined;
}

/**
 * The refusal of `service` on `feedType` (`undefined`: none): it filters the
 * Gateway errors only, sent as one operand of ADT's `$query` and compared
 * exactly in the log tables.
 */
export function serviceFilterRefusal(
  feedType: string,
  service: string | undefined,
): FilterRefusal | undefined {
  const value = service?.trim();
  if (!value) return undefined;
  if (feedType !== 'gateway_errors') {
    return {
      words: `service filters the gateway_errors feed; feed_type is ${feedType}.`,
      path: 'service',
      fieldLed: true,
    };
  }
  if (!isOperand(value)) {
    return {
      words: `service must not contain blanks, commas or parentheses: "${value}"`,
      path: 'service',
      fieldLed: true,
    };
  }
  return undefined;
}
