/**
 * `HandlerDebug`'s session actions: the ABAP listener, attach and the
 * debuggee's end, the AMDP session, and the end of the debug state.
 */
import type { OutOfFlowContext } from '../../debugger/access';
import { settingsFromArgs, terseAmdpEvent } from '../../debugger/index';
import { SESSION_ABAP_ACTIONS, SESSION_AMDP_ACTIONS } from './actions';
import type { HandlerDebugArgs } from './handleHandlerDebug';
import {
  endAnswer,
  identityOf,
  needed,
  onceAnswer,
  refuseAction,
} from './shared';

type SessionAction =
  | (typeof SESSION_ABAP_ACTIONS)[number]
  | (typeof SESSION_AMDP_ACTIONS)[number]
  | 'end';

export async function sessionAction(
  context: OutOfFlowContext,
  args: HandlerDebugArgs,
  action: SessionAction,
) {
  if (action === 'end') return endAnswer(context, args);
  if (args.kind === 'amdp') {
    switch (action) {
      case 'start':
        return onceAnswer(
          context,
          args,
          'amdp',
          true,
          async (d) => d.amdp.startOnce(args.take_over ?? false),
          (v) => ({ main_id: v.mainId, hana_session: v.hanaSession }),
        );
      case 'get_events':
        return onceAnswer(
          context,
          args,
          'amdp',
          false,
          async (d) => d.amdp.getEventsOnce(),
          (events) => ({ events: events.map(terseAmdpEvent) }),
        );
      case 'stop':
        return onceAnswer(context, args, 'amdp', false, async (d) =>
          d.amdp.stopOnce(),
        );
      case 'delete_debuggee':
        return onceAnswer(context, args, 'amdp', false, async (d) =>
          d.amdp.deleteDebuggeeOnce(
            needed(args.debuggee_id, 'debuggee_id', action),
          ),
        );
      default:
        return onceAnswer(context, args, 'amdp', false, async () =>
          refuseAction('amdp', action, SESSION_AMDP_ACTIONS),
        );
    }
  }
  const identity = () => identityOf(args);
  switch (action) {
    case 'check_listener':
      return onceAnswer(context, args, 'abap', true, async (d) =>
        d.abap.checkListenerOnce(identity()),
      );
    case 'listen':
      return onceAnswer(
        context,
        args,
        'abap',
        true,
        async (d) =>
          d.abap.listenOnce(
            identity(),
            needed(args.hold_seconds, 'hold_seconds', action),
            args.take_over ? 'takeOver' : 'refuse',
          ),
        (v) =>
          'caught' in v
            ? v
            : {
                caught: true,
                debuggee_id: v.debuggeeId,
                server: v.instance,
                user: v.user,
                program: v.program,
                include: v.include,
                line: v.line,
                uri: v.uri,
                ...(v.attachImpossible ? { attach_impossible: true } : {}),
                ...(v.dump ? { dump: v.dump } : {}),
              },
      );
    case 'stop_listener':
      return onceAnswer(context, args, 'abap', true, async (d) =>
        d.abap.stopListenerOnce(identity()),
      );
    case 'attach':
      return onceAnswer(context, args, 'abap', true, async (d) =>
        d.abap.attachOnce(
          identity(),
          needed(args.debuggee_id, 'debuggee_id', action),
          args.server,
        ),
      );
    case 'detach_debugger':
      return onceAnswer(context, args, 'abap', false, async (d) =>
        d.abap.detachOnce(),
      );
    case 'terminate_debuggee':
      return onceAnswer(context, args, 'abap', false, async (d) =>
        d.abap.terminateDebuggeeOnce(),
      );
    case 'terminate_debugger':
      return onceAnswer(context, args, 'abap', false, async (d) =>
        d.abap.terminateDebuggerOnce(),
      );
    case 'set_debugger_settings':
      return onceAnswer(context, args, 'abap', false, async (d) =>
        d.abap.setDebuggerSettingsOnce(
          settingsFromArgs(needed(args.settings, 'settings', action)),
        ),
      );
    default:
      return onceAnswer(context, args, 'abap', false, async () =>
        refuseAction('abap', action, SESSION_ABAP_ACTIONS),
      );
  }
}
