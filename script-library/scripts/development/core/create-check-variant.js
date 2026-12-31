/**
 * @script create-check-variant
 * @description Creates an ATC check variant of your own, from chosen checks or as a copy of
 * another variant's, and activates it. Without write it writes nothing and answers the plan.
 * @input {
 *   "type": "object",
 *   "description": "Creates a new check variant, sets its checks and activates it, so that an ATC run can name it. Only a new one: a name in use is refused, and no existing variant is changed. Every check and value is compared with the system's own checks before anything is written. copy_from takes the checks of a repository variant with the values that differ from the defaults; of a classic one (Code Inspector) the checks alone, matched by their class: its values are not taken over, and the answer lists each under not_taken.",
 *   "properties": {
 *     "name": {"type": "string", "description": "The new check variant's name."},
 *     "package": {"type": "string", "description": "The package it is created in."},
 *     "description": {"type": "string", "description": "Its description."},
 *     "transport": {"type": "string", "description": "The transport request, where the package needs one."},
 *     "checks": {"type": "array", "items": {"type": "object", "properties": {"check": {"type": "string"}, "parameters": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "value": {}}, "required": ["name", "value"]}}}, "required": ["check"]}, "description": "The checks it holds, each by its name with the values to set; every other parameter keeps its default."},
 *     "copy_from": {"type": "string", "description": "The check variant whose checks it gets, in place of checks."},
 *     "write": {"type": "boolean", "description": "true creates it; absent, the answer is the plan alone."}
 *   },
 *   "required": ["name", "package", "description"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "written: whether the variant was created. not_taken, only where something of the request or of the variant copied is left out: each { check?, parameters?, why }. name, package, description, transport, copied_from and checks: what the variant holds, each check with the values set. After a write version, the state SAP answers, and missing, the checks SAP does not list; without one note.",
 *   "properties": {
 *     "written": {"type": "boolean"},
 *     "version": {"type": "string"},
 *     "missing": {"type": "array"},
 *     "not_taken": {"type": "array"},
 *     "name": {"type": "string"},
 *     "package": {"type": "string"},
 *     "description": {"type": "string"},
 *     "transport": {"type": "string"},
 *     "copied_from": {"type": "string"},
 *     "checks": {"type": "array"},
 *     "routes": {"type": "array", "items": {"enum": ["adt"]}},
 *     "note": {"type": "string"}
 *   },
 *   "required": ["written", "name", "package", "checks", "routes"]
 * }
 * @purpose Creates and activates a new ATC check variant from chosen checks or the checks of another variant.
 * @calls ListCheckVariants
 * @calls GetCheckVariant
 * @calls GetATCChecks
 * @calls CreateCheckVariant
 * @calls UpdateCheckVariant
 * @calls ActivateObjects
 * @route adt
 * @kind onprem
 * @set core
 * @group development
 */

/** The calls of this script, each the tool and its arguments. */
const TOOLS = {
  variants: (pattern) => ['ListCheckVariants', { name: pattern, detail: 'medium' }],
  variant: (variant, version) => ['GetCheckVariant', { check_variant_name: variant, version, detail: 'medium' }],
  checks: (names) => ['GetATCChecks', { ...(names === undefined ? {} : { check_names: names }), detail: 'medium' }],
  create: () => ['CreateCheckVariant', { check_variant_name: name, package_name: packageName, description, ...(transport === '' ? {} : { transport_request: transport }) }],
  update: (checks) => ['UpdateCheckVariant', { check_variant_name: name, checks, ...(transport === '' ? {} : { transport_request: transport }) }],
  activate: () => ['ActivateObjects', { objects: [{ type: 'CHKV/TYP', name }] }],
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

/** The verdict of an activation call: SAP's refusal is one, any other error is thrown. */
async function activated(request) {
  const [tool] = request;
  const answer = await mcp.call(request[0], request[1], { session: 0 });
  const said = jsonOf(answer) ?? {};
  if (answer.isError && said.origin !== 'refusal' && said.still_inactive === undefined) throw new Error(`${tool}: ${said.message ?? textOf(answer)}`);
  return { activated: !answer.isError && said.activated === true, ...(answer.isError ? { refused: said.message } : {}), messages: said.messages ?? [], still_inactive: said.still_inactive };
}

/** Sets the checks of the variant. */
async function setChecks(checks) {
  await call(TOOLS.update(checks));
}

// ---- the request ------------------------------------------------------------

function textArg(field) {
  const value = String(args[field] ?? '').trim();
  if (value === '') throw new Error(`${field} is required`);
  return value;
}

const name = textArg('name').toUpperCase();
const packageName = textArg('package').toUpperCase();
const description = textArg('description');
const transport = String(args.transport ?? '').trim();
const source = String(args.copy_from ?? '').trim().toUpperCase();
if ((args.checks === undefined) === (source === '')) throw new Error('one of checks and copy_from is required, never both');

// ---- the name is free ---------------------------------------------------------

const known = (await call(TOOLS.variants(name))).variants ?? [];
if (known.some((each) => each.name.toUpperCase() === name)) {
  throw new Error(`a check variant ${name} exists: this script creates a new one and changes none; choose another name (copy_from: '${name}' takes its checks)`);
}

// ---- the checks -----------------------------------------------------------------

/** What of the request, or of the variant copied, the new variant does not get: each { check?, parameter?, why }. */
const notTaken = [];

/** The variant copied from: its checks by ADT's names, their values where ADT gives them. */
async function copied() {
  const variant = await call(TOOLS.variant(source, 'active'));
  if (variant.remote_variant !== undefined && variant.checks === undefined) throw new Error(`${source} stands for the check variant ${variant.remote_variant} of a remote check system, which keeps the checks: there is nothing to copy here`);
  if (variant.remote_variant !== undefined) notTaken.push({ why: `${source} is kept as ${variant.remote_variant} in a remote check system: only the checks held here are copied` });
  if (variant.referenced_variant !== undefined) notTaken.push({ why: `${source} refers to the check variant ${variant.referenced_variant}: the reference is not copied` });
  if (variant.kind !== 'classic') {
    for (const check of variant.parameters_unread ?? []) notTaken.push({ check, why: 'its parameter values were not read: the defaults apply' });
    return variant.checks;
  }
  // A classic variant names a check by its class and a parameter by the check's internal name.
  const all = (await call(TOOLS.checks())).checks;
  const taken = [];
  for (const each of variant.checks) {
    const named = all.filter((check) => check.class === each.class);
    if (named.length !== 1) {
      const why = named.length === 0 ? 'ATC has no check of this class' : `ATC has several checks of this class: ${named.map((check) => check.check).join(', ')}`;
      notTaken.push({ check: each.class, why });
      continue;
    }
    taken.push({ check: named[0].check, parameters: [] });
    const names = (each.parameters ?? []).map((parameter) => parameter.name);
    if (names.length > 0) notTaken.push({ check: named[0].check, parameters: names, why: 'the values of a classic variant are not taken over: the defaults apply' });
  }
  return taken;
}

const asked = (source === '' ? args.checks : await copied()).map((each) => ({ check: String(each.check ?? '').trim().toUpperCase(), parameters: each.parameters ?? [] }));
if (asked.length === 0) throw new Error(source === '' ? 'checks names no check' : `${source} holds no check that can be copied`);
const twice = asked.find((each, at) => asked.findIndex((other) => other.check === each.check) !== at);
if (twice !== undefined) throw new Error(`${twice.check} is named twice`);

/** The checks as the system has them, each with its parameters and their defaults. */
const catalogue = await call(TOOLS.checks(asked.map((each) => each.check)));
if ((catalogue.unknown ?? []).length > 0) throw new Error(`the system has no check ${catalogue.unknown.join(', ')}`);

const isList = (value) => Array.isArray(value);
const isTexts = (value) => isList(value) && value.every((each) => typeof each === 'string');
const sameValue = (one, other) => JSON.stringify(one) === JSON.stringify(other);

/** The values to set in `each`: those that differ from the check's defaults. */
function valuesOf(each) {
  const check = catalogue.checks.find((one) => one.check === each.check);
  const set = [];
  for (const { name: parameter, value } of each.parameters) {
    const has = check.parameters.find((one) => one.name === parameter);
    if (has === undefined) {
      const words = check.parameters.length === 0 ? 'none' : check.parameters.map((one) => one.name).join(', ');
      if (source === '') throw new Error(`${each.check} has no parameter ${parameter}; it has ${words}`);
      notTaken.push({ check: each.check, parameters: [parameter], why: 'the check has no such parameter' });
    } else if (sameValue(value, has.default)) {
      continue;
    } else if (typeof value === 'string' ? !isList(has.default) : isTexts(value) && isTexts(has.default)) {
      set.push({ name: parameter, value });
    } else {
      const why = `it holds ${isList(has.default) ? 'a list of values' : 'one value'}, and ranges are not set here`;
      if (source === '') throw new Error(`the parameter ${parameter} of ${each.check}: ${why}`);
      notTaken.push({ check: each.check, parameters: [parameter], why: `${why}: the default applies` });
    }
  }
  return { check: each.check, ...(set.length === 0 ? {} : { parameters: set }) };
}

const checks = asked.map(valuesOf);
const plan = {
  ...(notTaken.length === 0 ? {} : { not_taken: notTaken }),
  name,
  package: packageName,
  description,
  ...(transport === '' ? {} : { transport }),
  ...(source === '' ? {} : { copied_from: source }),
  checks,
  routes: ['adt'],
};
if (args.write !== true) return { written: false, ...plan, note: 'nothing was written: the same call with write: true creates it' };

// ---- the write ------------------------------------------------------------------

await call(TOOLS.create());
let step = 'its checks were set';
try {
  await setChecks(checks);
  step = 'it was activated';
  const verdict = await activated(TOOLS.activate());
  if (!verdict.activated) throw new Error([...new Set([verdict.refused, ...verdict.messages.map((each) => each.text)])].filter((each) => each !== undefined).join('; ') || 'SAP did not activate it');
} catch (error) {
  throw new Error(`the check variant ${name} was created and failed before ${step}: ${error?.message ?? error}. It stays inactive: update and activate it, or delete it`);
}
const back = await call(TOOLS.variant(name, 'active'));
const missing = checks.map((each) => each.check).filter((check) => !back.checks.some((each) => each.check === check));
return {
  written: true,
  version: back.version,
  ...(missing.length === 0 ? {} : { missing }),
  ...plan,
};
