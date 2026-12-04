/**
 * The parent check (spec §5.5): whether the server that forked this runner
 * is gone, so that a runner computing in QuickJS ends itself.
 *
 * On Linux and macOS an orphan is re-parented: the live `process.ppid`
 * differs from the one recorded at start. Windows does not re-parent, so the
 * recorded parent's pid is probed instead (`process.kill(pid, 0)` failing
 * `ESRCH`); a recycled pid can keep an orphan alive — best effort.
 */

/** Whether the parent recorded as `recordedPpid` at start is gone. */
export function parentGone(
  recordedPpid: number,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (platform !== 'win32') return process.ppid !== recordedPpid;
  try {
    process.kill(recordedPpid, 0);
    return false;
  } catch (thrown) {
    return (
      thrown instanceof Error && 'code' in thrown && thrown.code === 'ESRCH'
    );
  }
}
