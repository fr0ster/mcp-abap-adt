/**
 * `npm run test:check` compiles this file: a consumer reads, from
 * `@mcp-abap-adt/lib/handlers` alone, how a tool is listed on a system type
 * (`listedTool`, `ListedTool`), what its terse listing writes (`listing`
 * and its types) and a step's answer (`StepError`, `StepResponse`,
 * `StepSuccess`) — the reads `find-tools` and `tool-journal` made from
 * internal paths (#465).
 */
import {
  type ArgumentSelector,
  type HandlerEntry,
  type ListedTool,
  type ListingHead,
  type ListingList,
  type ListingMode,
  listedTool,
  type StepError,
  type StepResponse,
  type StepSuccess,
  type TerseListing,
  type ToolListing,
} from '@mcp-abap-adt/lib/handlers';

/** A listed tool's listing, where it declares one. */
export function listingOn(entry: HandlerEntry): ToolListing | undefined {
  const listed: ListedTool = listedTool(entry.toolDefinition, 'onprem');
  return listed.listed ? listed.listing : undefined;
}

/** Each mode's selectors and head labels. */
export function headLabels(listing: ToolListing): string[][] {
  return listing.modes.map((mode: ListingMode) => {
    const when: readonly ArgumentSelector[] = mode.when;
    const terse: TerseListing = mode.listing;
    void when;
    return terse.heads.map((head: ListingHead) => head.label);
  });
}

/** The lists of a listing named, a repeated one by what it repeats. */
export function listNames(lists: readonly ListingList[]): string[] {
  return lists.flatMap((list) =>
    list.kind === 'repeat'
      ? [`${list.list}=${list.repeats}`]
      : [list.list, ...('lists' in list ? listNames(list.lists) : [])],
  );
}

/** A step error's own fields, named through the public type. */
export function stepOf(error: StepError): string | undefined {
  const operation: 'succeeded' | undefined = error.operation;
  void operation;
  return error.step;
}

/** A step answer's success, narrowed by `ok`. */
export function succeeded<T>(
  response: StepResponse<T>,
): StepSuccess<T> | undefined {
  return response.ok ? response : undefined;
}
