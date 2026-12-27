/**
 * The resource tools as a page names them, per family: core's four tools
 * (`ReadResource`, `WriteResource`, `ListResources`, `DiscardResource`),
 * compact's `HandlerResource` by its action (owner 2026-12-27). A guide page
 * is never one of compact's resources: `HandlerHelp` `read_guide` reads it.
 */
import {
  offersValue,
  type ProviderView,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';

/** What a page does with the resources. */
export type StoreAction = 'read' | 'write' | 'list' | 'discard';

const CORE: Readonly<Record<StoreAction, string>> = {
  read: 'ReadResource',
  write: 'WriteResource',
  list: 'ListResources',
  discard: 'DiscardResource',
};

/** Compact's resource tool. */
export const HANDLER_RESOURCE = 'HandlerResource';

/**
 * The name of the tool of `tools` (a view's, of `setKind`) that does
 * `action` with the resources — `ReadResource`, or `HandlerResource read` —;
 * `undefined` where none of them is served.
 */
export function storeTool(
  tools: ReadonlyMap<string, ViewTool>,
  setKind: ProviderView['setKind'],
  action: StoreAction,
): string | undefined {
  if (setKind === 'compact') {
    const tool = tools.get(HANDLER_RESOURCE);
    return tool !== undefined && offersValue(tool, action)
      ? `${HANDLER_RESOURCE} ${action}`
      : undefined;
  }
  return tools.has(CORE[action]) ? CORE[action] : undefined;
}

/** The model's tool doing `action` in `view`. */
export function modelStoreTool(
  view: ProviderView,
  action: StoreAction,
): string | undefined {
  return storeTool(view.modelTools, view.setKind, action);
}

/** A script's tool doing `action` in `view`. */
export function scriptStoreTool(
  view: ProviderView,
  action: StoreAction,
): string | undefined {
  return storeTool(view.scriptTools, view.setKind, action);
}

/** Compact's script tool: its `find` finds the ready scripts. */
export const HANDLER_SCRIPT = 'HandlerScript';

/**
 * The model's tool in `view` that finds the ready scripts, as a page names
 * it — `FindScript`, or compact's `HandlerScript find` —; `undefined` where
 * none is served.
 */
export function modelScriptFinder(view: ProviderView): string | undefined {
  if (view.setKind === 'compact') {
    const tool = view.modelTools.get(HANDLER_SCRIPT);
    return tool !== undefined && offersValue(tool, 'find')
      ? `${HANDLER_SCRIPT} find`
      : undefined;
  }
  return view.modelTools.has('FindScript') ? 'FindScript' : undefined;
}
