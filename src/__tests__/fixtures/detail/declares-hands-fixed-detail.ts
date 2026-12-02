/**
 * Fixture for detailSurface.test.ts.
 *
 * The tool's schema declares `detail`; the handler calls no `answer()` of
 * its own and hands the library function a fixed level, not
 * `detailOf(args)`: the level asked for reaches nothing. Must produce
 * exactly one offender.
 */
declare const DETAIL_PROPERTY: Record<string, unknown>;
declare function updateInLibrary(
  context: unknown,
  input: { detail: unknown },
): unknown;

export const TOOL_DEFINITION = {
  name: 'FixtureHandsFixedDetail',
  inputSchema: {
    type: 'object',
    properties: {
      ...DETAIL_PROPERTY,
    },
  },
};

export function handleFixture(context: unknown, _args: unknown) {
  return updateInLibrary(context, { detail: 'terse' });
}
