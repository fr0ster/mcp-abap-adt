/**
 * @script read-version-history
 * @description Reads the version history ADT does not serve from SAP's version directory
 * and, on request, one version's code; stores it in session resources, returns the index.
 * @input {
 *   "type": "object",
 *   "description": "Reads the version history ADT does not serve (a package, a view, a message class, an enhancement implementation, a data element or a domain where the version tools list none, …): the version directory lists the versions (SVRS_GET_VERSION_DIRECTORY_46 in the helper class) and, when asked, one version's code is read — a program include (REPS) with SVRS_GET_REPS_FROM_OBJECT; an enhancement implementation (ENHO), any version, the way SAP's own version compare reads it (CL_ENH_FACTORY=>GET_ENHANCEMENT with that versno, then GET_DATA): a class enhancement's E and EIMP includes and a summary of what it adds, a hook implementation's sources by position, a BAdI implementation's BAdIs, classes, flags and filter values, an interface enhancement's methods, attributes and events, a function group enhancement's parameters per function module, a Web Dynpro enhancement's controllers, new code and views; a data element (DTED) or a domain (DOMD), any version, with SVRS_GET_VERSION_DTED_40 / SVRS_GET_VERSION_DOMD_40, rendered as text: a data element's domain, type, length, decimals and texts by language (description, short, medium, long and heading labels), a domain's type, length, decimals, conversion exit, value table, descriptions and fixed values with their texts. The version directory is read with the SQL read where the server serves it (VRSD), and a program include's version over the run's RFC destination with SVRS_GET_VERSION_REPS_40 where allowed: then no class is created. Everything else runs inside a temporary helper class, only where the server allows temporary objects (--allow-workaround; else it says so and creates nothing): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. The executable form of the version-history workaround. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RVH_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there. In the helper class, SVRS_GET_REPS_FROM_OBJECT reads a REPS version. An ENHO version gives, by its tool: a class enhancement its E include (built by CL_ENH_TOOL_CLASS=>GET_ENHINCINX_AND_EINCLUDE, which writes nothing), its EIMP include and a summary; a hook implementation each implementation's spot, position and source; a BAdI implementation its spot and each implementation's BAdI definition, implementing class, active and is_default flags and filter values; an interface enhancement its added attributes, methods with their parameters, and events; a function group enhancement each function module with the parameters it adds, by kind (importing, exporting, changing, tables); a Web Dynpro enhancement its controllers with their new code (code_body) and its views; these rows come component by component (RTTI), a table as its row count (<name>_count); any other tool (a Web Dynpro configuration enhancement) is named alone. A DTED or DOMD version (0 the active one, read from the dictionary) is written row by row of DD04V and DD04TV, or DD01V, DD01TV, DD07V and DD07TV: a data element's domain, type, length, decimals, output length, the flags that are set (conversion exit, value table, parameter ID, search help, change document, original language), who changed it last and its texts per language with their lengths; a domain's type, length, decimals, output length, conversion exit, value table and other set flags, who changed it last, its descriptions per language and its fixed values, each a value or an interval with its texts per language. Both modules only read. A definition is missing where SAP keeps no such version, the object has only inactive or deleted forms, or SAP stored the version empty. A directory that lists none is an empty list with a note, and a version asked for is read all the same.",
 *   "properties": {
 *     "name": {"type": "string", "description": "The object's name as the version directory (VRSD) keeps it: a program include padded with = as SAP pads it, a class enhancement by its own name."},
 *     "type": {"type": "string", "description": "The version object type (VRSD-OBJTYPE): DTED data element, DOMD domain, DEVC package, VIED view, TABD table, MSAD message class, MESS message, ENHO enhancement implementation, REPS program or include source; DTEL, DOMA, VIEW, TABL and MSAG are taken for theirs."},
 *     "version": {"type": ["integer", "string"], "description": "A version to read (0 or 'active': the active one): its code for REPS and ENHO, its definition as text for DTED and DOMD; any other type is refused."}
 *   },
 *   "required": ["name", "type"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { name, type, versions: [{ version, request, author, date, time }], note?, code?: [{ include, version, lines } or { include, version, missing }], enhancement?, definition?: { version, lines } or { version, missing }, routes, class_name?, deleted?, delete_failed? }: the versions as the directory lists them (0 the active one), with a plain note when there is none; a version asked for is read also then; code holds a REPS include's lines, a class enhancement's E and EIMP includes, or a hook implementation's sources ({ hook, spot, position, version, lines }); enhancement says the ENHO's tool and, for a class enhancement, its summary (class, attributes, pre_methods, post_methods, overwrite_methods, new_methods, types, events, interfaces), and for the other rendered tools their rows field by field; definition is a data element's or domain's version as lines of text, or why it is missing; routes are those it was read by: sql the versions, rfc a version of an include, temporary-class where the helper class read it; class_name is the helper class, where one was made, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name. It is stored unit by unit, the version list, each code entry, the enhancement and the definition a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the helper class) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "name": {"type": "string"},
 *     "type": {"type": "string"},
 *     "routes": {"type": "array", "items": {"enum": ["sql", "rfc", "temporary-class"]}},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"},
 *     "note": {"type": "string"}
 *   },
 *   "required": ["routes", "stored_in", "resources", "next", "counts", "stored", "name", "type"]
 * }
 * @purpose Reads the version history of objects the version tools leave out, and one version's code or definition when asked.
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @calls [HandlerGetData]
 * @calls HandlerResource write
 * @rfc [SVRS_GET_VERSION_REPS_40]
 * @route sql: tool HandlerGetData; when the version directory alone
 * @route sql+rfc: tool HandlerGetData, rfc SVRS_GET_VERSION_REPS_40; when a version of a program include (REPS)
 * @route temporary-class: temporary-class
 * @kind onprem
 * @tables VRSD
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-version-history';

/** The units the result is stored in: the version directory, each code read, the enhancement, the definition. */
const UNITS = {
  versions: {
    list: false,
    unit: () => 'versions',
    holds: (versions) => `the ${versions.length} versions the version directory lists`,
  },
  code: {
    list: true,
    unit: (code) => (code.include === undefined ? `hook ${code.hook} ${code.position ?? ''}`.trimEnd() : `include ${code.include}`),
    holds: (code) =>
      `${code.include === undefined ? `hook implementation ${code.hook}` : `include ${code.include}`}, version ${code.version}: ${code.lines === undefined ? `missing, ${oneLine(code.missing ?? 'not read')}` : `${code.lines.length} lines`}`,
  },
  enhancement: {
    list: false,
    unit: () => 'enhancement',
    holds: (enhancement) => `what the enhancement implementation holds (${oneLine(enhancement.tool ?? 'its tool')})${enhancement.missing === undefined ? '' : `: missing, ${oneLine(enhancement.missing ?? 'not read')}`}`,
  },
  definition: {
    list: false,
    unit: () => 'definition',
    holds: (definition) => `the definition of version ${definition.version}: ${definition.lines === undefined ? `missing, ${oneLine(definition.missing ?? 'not read')}` : `${definition.lines.length} lines of text`}`,
  },
};

/**
 * The answer (the library README, "What a script answers"): the result
 * stored unit by unit, each unit of `UNITS` (a member of a list field, or a
 * whole field) a session resource of its own, so a broad read is never
 * refused whole by the store's bound of one resource; and an index of the
 * units, each with its resource's URI and a line saying what it holds. The
 * model is answered the index, the counts and the run's facts (its routes,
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
    next: parts.map((part) => ({ read: part.uri, for: `the units it lists, each with the URI of the resource holding it: read the ones you need with HandlerResource read` })),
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
  if (entries.length < 2) throw new Error(`HandlerResource write refused the index of ${SCRIPT}'s result: ${written.refused}`);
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
  const answer = await mcp.call('HandlerResource', { action: 'write', kind: 'transfer', text, description, mime_type: 'application/json' }, { session: key });
  const words = answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
  if (!answer.isError) return { uri: JSON.parse(words).uri };
  const refusal = words.startsWith('{') ? JSON.parse(words) : undefined;
  if (refusal?.error === 'resource_too_large') return { refused: String(refusal.message ?? refusal.error) };
  throw new Error(`HandlerResource write: ${words}`);
}

/** `text` on one line: its line breaks as blanks. */
function oneLine(text) {
  return String(text).split('\r').join(' ').split('\n').join(' ');
}

/** The TADIR types taken for their version object type. */
const VERSION_TYPE_OF = { DTEL: 'DTED', DOMA: 'DOMD', VIEW: 'VIED', TABL: 'TABD', MSAG: 'MSAD' };

/** Whether `character` is an upper-case letter or a digit. */
function letterOrDigit(character) {
  return (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9');
}

/** Whether `text` is a name the directory keeps: letters, digits, _ / = $ - and spaces, at most 110. */
function plainName(text) {
  if (text.trim() === '' || text.length > 110) return false;
  for (const character of text) {
    if (letterOrDigit(character)) continue;
    if ('_/=$- '.includes(character)) continue;
    return false;
  }
  return true;
}

const name = String(args.name ?? '').trim().toUpperCase();
if (!plainName(name)) {
  throw new Error('name must be the object name the version directory keeps: letters, digits, _ / = $ - and spaces');
}
const asked = String(args.type ?? '').toUpperCase();
const type = VERSION_TYPE_OF[asked] ?? asked;
if (type.length === 0 || type.length > 4 || ![...type].every(letterOrDigit)) {
  throw new Error('type must be a version object type (VRSD-OBJTYPE): up to 4 letters and digits, as DTED, DOMD, DEVC, ENHO, REPS');
}

/** The version to read the code of: a number 0 … 99999, or undefined. */
function versionOf(value) {
  if (value === undefined || value === null) return undefined;
  if (String(value).toLowerCase() === 'active') return 0;
  const text = String(value);
  if (text === '' || text.length > 5 || ![...text].every((character) => character >= '0' && character <= '9')) {
    throw new Error("version must be a version number (0 … 99999) or 'active'");
  }
  return Number(text);
}
const version = versionOf(args.version);
/** The types whose version the script reads: the code of REPS and ENHO, the definition of DTED and DOMD. */
const READABLE = ['REPS', 'ENHO', 'DTED', 'DOMD'];
if (version !== undefined && !READABLE.includes(type)) {
  throw new Error(`version: the script reads a version only for REPS, ENHO, DTED and DOMD, not for ${type}; the versions are listed without it`);
}
if (type === 'ENHO' && name.length > 30) {
  throw new Error('an enhancement implementation name has at most 30 characters');
}
/** The REPS include whose code is read. */
const includes = version === undefined || type !== 'REPS' ? [] : [name];
const versionText = String(version ?? 0).padStart(5, '0');
/** A class enhancement's two includes: its name padded with = to 30, then E (declarations, hooks) and EIMP (method bodies). */
const declarations = `${name.padEnd(30, '=')}E`;
const implementations = `${name.padEnd(30, '=')}EIMP`;
/** The ENHO tools the script renders. */
const RENDERED = ['CLASENH', 'HOOK_IMPL', 'BADI_IMPL', 'INTFENH', 'FUGRENH', 'WDYENH'];

/**
 * Where and under which name a temporary helper class may be created: the
 * server's rule (`--allow-workaround`), as `mcp.temporaryObjects`
 * tells it. Without the permission no class is created.
 */
const temporary = mcp.temporaryObjects;

/** The way through a temporary helper class, as a lacking read names it. */
const HELPER_WAY = 'a temporary helper class (start the server with --allow-workaround)';

/** Whether `module` can be called here: an RFC destination whose allow list holds it. */
const callable = (module) => mcp.rfc.connected && mcp.rfc.modules.includes(module);

/** The error of a read with no way here: what it needs, and each way it could take. */
function lacking(need, ways) {
  return new Error(`${need}: this read needs ${ways.join(', or ')}; none is there, so nothing was read and nothing was created`);
}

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

/** `YYYYMMDD` as `YYYY-MM-DD`, `HHMMSS` as `HH:MM:SS`; anything else as it came. */
function dateOf(text) {
  const plain = String(text ?? '');
  return plain.length === 8 ? `${plain.slice(0, 4)}-${plain.slice(4, 6)}-${plain.slice(6)}` : plain;
}
function timeOf(text) {
  const plain = String(text ?? '');
  return plain.length === 6 ? `${plain.slice(0, 2)}:${plain.slice(2, 4)}:${plain.slice(4)}` : plain;
}

/** One version of the directory, from its fields as text. */
function versionEntry(versno, request, author, date, time) {
  return {
    version: Number(versno),
    request: String(request ?? '').trim(),
    author: String(author ?? '').trim(),
    date: dateOf(String(date ?? '').trim()),
    time: timeOf(String(time ?? '').trim()),
  };
}

/** The result, once the versions and the content are known: a version asked for is answered whatever the directory lists. */
function answerOf(versions, code, enhancement, definition) {
  const answer = { name, type, versions };
  if (versions.length === 0) {
    answer.note = `The version directory lists no version of ${type} ${name}.`;
  }
  if (version !== undefined && DDIC_READ[type] === undefined) answer.code = code;
  if (enhancement !== undefined && version !== undefined) answer.enhancement = enhancement;
  if (definition !== undefined && version !== undefined) answer.definition = definition;
  return answer;
}

// ---------------------------------------------------------------------------
// The helper class: the function modules, called from its main method.

// A name that says what it is, unlikely to meet another's: 8 hex digits.
let suffix = '';
for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
const className = `${temporary.prefix}RVH_${suffix}`;
const lower = className.toLowerCase();

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RVH:';

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** The ABAP that reads one include's version with SVRS_GET_REPS_FROM_OBJECT and writes its lines. */
function includeRead(include) {
  return [
    `    include_name = ${literal(include)}.`,
    '    CLEAR: repos_tab, trdir_tab, vsmodisrc, vsmodilog.',
    "    CALL FUNCTION 'SVRS_GET_REPS_FROM_OBJECT'",
    '      EXPORTING object_name = include_name object_type = reps versno = versno',
    '      TABLES repos_tab = repos_tab trdir_tab = trdir_tab vsmodisrc = vsmodisrc vsmodilog = vsmodilog',
    '      EXCEPTIONS no_version = 1 OTHERS = 2.',
    `    out->write( |${MARK}I{ include_name }| ).`,
    '    IF sy-subrc <> 0.',
    `      out->write( |${MARK}MISSING no such version (sy-subrc { sy-subrc })| ).`,
    '    ELSE.',
    '      LOOP AT repos_tab INTO line.',
    `        out->write( |${MARK}L{ line-line }| ).`,
    '      ENDLOOP.',
    '    ENDIF.',
  ];
}

/** The ABAP that writes a method-key table of the class enhancement's data as `C<kind>;<method>` lines. */
function methodKeys(table, kind) {
  return [
    `      LOOP AT class_data-${table} INTO method_key.`,
    `        out->write( |${MARK}C${kind};{ method_key-methkey-cmpname }| ).`,
    '      ENDLOOP.',
  ];
}

/** A function group enhancement's parameter tables per function, by kind. */
const FUGR_PARAMETERS = {
  importing: 'enhimport_visual',
  exporting: 'enhexport_visual',
  changing: 'enhchange_visual',
  tables: 'enhtables_visual',
};

/**
 * The ABAP that reads one version of an enhancement implementation the way
 * SAP's own version compare does (ENH_ENHO_COMPARE_VERSIONS):
 * CL_ENH_FACTORY=>GET_ENHANCEMENT with that versno, then GET_DATA into the
 * structure of its tool. A class enhancement writes its E include, built by
 * CL_ENH_TOOL_CLASS=>GET_ENHINCINX_AND_EINCLUDE from that data (it writes
 * nothing to the database), its EIMP include and a summary; a hook
 * implementation (GET_HOOK_IMPLS of that version) writes each
 * implementation's spot, position and source; any
 * other tool only its name.
 */
function enhancementRead() {
  return [
    `    DATA enhancement_name TYPE enhname VALUE ${literal(name)}.`,
    '    DATA tool TYPE REF TO if_enh_tool.',
    '    DATA enhancement_object TYPE REF TO if_enh_object.',
    '    DATA tool_type TYPE enhtooltype.',
    '    DATA class_data TYPE enhclassmethdata.',
    '    DATA class_tool TYPE REF TO cl_enh_tool_class.',
    '    DATA index_rows TYPE enhincinx_it.',
    '    DATA declaration_lines TYPE rswsourcet.',
    '    DATA access_flag TYPE char1.',
    '    DATA post_flag TYPE char1.',
    '    DATA source_line TYPE string.',
    '    DATA attribute TYPE enhclassattrib.',
    '    DATA method_key TYPE enhamethkeys.',
    '    DATA hook_data TYPE enh_hook_admin.',
    '    DATA hook_tool TYPE REF TO cl_enh_tool_hook_impl.',
    '    DATA hook_impls TYPE enh_hook_impl_it.',
    '    DATA hook TYPE enh_hook_impl.',
    '    DATA refused TYPE REF TO cx_root.',
    '    DATA badi_data TYPE enh_badi_main.',
    '    DATA badi_implementation TYPE enh_badi_impl_data.',
    '    DATA badi_filter_value TYPE enh_badiimpl_filter_value.',
    '    DATA interface_method TYPE enhmeth.',
    '    DATA method_parameter TYPE enhmethparam.',
    '    DATA interface_event TYPE enhevent_data.',
    '    DATA fugr_data TYPE enhfugrdata.',
    '    DATA fugr_function TYPE enhfugrfuncdata.',
    '    DATA fugr_parameter TYPE rsfbpara.',
    '    DATA wdy_data TYPE enhwdyn.',
    '    DATA wdy_controller TYPE enhwdyc.',
    '    DATA wdy_component TYPE wdy_ctlr_compo.',
    '    DATA wdy_code TYPE wdy_enh_new_code.',
    '    DATA wdy_view TYPE enhwdyv.',
    '    FIELD-SYMBOLS <new_method> TYPE any.',
    '    FIELD-SYMBOLS <component> TYPE any.',
    '    TRY.',
    '        tool = cl_enh_factory=>get_enhancement( enhancement_id = enhancement_name versno = versno',
    '                                                run_dark = abap_true bypassing_buffer = abap_true ).',
    '        enhancement_object ?= tool.',
    '        tool_type = tool->get_tool( ).',
    `        out->write( |${MARK}T{ tool_type }| ).`,
    '        CASE tool_type.',
    "          WHEN 'CLASENH'.",
    "            enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = class_data ).",
    '            class_tool ?= tool.',
    '            cl_enh_tool_class=>get_enhincinx_and_einclude(',
    "              EXPORTING enhname = enhancement_name version = 'A' enho_data = class_data enho_ref = class_tool",
    '              IMPORTING tab_enhincinx = index_rows tab_einclude = declaration_lines',
    '                        flag_access_pri_pro = access_flag flag_new_post_meths = post_flag ).',
    `            out->write( |${MARK}I${declarations}| ).`,
    '            LOOP AT declaration_lines INTO source_line.',
    `              out->write( |${MARK}L{ source_line }| ).`,
    '            ENDLOOP.',
    `            out->write( |${MARK}I${implementations}| ).`,
    '            LOOP AT class_data-enh_eimpsource INTO source_line.',
    `              out->write( |${MARK}L{ source_line }| ).`,
    '            ENDLOOP.',
    `            out->write( |${MARK}Cclass;{ class_data-clsname }| ).`,
    '            LOOP AT class_data-enh_attributes INTO attribute.',
    `              out->write( |${MARK}Cattribute;{ attribute-cmpname }| ).`,
    '            ENDLOOP.',
    ...methodKeys('enh_premethodes', 'pre'),
    ...methodKeys('enh_postmethodes', 'post'),
    ...methodKeys('enh_owrmethodes', 'overwrite'),
    '            LOOP AT class_data-enh_newmethodes ASSIGNING <new_method>.',
    "              ASSIGN COMPONENT 'CMPNAME' OF STRUCTURE <new_method> TO <component>.",
    '              IF sy-subrc <> 0.',
    "                ASSIGN COMPONENT 'METHKEY-CMPNAME' OF STRUCTURE <new_method> TO <component>.",
    '              ENDIF.',
    '              IF sy-subrc = 0.',
    `                out->write( |${MARK}Cnew;{ <component> }| ).`,
    '              ELSE.',
    `                out->write( |${MARK}Cnew;?| ).`,
    '              ENDIF.',
    '            ENDLOOP.',
    `            out->write( |${MARK}K{ lines( class_data-enh_types ) };{ lines( class_data-enh_events ) };{ lines( class_data-enh_implementings ) }| ).`,
    "          WHEN 'HOOK_IMPL'.",
    "            enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = hook_data ).",
    `            out->write( |${MARK}H{ hook_data-org_main_type } { hook_data-org_main_name };{ hook_data-programname }| ).`,
    '            hook_tool ?= tool.',
    "            hook_impls = hook_tool->get_hook_impls( version = 'A' ).",
    '            LOOP AT hook_impls INTO hook.',
    `              out->write( |${MARK}P{ hook-id };{ hook-spotname };{ hook-full_name }| ).`,
    '              LOOP AT hook-source INTO source_line.',
    `                out->write( |${MARK}L{ source_line }| ).`,
    '              ENDLOOP.',
    '            ENDLOOP.',
    "          WHEN 'BADI_IMPL'.",
    "            enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = badi_data ).",
    `            out->write( |${MARK}Cspot;{ badi_data-spot_name }| ).`,
    '            LOOP AT badi_data-impl_data INTO badi_implementation.',
    '              write_row( kind = `implementations` row = badi_implementation out = out ).',
    '              LOOP AT badi_implementation-filter_values INTO badi_filter_value.',
    '                write_row( kind = `implementations.filter_values` row = badi_filter_value out = out ).',
    '              ENDLOOP.',
    '            ENDLOOP.',
    "          WHEN 'INTFENH'.",
    "            enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = class_data ).",
    `            out->write( |${MARK}Cinterface;{ class_data-clsname }| ).`,
    '            LOOP AT class_data-enh_attributes INTO attribute.',
    '              write_row( kind = `attributes` row = attribute out = out ).',
    '            ENDLOOP.',
    '            LOOP AT class_data-enh_methodes INTO interface_method.',
    '              write_row( kind = `methods` row = interface_method out = out ).',
    '              LOOP AT interface_method-enhparams INTO method_parameter.',
    '                write_row( kind = `methods.parameters` row = method_parameter out = out ).',
    '              ENDLOOP.',
    '            ENDLOOP.',
    '            LOOP AT class_data-enh_events INTO interface_event.',
    '              write_row( kind = `events` row = interface_event out = out ).',
    '            ENDLOOP.',
    "          WHEN 'FUGRENH'.",
    "            enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = fugr_data ).",
    `            out->write( |${MARK}Cfunction_group;{ fugr_data-fugr }| ).`,
    '            LOOP AT fugr_data-enh_fubas INTO fugr_function.',
    '              write_row( kind = `functions` row = fugr_function out = out ).',
    ...Object.entries(FUGR_PARAMETERS).flatMap(([kind, table]) => [
      `              LOOP AT fugr_function-${table} INTO fugr_parameter.`,
      `                write_row( kind = \`functions.${kind}\` row = fugr_parameter out = out ).`,
      '              ENDLOOP.',
    ]),
    '            ENDLOOP.',
    "          WHEN 'WDYENH'.",
    "            enhancement_object->get_data( EXPORTING version = 'A' IMPORTING data = wdy_data ).",
    `            out->write( |${MARK}Ccomponent;{ wdy_data-component_name }| ).`,
    '            LOOP AT wdy_data-controller_data INTO wdy_controller.',
    '              write_row( kind = `controllers` row = wdy_controller out = out ).',
    '              LOOP AT wdy_controller-controller_components INTO wdy_component.',
    '                write_row( kind = `controllers.components` row = wdy_component out = out ).',
    '              ENDLOOP.',
    '              LOOP AT wdy_controller-ctlr_compo_enhancements INTO wdy_code.',
    '                write_row( kind = `controllers.code` row = wdy_code out = out ).',
    '              ENDLOOP.',
    '            ENDLOOP.',
    '            LOOP AT wdy_data-view_data INTO wdy_view.',
    '              write_row( kind = `views` row = wdy_view out = out ).',
    '            ENDLOOP.',
    '        ENDCASE.',
    '      CATCH cx_root INTO refused.',
    `        out->write( |${MARK}REFUSED { refused->get_text( ) }| ).`,
    '    ENDTRY.',
  ];
}
/** The version function module of each dictionary type and the tables it fills, each written row by row. */
const DDIC_READ = {
  DTED: { function: 'SVRS_GET_VERSION_DTED_40', tables: ['dd04v', 'dd04tv'] },
  DOMD: { function: 'SVRS_GET_VERSION_DOMD_40', tables: ['dd01v', 'dd01tv', 'dd07v', 'dd07tv'] },
};

/**
 * The ABAP that reads one version of a data element or a domain with its
 * SVRS version function module (version 0 reads the active one), writes
 * `Y<sy-subrc>` and then each row of the tables it filled, field by field.
 */
function ddicRead() {
  const { function: module, tables } = DDIC_READ[type];
  return [
    ...tables.flatMap((table) => [
      `    DATA ${table}_tab TYPE STANDARD TABLE OF ${table} WITH DEFAULT KEY.`,
      `    DATA ${table}_row TYPE ${table}.`,
    ]),
    `    CALL FUNCTION '${module}'`,
    '      EXPORTING object_name = objname versno = versno',
    `      TABLES ${tables.map((table) => `${table}_tab = ${table}_tab`).join(' ')}`,
    '      EXCEPTIONS no_version = 1 system_failure = 2 communication_failure = 3 OTHERS = 4.',
    `    out->write( |${MARK}Y{ sy-subrc }| ).`,
    ...tables.flatMap((table) => [
      `    LOOP AT ${table}_tab INTO ${table}_row.`,
      `      write_row( kind = \`${table}\` row = ${table}_row out = out ).`,
      '    ENDLOOP.',
    ]),
  ];
}

/** The ABAP that reads the asked version's content, by type. */
function contentRead() {
  if (version === undefined) return [];
  if (type === 'ENHO') return enhancementRead();
  if (DDIC_READ[type] !== undefined) return ddicRead();
  return includes.flatMap(includeRead);
}

/**
 * The helper class's own method: one row of an enhancement's or a
 * dictionary version's data, each
 * elementary component that is not initial as a `D<name>=<value>` line (a
 * text holding line breaks as one `D<name>+=<line>` per line), each table as
 * its row count (`D<name>#=<n>`); structures, references and binary values
 * are left out. Read through RTTI, so a component SAP adds in a later
 * release is written too.
 */
const WRITE_ROW = [
  '  METHOD write_row.',
  '    DATA description TYPE REF TO cl_abap_structdescr.',
  '    DATA component TYPE abap_compdescr.',
  '    DATA text TYPE string.',
  '    DATA pieces TYPE STANDARD TABLE OF string WITH EMPTY KEY.',
  '    DATA piece TYPE string.',
  '    FIELD-SYMBOLS <value> TYPE any.',
  '    FIELD-SYMBOLS <rows> TYPE ANY TABLE.',
  '    description ?= cl_abap_typedescr=>describe_by_data( row ).',
  `    out->write( |${MARK}W{ kind }| ).`,
  '    LOOP AT description->components INTO component.',
  '      ASSIGN COMPONENT component-name OF STRUCTURE row TO <value>.',
  '      IF sy-subrc <> 0.',
  '        CONTINUE.',
  '      ENDIF.',
  '      CASE component-type_kind.',
  '        WHEN cl_abap_typedescr=>typekind_table.',
  '          ASSIGN <value> TO <rows>.',
  `          out->write( |${MARK}D{ component-name }#={ lines( <rows> ) }| ).`,
  '        WHEN cl_abap_typedescr=>typekind_struct1 OR cl_abap_typedescr=>typekind_struct2',
  '          OR cl_abap_typedescr=>typekind_xstring OR cl_abap_typedescr=>typekind_hex',
  '          OR cl_abap_typedescr=>typekind_dref OR cl_abap_typedescr=>typekind_oref.',
  '          CONTINUE.',
  '        WHEN OTHERS.',
  '          IF <value> IS INITIAL.',
  '            CONTINUE.',
  '          ENDIF.',
  '          text = |{ <value> }|.',
  '          IF text CS cl_abap_char_utilities=>newline.',
  '            SPLIT text AT cl_abap_char_utilities=>newline INTO TABLE pieces.',
  '            LOOP AT pieces INTO piece.',
  `              out->write( |${MARK}D{ component-name }+={ piece }| ).`,
  '            ENDLOOP.',
  '          ELSE.',
  `            out->write( |${MARK}D{ component-name }={ text }| ).`,
  '          ENDIF.',
  '      ENDCASE.',
  '    ENDLOOP.',
  '  ENDMETHOD.',
];

const source = [
  `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
  '  PUBLIC SECTION.',
  '    INTERFACES if_oo_adt_classrun.',
  '  PRIVATE SECTION.',
  '    METHODS write_row IMPORTING kind TYPE string row TYPE any out TYPE REF TO if_oo_adt_classrun_out.',
  'ENDCLASS.',
  '',
  `CLASS ${lower} IMPLEMENTATION.`,
  '  METHOD if_oo_adt_classrun~main.',
  '    DATA lversno_list TYPE STANDARD TABLE OF vrsn WITH DEFAULT KEY.',
  '    DATA version_list TYPE STANDARD TABLE OF vrsd WITH DEFAULT KEY.',
  '    DATA repos_tab TYPE STANDARD TABLE OF abaptxt255 WITH DEFAULT KEY.',
  '    DATA trdir_tab TYPE STANDARD TABLE OF trdir WITH DEFAULT KEY.',
  '    DATA vsmodisrc TYPE STANDARD TABLE OF smodisrc WITH DEFAULT KEY.',
  '    DATA vsmodilog TYPE STANDARD TABLE OF smodilog WITH DEFAULT KEY.',
  '    DATA entry TYPE vrsd.',
  '    DATA line TYPE abaptxt255.',
  `    DATA objname TYPE vrsd-objname VALUE ${literal(name)}.`,
  `    DATA objtype TYPE vrsd-objtype VALUE ${literal(type)}.`,
  "    DATA reps TYPE vrsd-objtype VALUE 'REPS'.",
  `    DATA versno TYPE vrsd-versno VALUE ${literal(versionText)}.`,
  '    DATA include_name TYPE vrsd-objname.',
  "    CALL FUNCTION 'SVRS_GET_VERSION_DIRECTORY_46'",
  '      EXPORTING objname = objname objtype = objtype',
  '      TABLES lversno_list = lversno_list version_list = version_list',
  '      EXCEPTIONS no_entry = 1 OTHERS = 2.',
  '    IF sy-subrc > 1.',
  `      out->write( |${MARK}FAILED { sy-subrc }| ).`,
  '      RETURN.',
  '    ENDIF.',
  '    LOOP AT version_list INTO entry.',
  `      out->write( |${MARK}V{ entry-versno };{ entry-korrnum };{ entry-author };{ entry-datum };{ entry-zeit }| ).`,
  '    ENDLOOP.',
  ...contentRead(),
  `    out->write( |${MARK}END| ).`,
  '  ENDMETHOD.',
  ...WRITE_ROW,
  'ENDCLASS.',
].join('\n');

/** The summary of a class enhancement, its lists empty. */
function classSummary() {
  return {
    tool: 'CLASENH',
    class: '',
    attributes: [],
    pre_methods: [],
    post_methods: [],
    overwrite_methods: [],
    new_methods: [],
    types: 0,
    events: 0,
    interfaces: 0,
  };
}

/** The summary list a `C<kind>` line goes to. */
const SUMMARY_LIST = {
  attribute: 'attributes',
  pre: 'pre_methods',
  post: 'post_methods',
  overwrite: 'overwrite_methods',
  new: 'new_methods',
};

/**
 * A `<NAME>=<value>` line into `target`: the name in lower case; `<NAME>#`
 * a table's row count (`<name>_count`), `<NAME>+` one line of a text that
 * held line breaks (`<name>`, a list).
 */
function fieldInto(target, text) {
  const equals = text.indexOf('=');
  if (equals === -1) return;
  const name = text.slice(0, equals).toLowerCase();
  const value = text.slice(equals + 1);
  if (name.endsWith('#')) {
    target[`${name.slice(0, -1)}_count`] = Number(value);
  } else if (name.endsWith('+')) {
    const key = name.slice(0, -1);
    target[key] = target[key] ?? [];
    target[key].push(value.endsWith('\r') ? value.slice(0, -1) : value);
  } else {
    target[name] = value;
  }
}

/** The versions, the code, the enhancement and the dictionary rows the class wrote; a FAILED mark or no END mark is an error. */
function readOutput(output) {
  const versions = [];
  const code = [];
  let current;
  let enhancement;
  let dictionary;
  let row;
  let ended = false;
  for (const raw of String(output).split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('FAILED')) {
      throw new Error(`SVRS_GET_VERSION_DIRECTORY_46 failed (sy-subrc ${rest.slice(6).trim()})`);
    } else if (rest.startsWith('V')) {
      const [versno, request, author, date, time] = rest.slice(1).split(';');
      versions.push(versionEntry(versno, request, author, date, time));
    } else if (rest.startsWith('T')) {
      const tool = rest.slice(1).trim();
      enhancement = tool === 'CLASENH' ? classSummary() : { tool };
      if (!RENDERED.includes(tool)) {
        enhancement.note = `The script does not render a ${tool} enhancement yet: its versions are listed, its content is not read.`;
      }
    } else if (rest.startsWith('REFUSED')) {
      enhancement = { missing: rest.slice(7).trim() };
    } else if (rest.startsWith('C') && enhancement !== undefined) {
      const [kind, item] = rest.slice(1).split(';');
      const value = String(item ?? '').trim();
      if (enhancement.tool !== 'CLASENH') enhancement[kind] = value;
      else if (kind === 'class') enhancement.class = value;
      else if (SUMMARY_LIST[kind] !== undefined) enhancement[SUMMARY_LIST[kind]].push(value);
    } else if (rest.startsWith('Y')) {
      dictionary = { subrc: Number(rest.slice(1).trim()), rows: {} };
    } else if (rest.startsWith('W') && dictionary !== undefined) {
      row = {};
      const table = rest.slice(1).trim();
      dictionary.rows[table] = dictionary.rows[table] ?? [];
      dictionary.rows[table].push(row);
    } else if (rest.startsWith('W') && enhancement !== undefined) {
      row = {};
      const kind = rest.slice(1).trim();
      const dot = kind.indexOf('.');
      if (dot === -1) {
        enhancement[kind] = enhancement[kind] ?? [];
        enhancement[kind].push(row);
      } else {
        const parents = enhancement[kind.slice(0, dot)] ?? [];
        const parent = parents[parents.length - 1];
        if (parent !== undefined) {
          const child = kind.slice(dot + 1);
          parent[child] = parent[child] ?? [];
          parent[child].push(row);
        }
      }
    } else if (rest.startsWith('D') && row !== undefined) {
      fieldInto(row, rest.slice(1));
    } else if (rest.startsWith('K') && enhancement?.tool === 'CLASENH') {
      const [types, events, interfaces] = rest.slice(1).split(';');
      enhancement.types = Number(types);
      enhancement.events = Number(events);
      enhancement.interfaces = Number(interfaces);
    } else if (rest.startsWith('H') && enhancement !== undefined) {
      const [enhanced, program] = rest.slice(1).split(';');
      enhancement.enhanced = String(enhanced ?? '').trim();
      enhancement.program = String(program ?? '').trim();
    } else if (rest.startsWith('P')) {
      const text = rest.slice(1);
      const first = text.indexOf(';');
      const second = text.indexOf(';', first + 1);
      current = {
        hook: Number(text.slice(0, first)),
        spot: text.slice(first + 1, second).trim(),
        position: text.slice(second + 1).trim(),
        version: version ?? 0,
        lines: [],
      };
      code.push(current);
    } else if (rest.startsWith('I')) {
      current = { include: rest.slice(1).trim(), version: version ?? 0, lines: [] };
      code.push(current);
    } else if (rest.startsWith('MISSING') && current !== undefined) {
      delete current.lines;
      current.missing = rest.slice(7).trim();
    } else if (rest.startsWith('L') && current?.lines !== undefined) {
      current.lines.push(rest.slice(1));
    } else if (rest.startsWith('END')) {
      ended = true;
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  // A BAdI implementation's flags are written only when set: absent is off.
  if (enhancement?.tool === 'BADI_IMPL') {
    for (const implementation of enhancement.implementations ?? []) {
      implementation.active = implementation.active === 'X';
      implementation.is_default = implementation.is_default === 'X';
    }
  }
  return { versions, code, enhancement, definition: dictionary === undefined ? undefined : definitionOf(dictionary) };
}

// ---------------------------------------------------------------------------
// A data element's or a domain's version, as lines of text.

/** A dictionary number as the row holds it (`000010`, or absent when initial). */
function numberOf(text) {
  return Number(text ?? '0');
}

/** A text in quotes. */
function quoted(text) {
  return `'${text ?? ''}'`;
}

/** The type line of a data element or a domain. */
function typeLine(row) {
  const decimals = numberOf(row.decimals);
  return `Type: ${row.datatype ?? '(none)'}, length ${numberOf(row.leng)}${decimals === 0 ? '' : `, decimals ${decimals}`}, output length ${numberOf(row.outputlen)}`;
}

/** A line for each field of `row` that is set, by its label. */
function setFields(row, labels) {
  const lines = [];
  for (const [field, label] of labels) {
    const value = row[field];
    if (value === undefined || value === '') continue;
    lines.push(value === 'X' ? `${label}: yes` : `${label}: ${value}`);
  }
  return lines;
}

/** Who changed the version last, and when. */
function changedLine(row) {
  if (row.as4user === undefined && row.as4date === undefined) return [];
  return [`Last changed: ${row.as4user ?? '?'}, ${dateOf(row.as4date)} ${timeOf(row.as4time)}`.trim()];
}

/** The rows of `rows` in their language order: the original language first, then as SAP wrote them. */
function byLanguage(rows, original) {
  return [...rows.filter((each) => each.ddlanguage === original), ...rows.filter((each) => each.ddlanguage !== original)];
}

/** A data element's version: its domain, type and flags, then its texts and labels per language. */
function dataElementLines(rows) {
  const main = (rows.dd04v ?? [])[0];
  if (main === undefined) return undefined;
  const lines = [`Data element ${name}`];
  if (main.domname !== undefined) lines.push(`Domain: ${main.domname}`);
  lines.push(typeLine(main));
  lines.push(
    ...setFields(main, [
      ['convexit', 'Conversion exit'],
      ['entitytab', 'Value table'],
      ['memoryid', 'Parameter ID'],
      ['shlpname', 'Search help'],
      ['shlpfield', 'Search help parameter'],
      ['lowercase', 'Lowercase'],
      ['signflag', 'Sign'],
      ['logflag', 'Change document'],
      ['dtelmaster', 'Original language'],
    ]),
  );
  lines.push(...changedLine(main));
  const texts = (rows.dd04tv ?? []).length > 0 ? rows.dd04tv : [main];
  for (const text of byLanguage(texts, main.dtelmaster)) {
    const parts = [];
    if (text.ddtext !== undefined) parts.push(`description ${quoted(text.ddtext)}`);
    for (const [field, label, length] of [
      ['scrtext_s', 'short', 'scrlen1'],
      ['scrtext_m', 'medium', 'scrlen2'],
      ['scrtext_l', 'long', 'scrlen3'],
      ['reptext', 'heading', 'headlen'],
    ]) {
      if (text[field] === undefined) continue;
      const room = main[length];
      parts.push(`${label} ${quoted(text[field])}${room === undefined ? '' : ` (${numberOf(room)})`}`);
    }
    lines.push(`Texts (${text.ddlanguage ?? '?'}): ${parts.length === 0 ? 'none' : parts.join('; ')}`);
  }
  return lines;
}

/** A domain's version: its type and flags, its descriptions per language, then its fixed values with their texts. */
function domainLines(rows) {
  const main = (rows.dd01v ?? [])[0];
  if (main === undefined) return undefined;
  const lines = [`Domain ${name}`, typeLine(main)];
  lines.push(
    ...setFields(main, [
      ['convexit', 'Conversion exit'],
      ['entitytab', 'Value table'],
      ['lowercase', 'Lowercase'],
      ['signflag', 'Sign'],
      ['dommaster', 'Original language'],
    ]),
  );
  lines.push(...changedLine(main));
  const descriptions = (rows.dd01tv ?? []).length > 0 ? rows.dd01tv : [main];
  for (const text of byLanguage(descriptions, main.dommaster)) {
    lines.push(`Description (${text.ddlanguage ?? '?'}): ${quoted(text.ddtext)}`);
  }
  // One fixed value per position: its value or interval from DD07V, its texts per language from DD07TV.
  const positions = [];
  for (const value of rows.dd07v ?? []) {
    if (!positions.some((each) => each.valpos === value.valpos)) positions.push(value);
  }
  if (positions.length === 0) {
    lines.push('Fixed values: none');
    return lines;
  }
  lines.push(`Fixed values (${positions.length}):`);
  for (const value of positions) {
    const texts = (rows.dd07tv ?? []).filter((each) => each.valpos === value.valpos);
    const named = byLanguage(texts.length > 0 ? texts : (rows.dd07v ?? []).filter((each) => each.valpos === value.valpos), main.dommaster)
      .filter((each) => each.ddtext !== undefined)
      .map((each) => `${quoted(each.ddtext)} (${each.ddlanguage ?? '?'})`);
    const shown = value.domvalue_h === undefined ? quoted(value.domvalue_l ?? ' ') : `${quoted(value.domvalue_l ?? ' ')} … ${quoted(value.domvalue_h)}`;
    lines.push(`  ${shown}: ${named.length === 0 ? '(no text)' : named.join(', ')}`);
  }
  return lines;
}

/** The asked version of a data element or a domain: its lines, or why it is missing. */
function definitionOf(dictionary) {
  const asked = version ?? 0;
  if (dictionary.subrc !== 0) {
    const which = asked === 0 ? 'no active version' : 'no such version';
    const why = asked === 0 ? ': the dictionary holds no active form of the object' : '';
    return { version: asked, missing: `${which} (sy-subrc ${dictionary.subrc})${why}` };
  }
  const lines = type === 'DTED' ? dataElementLines(dictionary.rows) : domainLines(dictionary.rows);
  if (lines === undefined) return { version: asked, missing: 'the version holds no definition' };
  return { version: asked, lines };
}

// ---------------------------------------------------------------------------
// The ways without a helper class: the version directory by SQL, a REPS
// version over RFC.

/** The module that reads one version of a program include over RFC where allowed. */
const REPS_READER = 'SVRS_GET_VERSION_REPS_40';

/**
 * The versions the version directory (VRSD) lists, by the SQL read, in the
 * order of their numbers; undefined where the server serves no SQL read or
 * refuses it. It reads again for all rows when SAP counts more than came.
 */
async function versionsBySql() {
  const sql = `SELECT versno, korrnum, author, datum, zeit FROM vrsd WHERE objtype = ${literal(type)} AND objname = ${literal(name)}`;
  let rows = 1000;
  for (;;) {
    const answer = await mcp.call('HandlerGetData', { sql_query: sql, max_rows: rows, detail: 'medium' });
    if (answer.isError) return undefined;
    const structured = answer.structuredContent?.answer;
    const text = textOf(answer);
    const table = structured !== undefined && structured.kind !== 'unstructured' ? (structured.kind === 'answer' ? structured.data : undefined) : text.startsWith('{') ? JSON.parse(text) : undefined;
    if (table === undefined) return undefined;
    const listed = table.rows ?? [];
    if (typeof table.total_rows === 'number' && table.total_rows > listed.length && table.total_rows > rows) {
      rows = table.total_rows;
      continue;
    }
    const field = (row, column) => String(row?.[column] ?? row?.[column.toLowerCase()] ?? '').trim();
    return listed
      .map((row) => versionEntry(field(row, 'VERSNO'), field(row, 'KORRNUM'), field(row, 'AUTHOR'), field(row, 'DATUM'), field(row, 'ZEIT')))
      .sort((first, second) => first.version - second.version);
  }
}

/** The asked version of the REPS include, read over the run's RFC conversation: its lines, or why it is missing. */
async function codeByRfc() {
  try {
    const outputs = await mcp.rfcCall(REPS_READER, { OBJECT_NAME: name, VERSNO: versionText });
    return [{ include: name, version: version ?? 0, lines: (outputs.REPOS_TAB ?? []).map((line) => String(line.LINE ?? '')) }];
  } catch (error) {
    if (error?.key !== 'NO_VERSION') throw error;
    return [{ include: name, version: version ?? 0, missing: `no such version (${REPS_READER}: NO_VERSION)` }];
  }
}

const directory = await versionsBySql();
const codeOverRfc = type === 'REPS' && version !== undefined && callable(REPS_READER);
if (directory !== undefined && (version === undefined || codeOverRfc)) {
  const code = codeOverRfc ? await codeByRfc() : [];
  return stored({ ...answerOf(directory, code, undefined, undefined), routes: codeOverRfc ? ['sql', 'rfc'] : ['sql'] });
}
if (!temporary.allowed) {
  const ways = [];
  if (directory === undefined) ways.push('the SQL read of the version directory (HandlerGetData: start the server with --enable-data-tools)');
  if (type === 'REPS' && directory !== undefined) ways.push(`${REPS_READER} over RFC (an RFC destination whose allow list holds it)`);
  ways.push(HELPER_WAY);
  throw lacking(directory === undefined ? 'the version directory' : `version ${version} of ${type} ${name}`, ways);
}

let created = false;
let failure;
let read;
let lockHandle;
try {
  await call('HandlerWrite', {
    action: 'create',
    object_type: 'CLASS',
    object_name: className,
    package_name: temporary.package,
    description: 'Temporary: reads a version history',
  });
  created = true;
  const locked = await call('HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: className });
  lockHandle = locked.lock_handle;
  await call('HandlerWrite', {
    action: 'update',
    object_type: 'CLASS',
    object_name: className,
    source_code: source,
    lock_handle: lockHandle,
  });
  await call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: lockHandle });
  lockHandle = undefined;
  await call('HandlerWrite', { action: 'activate', object_type: 'CLASS', object_name: className });
  const ran = await call('HandlerRun', { action: 'run', object_type: 'CLASS', object_name: className });
  read = readOutput(ran.output ?? '');
} catch (error) {
  failure = error;
}

// A lock still held is released before the class is deleted.
if (lockHandle !== undefined) {
  try {
    await call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: lockHandle });
  } catch {
    // The delete below says whether the class could go.
  }
}

// The class goes, whatever happened above.
let deleteFailure;
if (created) {
  try {
    await call('HandlerWrite', { action: 'delete', object_type: 'CLASS', object_name: className });
  } catch (error) {
    deleteFailure = error;
  }
}
if (failure !== undefined) {
  const left = deleteFailure === undefined ? (created ? `; the helper class ${className} was deleted` : '') : `; the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`;
  throw new Error(`${failure?.message ?? failure}${left}`);
}
// What was read is answered also when the class could not be deleted, with its name and why.
const deletion = deleteFailure === undefined ? { deleted: true } : { deleted: false, delete_failed: String(deleteFailure?.message ?? deleteFailure) };
return stored({ ...answerOf(read.versions, read.code, read.enhancement, read.definition), routes: ['temporary-class'], class_name: className, ...deletion });
