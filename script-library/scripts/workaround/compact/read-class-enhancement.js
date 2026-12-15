/**
 * @script read-class-enhancement
 * @description Reads the code of a class enhancement through a temporary
 * helper class it deletes. Returns the index of the stored result with
 * counts, the include and the helper class; stores the include's lines in a
 * session resource.
 * @input {
 *   "type": "object",
 *   "description": "Reads the code of a class enhancement — which no tool reads — through a temporary helper class: creates it, writes its main method to READ REPORT the enhancement's include and write each line out, activates it, runs it, takes the lines from its console output, and deletes it at the end, also when a step failed. The worked example of the helper-class workaround.",
 *   "properties": {
 *     "enhancement": {"type": "string", "description": "The class enhancement's name (an enhancement implementation of a class); its code is in the include named after it, padded with = to 30 characters and followed by E."},
 *     "package": {"type": "string", "description": "The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package)."},
 *     "transport": {"type": "string", "description": "The transport request for a package that is not local."}
 *   },
 *   "required": ["enhancement"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { enhancement, include, lines, class_name, deleted }: the include's lines as READ REPORT read them, and the helper class, deleted. It is stored unit by unit, the include's lines a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with ReadResource; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the helper class) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "enhancement": {"type": "string"},
 *     "include": {"type": "string"},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored", "enhancement", "include", "class_name", "deleted"]
 * }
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

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-class-enhancement';

/** The units the result is stored in: the include's lines. */
const UNITS = {
  lines: {
    list: false,
    unit: () => 'lines',
    holds: (lines) => `the ${lines.length} lines of the class enhancement's include, as READ REPORT read them`,
  },
};

/**
 * The answer (the library README, "What a script answers"): the result
 * stored unit by unit, each unit of `UNITS` (a member of a list field, or a
 * whole field) a session resource of its own, so a broad read is never
 * refused whole by the store's bound of one resource; and an index of the
 * units, each with its resource's URI and a line saying what it holds. The
 * model is answered the index, the counts and the run's facts (its route,
 * the helper class). A unit the store refuses alone is named in `refused`
 * with the store's words, and the others are stored; an index the store
 * refuses whole is stored in halves until each part is taken.
 */
async function stored(result) {
  const facts = {};
  const counts = {};
  const units = [];
  for (const [field, value] of Object.entries(result)) {
    const kind = UNITS[field];
    if (kind === undefined) {
      if (value !== undefined) facts[field] = value;
    } else if (kind.list) {
      counts[field] = value.length;
      for (const member of value) units.push({ of: field, unit: kind.unit(member), holds: kind.holds(member), value: member });
    } else if (value !== undefined) {
      units.push({ of: field, unit: kind.unit(value), holds: kind.holds(value), value });
    }
  }
  const entries = new Array(units.length);
  let next = 0;
  const lane = async (key) => {
    while (next < units.length) {
      const at = next;
      next += 1;
      const unit = units[at];
      const written = await writeResource(JSON.stringify(unit.value), `${SCRIPT} / ${unit.holds}`, key);
      entries[at] = { of: unit.of, unit: unit.unit, holds: unit.holds, ...written };
    }
  };
  const lanes = [];
  for (let key = 0; key < Math.min(mcp.parallelCalls, units.length); key += 1) lanes.push(lane(key));
  await Promise.all(lanes);
  const refused = entries.filter((entry) => entry.refused !== undefined).map((entry) => ({ of: entry.of, unit: entry.unit, refused: entry.refused }));
  const parts = await indexParts(entries, { script: SCRIPT, ...facts, counts });
  return {
    ...facts,
    counts,
    stored: entries.length - refused.length,
    ...(refused.length > 0 ? { refused } : {}),
    stored_in: `Stored in ${entries.length - refused.length + parts.length} resources of this session; read ${parts[0].uri} first.`,
    resources: parts,
    next: parts.map((part) => ({ read: part.uri, for: `the units it lists, each with the URI of the resource holding it: ReadResource the ones you need` })),
  };
}

/**
 * Writes the index of `entries` with `head` as one resource, or, when the
 * store refuses it whole, its two halves the same way: the parts in order,
 * each `{ uri, holds }`. A single entry the store refuses is an error.
 */
async function indexParts(entries, head, first = 0) {
  const last = first + entries.length;
  const span = entries.length === 0 ? 'no unit' : `units ${first + 1} to ${last}`;
  const holds = `the index of ${SCRIPT}'s result, ${span}: each unit with what it holds and the URI of its resource, or why the store refused it`;
  const written = await writeResource(JSON.stringify({ ...head, first: first + 1, last, units: entries }), `${SCRIPT} / ${holds}`, 0);
  if (written.uri !== undefined) return [{ uri: written.uri, holds }];
  if (entries.length < 2) throw new Error(`WriteResource refused the index of ${SCRIPT}'s result: ${written.refused}`);
  const half = Math.ceil(entries.length / 2);
  return [...(await indexParts(entries.slice(0, half), head, first)), ...(await indexParts(entries.slice(half), head, first + half))];
}

/**
 * Writes `text` as a session resource: `{ uri }`, or `{ refused }` with the
 * store's words when the store refuses it for its bound of one resource
 * (`resource_too_large`, the consumer's to raise). Any other refusal is an
 * error.
 */
async function writeResource(text, description, key) {
  const answer = await mcp.call('WriteResource', { kind: 'transfer', text, description, mime_type: 'application/json' }, { session: key });
  const words = answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
  if (!answer.isError) return { uri: JSON.parse(words).uri };
  const refusal = words.startsWith('{') ? JSON.parse(words) : undefined;
  if (refusal?.error === 'resource_too_large') return { refused: String(refusal.message ?? refusal.error) };
  throw new Error(`WriteResource: ${words}`);
}

/** `text` on one line: its line breaks as blanks. */
function oneLine(text) {
  return String(text).split('\r').join(' ').split('\n').join(' ');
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
