/**
 * The schema page of a tool only scripts call (owner, 2026-12-13): on
 * tiny the model does not see these tools' schemas, so the guides render
 * them, generated from the tool as registered in the view (`scriptTools`),
 * never by hand — the advice line on top, the call from a script, the
 * arguments (type, required, values, description) and, where the tool
 * registers one, its output schema. A JSON schema is a value from outside
 * the type system, read with checks.
 */
import type { ViewTool } from '@mcp-abap-adt/lib/embeddable';
import { scriptCall } from './render.js';

function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function strings(value: unknown): string[] {
  return isList(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** A property's entries, in schema order. */
function propertiesOf(schema: unknown): [string, unknown][] {
  const properties = member(schema, 'properties');
  return typeof properties === 'object' && properties !== null
    ? Object.entries(properties)
    : [];
}

/** A property's type, in words: `string`, `array of string`, `string or number`. */
function typeOf(property: unknown): string {
  const variants = member(property, 'anyOf');
  if (isList(variants)) {
    const types = [...new Set(variants.map(typeOf))].filter(
      (type) => type !== '',
    );
    return types.join(' or ');
  }
  const type = member(property, 'type');
  if (type === 'array') {
    const items = typeOf(member(property, 'items'));
    return items === '' ? 'array' : `array of ${items}`;
  }
  if (typeof type === 'string') return type;
  if (isList(type)) return strings(type).join(' or ');
  if (typeof member(property, 'const') === 'string') return 'string';
  return '';
}

/** A property's values: its `enum`, or its `const`. */
function valuesOf(property: unknown): string[] {
  const single = member(property, 'const');
  if (typeof single === 'string') return [single];
  return strings(member(property, 'enum'));
}

/** One line of a property. */
function propertyLine(
  name: string,
  property: unknown,
  required: boolean,
): string {
  const type = typeOf(property);
  const facts = [type, ...(required ? ['required'] : [])].filter(
    (fact) => fact !== '',
  );
  const description = member(property, 'description');
  const values = valuesOf(property);
  return [
    `- \`${name}\`${facts.length === 0 ? '' : ` (${facts.join(', ')})`}`,
    typeof description === 'string' && description !== ''
      ? `: ${description}`
      : '',
    values.length === 0
      ? ''
      : ` One of: ${values.map((value) => `\`${value}\``).join(', ')}.`,
  ].join('');
}

/** The schema page of `tool`, with `advice` on top where there is one; `call` as its example writes it, where it has one. */
export function toolPage(
  tool: ViewTool,
  advice: string | undefined,
  call: string | undefined,
): string {
  const required = strings(member(tool.inputSchema, 'required'));
  const inputs = propertiesOf(tool.inputSchema);
  const outputs = propertiesOf(tool.outputSchema);
  return [
    `# ${tool.name}`,
    '',
    ...(advice === undefined ? [] : [advice, '']),
    `Only from a script: \`${scriptCall(tool, call)}\`.`,
    '',
    '## Arguments',
    '',
    ...(inputs.length === 0
      ? ['None.']
      : inputs.map(([name, property]) =>
          propertyLine(name, property, required.includes(name)),
        )),
    '',
    '## Result',
    '',
    ...(outputs.length === 0
      ? [
          'It answers its result as text or JSON: `JSON.parse(content[0].text)` where it is JSON.',
        ]
      : [
          'Its fields:',
          '',
          ...outputs.map(([name, property]) =>
            propertyLine(name, property, false),
          ),
        ]),
    '',
  ].join('\n');
}
