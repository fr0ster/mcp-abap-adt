/**
 * Whether this process runs a test file — not a `node --test` that only
 * starts other processes for its files, which loads the preloads too.
 *
 * The runner (`tools/run-tests.mjs`) runs each file in its own
 * `node --test --test-isolation=none`: the file runs in that process, and
 * node:test sets no `NODE_TEST_CONTEXT` there. A `node --test` started
 * without the flag (a test of the runner's reporters, say) runs each file
 * in a child of its own, where node:test sets `NODE_TEST_CONTEXT`.
 */
export function inTestFileProcess(): boolean {
  return (
    process.env.NODE_TEST_CONTEXT !== undefined ||
    process.execArgv.includes('--test-isolation=none')
  );
}
