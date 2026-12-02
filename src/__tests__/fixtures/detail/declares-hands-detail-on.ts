/**
 * Fixture for detailSurface.test.ts.
 *
 * The tool's schema declares `detail`; the handler calls no `answer()` of
 * its own but hands `detail: detailOf(args)` to the library function that
 * answers. Must produce no offender.
 */
declare const DETAIL_PROPERTY: Record<string, unknown>;
declare function detailOf(args: unknown): 'terse' | 'full' | 'raw';
declare function updateInLibrary(
  context: unknown,
  input: { detail: unknown },
): unknown;

export const TOOL_DEFINITION = {
  name: 'FixtureHandsDetailOn',
  inputSchema: {
    type: 'object',
    properties: {
      ...DETAIL_PROPERTY,
    },
  },
};

export function handleFixture(context: unknown, args: unknown) {
  return updateInLibrary(context, { detail: detailOf(args) });
}
