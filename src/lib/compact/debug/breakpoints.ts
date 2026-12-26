/**
 * `HandlerDebug`'s breakpoints and watchpoints: on ABAP the set, the sync,
 * the list and the delete of breakpoints and the watchpoints; on AMDP the
 * sync of the SQLScript lines.
 */
import type { OutOfFlowContext } from '../../debugger/access';
import {
  type BreakpointArg,
  breakpointsFromArgs,
  readXmlDocument,
} from '../../debugger/index';
import type { BREAKPOINT_ACTIONS } from './actions';
import type {
  DebugBreakpointArg,
  HandlerDebugArgs,
} from './handleHandlerDebug';
import { lineLabelOf } from './line';
import { identityOf, needed, onceAnswer, refuseAction } from './shared';

type BreakpointAction = (typeof BREAKPOINT_ACTIONS)[number];

const AMDP_ACTIONS = ['sync_breakpoints'] as const;

/** A breakpoint as the debugger reads it: its line holder by the debugger's label. */
function debuggerBreakpoint(b: DebugBreakpointArg): BreakpointArg {
  const { object_type, include, ...rest } = b;
  return {
    ...rest,
    ...(include === undefined ? {} : { include: String(include) }),
    ...(object_type === undefined
      ? {}
      : { object_type: lineLabelOf(String(object_type)) }),
  };
}

/** The breakpoints of a call, as the debugger takes them. */
function breakpointsOf(list: readonly DebugBreakpointArg[]) {
  return breakpointsFromArgs(list.map(debuggerBreakpoint));
}

export async function breakpointAction(
  context: OutOfFlowContext,
  args: HandlerDebugArgs,
  action: BreakpointAction,
) {
  if (args.kind === 'amdp') {
    return onceAnswer(context, args, 'amdp', false, async (d) => {
      if (action !== 'sync_breakpoints')
        refuseAction('amdp', action, AMDP_ACTIONS);
      const list = needed(args.breakpoints, 'breakpoints', action);
      return d.amdp.syncBreakpointsOnce(
        list.map((b, i) => {
          if (!b.object_name || b.line === undefined)
            throw new Error(`breakpoints[${i}]: object_name and line`);
          return { class_name: b.object_name, line: b.line };
        }),
      );
    });
  }
  const identity = () => identityOf(args);
  switch (action) {
    case 'set_breakpoints':
      return onceAnswer(context, args, 'abap', true, async (d) =>
        d.abap.setBreakpointsOnce(
          identity(),
          breakpointsOf(needed(args.breakpoints, 'breakpoints', action)),
        ),
      );
    case 'sync_breakpoints':
      return onceAnswer(context, args, 'abap', true, async (d) => {
        const scope = needed(args.sync_scope, 'sync_scope', action);
        const list = breakpointsOf(
          needed(args.breakpoints, 'breakpoints', action),
        );
        if (scope === 'full')
          return d.abap.syncBreakpointsOnce(identity(), {
            scope: 'full',
            breakpoints: list,
          });
        const [first, ...rest] = args.sync_objects ?? [];
        if (first === undefined)
          throw new Error('sync_objects: needed for sync_scope partial');
        const lines = list.map((b, i) => {
          if (b.kind !== 'line')
            throw new Error(
              `breakpoints[${i}]: sync_scope partial takes line breakpoints`,
            );
          return b;
        });
        return d.abap.syncBreakpointsOnce(identity(), {
          scope: 'partial',
          objects: [first, ...rest],
          breakpoints: lines,
        });
      });
    case 'list_breakpoints':
      // The set this debug state holds: nothing is sent.
      return onceAnswer(context, args, 'abap', false, async (d) => {
        const listed = d.abap.listBreakpoints();
        return { value: listed, raw: JSON.stringify(listed) };
      });
    case 'delete_breakpoint':
      return onceAnswer(context, args, 'abap', false, async (d) =>
        d.abap.deleteBreakpointOnce(
          identity(),
          needed(args.breakpoint_id, 'breakpoint_id', action),
        ),
      );
    case 'create_watchpoint':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) =>
          d.abap.createWatchpoint(
            needed(args.variable_name, 'variable_name', action),
            args.condition,
          ),
        readXmlDocument,
      );
    case 'list_watchpoints':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => d.abap.listWatchpoints(),
        readXmlDocument,
      );
    case 'delete_watchpoint':
      return onceAnswer(context, args, 'abap', false, async (d) => {
        const id = needed(args.watchpoint_id, 'watchpoint_id', action);
        await d.abap.deleteWatchpoint(id);
        return { value: { deleted: id }, raw: '' };
      });
  }
}
