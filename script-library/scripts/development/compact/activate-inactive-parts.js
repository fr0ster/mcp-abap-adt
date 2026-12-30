/**
 * @script activate-inactive-parts
 * @description Activates everything of one object that is inactive: SAP's list of inactive
 * objects gives its parts, one activation takes them all together, and the answer says what
 * became active and what stays inactive.
 * @input {
 *   "type": "object",
 *   "description": "Activates one object with all of its inactive parts, as SAP's list names them: a class with its methods and local includes, a function group with its modules and includes, either with its text elements. The parts go into one activation, so none is left behind because another was active first. Nothing of the object in the list: nothing is sent, and the answer says so. SAP's refusal is the answer, with its messages and what stays inactive.",
 *   "properties": {
 *     "type": {"type": "string", "description": "The object's type: its ADT type code, or the main type before the slash."},
 *     "name": {"type": "string", "description": "The object's name."}
 *   },
 *   "required": ["type", "name"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "still_inactive first where something of the object stays inactive, each { type, name, parent? }; activated, the parts that became active, in the same shape; refused, SAP's words where it refused; messages, SAP's messages; note where the list held nothing of the object.",
 *   "properties": {
 *     "still_inactive": {"type": "array"},
 *     "activated": {"type": "array"},
 *     "refused": {"type": "string"},
 *     "messages": {"type": "array"},
 *     "note": {"type": "string"},
 *     "routes": {"type": "array", "items": {"enum": ["adt"]}}
 *   },
 *   "required": ["activated", "routes"]
 * }
 * @purpose Activates one object together with every inactive part of it.
 * @calls HandlerSearch inactive_objects
 * @calls HandlerWrite activate
 * @calls HandlerWrite activation_status
 * @calls HandlerWrite activation_results
 * @route adt
 * @set compact
 * @group development
 */

/** The calls of this script, each the tool and its arguments. */
const TOOLS = {
  inactive: () => ['HandlerSearch', { action: 'inactive_objects', detail: 'medium' }],
  activate: (parts) => [
    'HandlerWrite',
    { action: 'activate', objects: parts.map(({ type, name, parent }) => ({ object_adt_type: type, object_name: name, ...(parent === undefined ? {} : { parent_name: parent }) })) },
  ],
  runStatus: (id) => ['HandlerWrite', { action: 'activation_status', run_id: id, with_long_polling: true }],
  runResults: (id) => ['HandlerWrite', { action: 'activation_results', run_id: id }],
};

/** An answer's text. */
function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** An answer's JSON; undefined where its text is none. */
function jsonOf(answer) {
  const text = textOf(answer);
  return text.startsWith('{') ? JSON.parse(text) : undefined;
}

/** A tool's answer as data. Throws its words on an error. */
async function call([tool, input], key) {
  const answer = await mcp.call(tool, input, { session: key ?? 0 });
  if (answer.isError) throw new Error(`${tool}: ${jsonOf(answer)?.message ?? textOf(answer)}`);
  return jsonOf(answer) ?? {};
}

/** The verdict of an activation call: SAP's refusal is one, any other error is thrown. An activation SAP runs on its own is waited for by its id. */
async function activated(request) {
  const [tool] = request;
  const answer = await mcp.call(request[0], request[1], { session: 0 });
  const said = jsonOf(answer) ?? {};
  if (answer.isError && said.origin !== 'refusal' && said.still_inactive === undefined) throw new Error(`${tool}: ${said.message ?? textOf(answer)}`);
  if (said.run_id === undefined) {
    return { activated: !answer.isError && said.activated === true, ...(answer.isError ? { refused: said.message } : {}), messages: said.messages ?? [], still_inactive: said.still_inactive };
  }
  let status = 'running';
  // SAP holds each read until the run ends.
  while (status === 'running') status = (await call(TOOLS.runStatus(said.run_id))).status;
  const results = await call(TOOLS.runResults(said.run_id));
  const messages = results.messages ?? [];
  if (results.activated === true) return { activated: true, messages, still_inactive: undefined };
  // The run's results name no refusal of their own: SAP's errors are its words.
  const errors = messages.filter((each) => each.type === 'E').map((each) => each.text);
  return { activated: false, refused: errors.join('; ') || 'SAP activated nothing and named no error', messages, still_inactive: undefined };
}

const type = String(args.type ?? '').trim().toUpperCase();
const name = String(args.name ?? '').trim().toUpperCase();
if (type === '' || name === '') throw new Error('type and name are required');

const mainOf = (code) => String(code).split('/')[0].toUpperCase();

/** The code SAP lists text elements by, whatever object they belong to. */
const TEXT_ELEMENTS = 'PROG/PX';

/** Whether the list's `row` is the object asked for, or a part of it. */
function ofTheObject(row) {
  const parent = row.parent?.toUpperCase();
  const own = row.name.toUpperCase() === name;
  if (row.type.toUpperCase() === TEXT_ELEMENTS) {
    // A program's text elements have its name; a class's or a function group's have the name of its generated program.
    return mainOf(type) === 'PROG' ? own : parent === name && !own;
  }
  if (type.includes('/') && row.type.toUpperCase() === type && own) return true;
  return mainOf(row.type) === mainOf(type) && (parent === name || (own && parent === undefined));
}

/** A row of the list by its type, name and parent. SAP names a method by its class, filled with blanks, and its own name: the class is the parent, the name the method's own. */
function partOf({ type: code, name: listed, parentName: parent }) {
  if (parent === undefined) return { type: code, name: listed };
  const method = code.startsWith('CLAS/OM') && listed.startsWith(parent);
  return { type: code, name: method ? listed.slice(parent.length).trim() : listed, parent };
}

/** The inactive parts of the object, as SAP lists them now. */
async function inactiveParts() {
  const listed = (await call(TOOLS.inactive())).objects ?? [];
  return listed.map(partOf).filter(ofTheObject);
}

const parts = await inactiveParts();
if (parts.length === 0) {
  return { activated: [], routes: ['adt'], note: `SAP lists nothing of ${type} ${name} as inactive: nothing was sent` };
}
const verdict = await activated(TOOLS.activate(parts));
// The activation answers what it left inactive; where it answered none, the list says it.
const left = verdict.still_inactive === undefined ? await inactiveParts() : verdict.still_inactive.filter(ofTheObject);
const same = (one, other) => one.type === other.type && one.name === other.name && one.parent === other.parent;
return {
  ...(left.length === 0 ? {} : { still_inactive: left }),
  activated: parts.filter((part) => !left.some((each) => same(each, part))),
  ...(verdict.refused === undefined ? {} : { refused: verdict.refused }),
  ...(verdict.messages.length === 0 ? {} : { messages: verdict.messages }),
  routes: ['adt'],
};
