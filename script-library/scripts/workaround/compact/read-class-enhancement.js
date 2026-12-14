/**
 * @summary Reads the code of a class enhancement — which no tool reads —
 * through a temporary helper class: creates it, writes its main method to
 * READ REPORT the enhancement's include and write each line out, activates
 * it, runs it, takes the lines from its console output, and deletes it at
 * the end, also when a step failed. The worked example of the helper-class
 * workaround.
 * @arg enhancement string The class enhancement's name (an enhancement implementation of a class); its code is in the include named after it, padded with = to 30 characters and followed by E.
 * @arg [package] string The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { resources, next, class_name, deleted }: the result is stored whole as one session resource, JSON { enhancement, include, lines, class_name, deleted }: the include's lines as READ REPORT read them, and the helper class, deleted. The answer names that resource in resources with a line saying what it holds, and next says to read it with ReadResource; the route and the helper class are answered beside.
 * @calls HandlerCreate
 * @calls HandlerLock
 * @calls HandlerUpdate
 * @calls HandlerActivate
 * @calls HandlerProfileRun
 * @calls HandlerDelete
 * @calls WriteResource
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/**
 * The answer (the library README, "What a script answers"): the whole result
 * stored as one session resource, and to the model only what it holds and
 * how to read it, beside the run's facts (its route, the helper class).
 */
async function stored(result) {
  const holds = `the ${result.lines.length} lines of include ${result.include} of class enhancement ${result.enhancement}`;
  const answer = await mcp.call(
    'WriteResource',
    { kind: 'transfer', text: JSON.stringify(result), description: `read-class-enhancement / ${holds}`, mime_type: 'application/json' },
    { session: 0 },
  );
  const text = answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
  if (answer.isError) throw new Error(`WriteResource: ${text}`);
  const uri = JSON.parse(text).uri;
  const facts = {};
  for (const key of ['route', 'class_name', 'deleted', 'note']) if (result[key] !== undefined) facts[key] = result[key];
  return {
    ...facts,
    resources: [{ uri, holds }],
    next: [{ read: uri, for: 'the result as JSON: ReadResource with this uri' }],
  };
}

/** Whether `text` holds only upper-case letters, digits, `_` and `/`, and is not empty. */
function plainName(text) {
  if (text === '' || text.length > 30) return false;
  for (const character of text) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && character !== '_' && character !== '/') return false;
  }
  return true;
}

const enhancement = String(args.enhancement ?? '').toUpperCase();
if (!plainName(enhancement)) {
  throw new Error('enhancement must be the name of an enhancement implementation: letters, digits, _ and /');
}
const include = `${enhancement.padEnd(30, '=')}E`;
const pkg = String(args.package ?? '$TMP').toUpperCase();
const transport = args.transport === undefined ? {} : { transport_request: String(args.transport).toUpperCase() };

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer: its structured data, else its text as JSON (or the text). Throws on an error. */
async function call(tool, input) {
  const answer = await mcp.call(tool, input);
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    return structured.data;
  }
  const text = textOf(answer);
  return text.startsWith('{') ? JSON.parse(text) : { output: text };
}

// A name that says what it is, unlikely to meet another's: 8 hex digits.
let suffix = '';
for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
const className = `ZCL_TMP_RCE_${suffix}`;
const lower = className.toLowerCase();

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RCE:';
const source = [
  `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
  '  PUBLIC SECTION.',
  '    INTERFACES if_oo_adt_classrun.',
  'ENDCLASS.',
  '',
  `CLASS ${lower} IMPLEMENTATION.`,
  '  METHOD if_oo_adt_classrun~main.',
  '    DATA lines TYPE STANDARD TABLE OF string WITH EMPTY KEY.',
  `    READ REPORT '${include}' INTO lines.`,
  '    IF sy-subrc <> 0.',
  `      out->write( |${MARK}MISSING { sy-subrc }| ).`,
  '      RETURN.',
  '    ENDIF.',
  `    out->write( |${MARK}BEGIN| ).`,
  '    LOOP AT lines INTO DATA(line).',
  `      out->write( |${MARK}L{ line }| ).`,
  '    ENDLOOP.',
  `    out->write( |${MARK}END| ).`,
  '  ENDMETHOD.',
  'ENDCLASS.',
].join('\n');

/** The lines between the class's BEGIN and END marks; a MISSING mark is the include not found. */
function linesOf(output) {
  const lines = [];
  let open = false;
  for (const raw of String(output).split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('MISSING')) throw new Error(`${include}: READ REPORT found no such include (sy-subrc ${rest.slice(7).trim()})`);
    if (rest === 'BEGIN' || rest.startsWith('BEGIN')) open = true;
    else if (rest.startsWith('END')) open = false;
    else if (open && rest.startsWith('L')) lines.push(rest.slice(1));
  }
  return lines;
}

let created = false;
let failure;
let lines;
let lockHandle;
try {
  await call('HandlerCreate', {
    object_type: 'CLASS',
    class_name: className,
    package_name: pkg,
    description: 'Temporary: reads a class enhancement',
    ...transport,
  });
  created = true;
  const locked = await call('HandlerLock', { object_type: 'CLASS', action: 'lock', object_name: className });
  lockHandle = locked.lock_handle;
  await call('HandlerUpdate', {
    object_type: 'CLASS',
    class_name: className,
    source_code: source,
    lock_handle: lockHandle,
    ...transport,
  });
  await call('HandlerLock', { object_type: 'CLASS', action: 'unlock', object_name: className, lock_handle: lockHandle });
  lockHandle = undefined;
  await call('HandlerActivate', { object_type: 'CLASS', object_name: className });
  const ran = await call('HandlerProfileRun', { target_type: 'CLASS', class_name: className });
  lines = linesOf(ran.output ?? '');
} catch (error) {
  failure = error;
}
// A lock still held is released before the class is deleted.
if (lockHandle !== undefined) {
  try {
    await call('HandlerLock', { object_type: 'CLASS', action: 'unlock', object_name: className, lock_handle: lockHandle });
  } catch {
    // The delete below says whether the class could go.
  }
}

// The class goes, whatever happened above.
let deleteFailure;
if (created) {
  try {
    await call('HandlerDelete', { object_type: 'CLASS', class_name: className, ...transport });
  } catch (error) {
    deleteFailure = error;
  }
}
if (failure !== undefined) {
  const left = deleteFailure === undefined ? (created ? `; the helper class ${className} was deleted` : '') : `; the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`;
  throw new Error(`${failure?.message ?? failure}${left}`);
}
if (deleteFailure !== undefined) {
  throw new Error(`the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`);
}
return stored({ enhancement, include, lines, class_name: className, deleted: true });
