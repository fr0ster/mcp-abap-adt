/**
 * @summary Reads the version history ADT does not serve (a data element, a
 * domain, a package, a view, a message class, an enhancement implementation,
 * …): SVRS_GET_VERSION_DIRECTORY_46 lists the versions and, when asked, one
 * version's code is read — a program include (REPS) with
 * SVRS_GET_REPS_FROM_OBJECT; an enhancement implementation (ENHO), any
 * version, the way SAP's own version compare reads it
 * (CL_ENH_FACTORY=>GET_ENHANCEMENT with that versno, then GET_DATA): a class
 * enhancement's E and EIMP includes and a summary of what it adds, a hook
 * implementation's sources by position. No tool runs a function module, so
 * all of it runs inside a temporary helper class it creates in $TMP, runs
 * and deletes at the end, also when a step failed. The executable form of
 * the version-history workaround.
 * @arg name string The object's name as the version directory (VRSD) keeps it: a program include padded with = as SAP pads it, a class enhancement by its own name.
 * @arg type string The version object type (VRSD-OBJTYPE): DTED data element, DOMD domain, DEVC package, VIED view, TABD table, MSAD message class, MESS message, ENHO enhancement implementation, REPS program or include source; DTEL, DOMA, VIEW, TABL and MSAG are taken for theirs.
 * @arg [version] number A version to read the code of (0 or 'active': the active one): only for REPS and ENHO.
 * @arg [package] string The package the helper class is created in, when one is needed (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { name, type, versions: [{ version, request, author, date, time }], note?, code?: [{ include, version, lines } or { include, version, missing }], enhancement?, class_name, deleted }: the versions as the directory lists them (0 the active one), with a plain note when there is none; code holds a REPS include's lines, a class enhancement's E and EIMP includes, or a hook implementation's sources ({ hook, spot, position, version, lines }); enhancement says the ENHO's tool and, for a class enhancement, its summary (class, attributes, pre_methods, post_methods, overwrite_methods, new_methods, types, events, interfaces); class_name is the helper class, deleted.
 * @calls HandlerCreate
 * @calls HandlerLock
 * @calls HandlerUpdate
 * @calls HandlerActivate
 * @calls HandlerProfileRun
 * @calls HandlerDelete
 * @set compact
 * @group development
 */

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
if (version !== undefined && type !== 'REPS' && type !== 'ENHO') {
  throw new Error(`version: the script reads code only for REPS and ENHO, not for ${type}; the versions are listed without it`);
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
const RENDERED = ['CLASENH', 'HOOK_IMPL'];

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

/** The answer, once the versions and the code are known. */
function answerOf(versions, code, enhancement) {
  const answer = { name, type, versions };
  if (versions.length === 0) {
    answer.note = `The version directory lists no version of ${type} ${name}: the object has none, or it was deleted with its history.`;
  }
  if (version !== undefined && versions.length > 0) answer.code = code;
  if (enhancement !== undefined && version !== undefined && versions.length > 0) answer.enhancement = enhancement;
  return { ...answer, class_name: className, deleted: true };
}

// ---------------------------------------------------------------------------
// The helper class: the function modules, called from its main method.

// A name that says what it is, unlikely to meet another's: 8 hex digits.
let suffix = '';
for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
const className = `ZCL_TMP_RVH_${suffix}`;
const lower = className.toLowerCase();

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RVH:';

/** The ABAP that reads one include's version with SVRS_GET_REPS_FROM_OBJECT and writes its lines. */
function includeRead(include) {
  return [
    `    include_name = '${include}'.`,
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
    `    DATA enhancement_name TYPE enhname VALUE '${name}'.`,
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
    '        ENDCASE.',
    '      CATCH cx_root INTO refused.',
    `        out->write( |${MARK}REFUSED { refused->get_text( ) }| ).`,
    '    ENDTRY.',
  ];
}
const source = [
  `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
  '  PUBLIC SECTION.',
  '    INTERFACES if_oo_adt_classrun.',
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
  `    DATA objname TYPE vrsd-objname VALUE '${name}'.`,
  `    DATA objtype TYPE vrsd-objtype VALUE '${type}'.`,
  "    DATA reps TYPE vrsd-objtype VALUE 'REPS'.",
  `    DATA versno TYPE vrsd-versno VALUE '${versionText}'.`,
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
  '    IF version_list IS INITIAL.',
  `      out->write( |${MARK}END| ).`,
  '      RETURN.',
  '    ENDIF.',
  ...(type === 'ENHO' && version !== undefined ? enhancementRead() : includes.flatMap(includeRead)),
  `    out->write( |${MARK}END| ).`,
  '  ENDMETHOD.',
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

/** The versions, the code and the enhancement the class wrote; a FAILED mark or no END mark is an error. */
function readOutput(output) {
  const versions = [];
  const code = [];
  let current;
  let enhancement;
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
    } else if (rest.startsWith('C') && enhancement?.tool === 'CLASENH') {
      const [kind, item] = rest.slice(1).split(';');
      const value = String(item ?? '').trim();
      if (kind === 'class') enhancement.class = value;
      else if (SUMMARY_LIST[kind] !== undefined) enhancement[SUMMARY_LIST[kind]].push(value);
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
  return { versions, code, enhancement };
}

let created = false;
let failure;
let read;
let lockHandle;
try {
  await call('HandlerCreate', {
    object_type: 'CLASS',
    class_name: className,
    package_name: pkg,
    description: 'Temporary: reads a version history',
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
  read = readOutput(ran.output ?? '');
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
return answerOf(read.versions, read.code, read.enhancement);
