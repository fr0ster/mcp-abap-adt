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
  name: 'FixtureStructuredFixedContext',
  inputSchema: { type: 'object', properties: { detail: { type: 'string' } } },
};

export function handleFixture(_args: object) {
  const detail = 'terse';
  return answerWithStructure(
    { tool: TOOL_DEFINITION.name, detail },
    () => 'reading',
    project(detail),
    (value) => ({ value, detail }),
  );
}
