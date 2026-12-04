/**
 * A test-only entry the launch suite forks with the launch's own
 * configuration (`launch.test.ts`): it tries what the child must not do and
 * reports each outcome, with the permission model's own answers, over IPC.
 * It lives in the runner package, inside the read grant, as the runner does.
 */

import { spawn } from 'node:child_process';
import * as fs from 'node:fs';

/** What the parent asks the probe to try. */
interface ProbeRequest {
  readonly outside: string;
  readonly inside: string;
  readonly written: string;
}

/** What the probe found. */
export interface ProbeReport {
  readonly attempts: Readonly<Record<string, string>>;
  readonly has: Readonly<Record<string, boolean>>;
  /** `process.permission.has('net')` where the running Node has the scope. */
  readonly net?: boolean;
}

/** `allowed`, or the code of what `action` threw. */
function attempt(action: () => unknown): string {
  try {
    action();
    return 'allowed';
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? error.code
        : undefined;
    return typeof code === 'string' ? code : 'no code';
  }
}

process.on('message', (request: ProbeRequest) => {
  const permission = process.permission;
  const report: ProbeReport = {
    attempts: {
      write: attempt(() => fs.writeFileSync(request.written, 'x')),
      spawn: attempt(() => spawn(process.execPath, ['-e', ''])),
      readOutside: attempt(() => fs.readFileSync(request.outside)),
      readInside: attempt(() => fs.readFileSync(request.inside)),
    },
    has: {
      'fs.write': permission.has('fs.write'),
      child: permission.has('child'),
      addon: permission.has('addon'),
      'fs.read outside': permission.has('fs.read', request.outside),
      'fs.read inside': permission.has('fs.read', request.inside),
      worker: permission.has('worker'),
    },
    ...(process.allowedNodeEnvironmentFlags.has('--allow-net')
      ? { net: permission.has('net') }
      : {}),
  };
  process.send?.(report, () => process.disconnect());
});
