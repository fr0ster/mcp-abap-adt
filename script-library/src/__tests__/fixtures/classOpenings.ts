/**
 * The first lines of the classes `code-facts.js` reads for their superclass,
 * as SAP holds them: the control classes of the platform and a few classes
 * no fixture corpus holds.
 */
import type {
  JsonValue,
  McpResult,
} from '../../../../script-runs/src/runner/wire';

/** A class by its superclass; null for none, a text for the whole source where its opening is not as usual. */
const SUPERCLASSES: { readonly [name: string]: string | null } = {
  CL_GUI_OBJECT: null,
  CL_GUI_CONTROL: 'CL_GUI_OBJECT',
  CL_GUI_CONTAINER: 'CL_GUI_CONTROL',
  CL_GUI_CUSTOM_CONTAINER: 'CL_GUI_CONTAINER',
  CL_GUI_TIMER: 'CL_GUI_CONTROL',
  CL_TREE_CONTROL_BASE: 'CL_GUI_CONTROL',
  CL_GUI_SIMPLE_TREE: 'CL_TREE_CONTROL_BASE',
  CL_ALV_TREE_BASE: 'CL_GUI_CONTROL',
  CL_GUI_ALV_TREE: 'CL_ALV_TREE_BASE',
  ZCL_STOCK_GRID: 'ZCL_BASE_GRID',
  ZCL_BASE_GRID: 'CL_GUI_ALV_GRID',
  ZCL_GAUGE: 'CL_GUI_CONTROL',
  ZCL_READER: null,
};

/** Lines of comment, more than are read at first: before the CLASS statement of `ZCL_DOCUMENTED`, behind the one of every class but `ZCL_BASE_GRID`, which is short. */
const COMMENTS = 40;

function sourceOf(name: string): string | undefined {
  if (name === 'ZCL_DOCUMENTED') {
    return [
      ...Array.from({ length: COMMENTS }, () => '"! What it is for.'),
      'CLASS zcl_documented DEFINITION INHERITING FROM zcl_stock_grid.',
      'ENDCLASS.',
    ].join('\n');
  }
  const parent = SUPERCLASSES[name];
  if (parent === undefined) return undefined;
  return [
    `class ${name} definition`,
    '  public',
    ...(parent === null ? [] : [`  inheriting from ${parent}`]),
    '  create public .',
    'public section.',
    ...(name === 'ZCL_BASE_GRID'
      ? []
      : Array.from({ length: COMMENTS }, () => '  "! more')),
    'endclass.',
  ].join('\n');
}

/** The answer of a read of a class's source these fixtures know, whole or by its lines; undefined for any other call. */
export function classOpening(
  tool: string,
  args: JsonValue,
): McpResult | undefined {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    return undefined;
  }
  const read = args as { readonly [key: string]: JsonValue };
  const core = tool === 'GetClass';
  if (!core && read.object_type !== 'CLASS') return undefined;
  if (read.part !== undefined && read.part !== 'source') return undefined;
  const name = String(read.class_name ?? read.object_name).toUpperCase();
  const source = sourceOf(name);
  const last = read.end_line;
  if (source === undefined) {
    if (typeof last !== 'number' && name !== 'ZCL_GONE') return undefined;
    const said = { status: 404, message: `CLASS ${name} does not exist.` };
    return {
      content: [{ type: 'text', text: JSON.stringify(said) }],
      isError: true,
    };
  }
  const lines = source.split('\n');
  if (typeof last === 'number' && last > lines.length) {
    const said = `the range 1-${last} lies outside the source: the source has ${lines.length} lines`;
    return { content: [{ type: 'text', text: said }], isError: true };
  }
  const text = lines
    .slice(0, typeof last === 'number' ? last : lines.length)
    .join('\n');
  return {
    content: [{ type: 'text', text: 'a rendering' }],
    structuredContent: {
      answer: { kind: 'answer', data: { source_part: { text } } },
    },
  };
}
