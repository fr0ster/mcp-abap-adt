/** Fixture for detailSurface.test.ts: the structured adapter has the same wiring contract. */
declare function detailOf(args: object): 'terse' | 'full' | 'raw';
declare function answerWithStructure(
  ctx: { tool: string; detail: string },
  call: () => string,
  legacy: (value: string) => string,
  structure: (value: string) => object,
): object;
declare function project(detail: string): (value: string) => string;

export const TOOL_DEFINITION = {
  name: 'FixtureStructuredFixedProjection',
  inputSchema: { type: 'object', properties: { detail: { type: 'string' } } },
};

export function handleFixture(args: object) {
  const detail = detailOf(args);
  return answerWithStructure(
    { tool: TOOL_DEFINITION.name, detail },
    () => 'reading',
    project('terse'),
    (value) => ({ value, detail }),
  );
}
