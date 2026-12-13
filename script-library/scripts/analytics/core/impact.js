/**
 * @summary The reverse dependency graph — the impact of a development: what
 * uses the objects of a corpus, or of a list of targets, and what uses
 * those, up to the full closure; each use with its using object, its
 * package, and the include, line and statement it is on.
 * @arg [index] string The URI of a corpus index (index_uri): its classes, interfaces, programs and its function groups' function modules are the targets. Give this or targets.
 * @arg [targets] array Instead of index, the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search).
 * @arg [depth] number At most this many hops of users (1: the direct users only); absent, the walk goes on until no new user is found.
 * @arg [parallel] number How many session keys the script uses, keys 0 to parallel - 1 (default 1).
 * @returns { graph_uri, targets, users, edges, gaps, by_depth }: the URI of the graph resource and its counts. The graph is JSON { targets, nodes, edges, gaps }, each edge { target, user, package, include, line, statement }; read it with ReadResource. The judgement of the impact is the reader's.
 * @calls ReadResource
 * @calls GetWhereUsed
 * @calls DescribeByList
 * @calls WriteResource
 * @set core
 * @group analytics
 */

const parallel = args.parallel ?? 1;
if (!Number.isInteger(parallel) || parallel < 1) {
  throw new Error('parallel must be a whole number of at least 1');
}
if ((args.index === undefined) === (args.targets === undefined)) {
  throw new Error('give index or targets, one of them');
}
const depthLimit = args.depth;
if (depthLimit !== undefined && (!Number.isInteger(depthLimit) || depthLimit < 1)) {
  throw new Error('depth must be a whole number of at least 1');
}

// ---- calls and resources -------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer: its structured data, else its text as JSON. Throws on an error. */
async function call(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') {
      throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    }
    return structured.data;
  }
  return JSON.parse(textOf(answer));
}

/** Runs `work(item, key)` over `items` on keys 0..parallel-1; results in order. */
async function inLanes(items, work) {
  const results = new Array(items.length);
  let next = 0;
  const lane = async (key) => {
    while (next < items.length) {
      const at = next;
      next += 1;
      results[at] = await work(items[at], key);
    }
  };
  const lanes = [];
  for (let key = 0; key < Math.min(parallel, items.length); key += 1) {
    lanes.push(lane(key));
  }
  await Promise.all(lanes);
  return results;
}

// ---- names and their objects ------------------------------------------------

/** The group of a function module, from its URI (`…/groups/<group>/fmodules/…`). */
function groupOf(item) {
  const parts = String(item.uri ?? '').split('/');
  const at = parts.indexOf('groups');
  return at === -1 || parts[at + 1] === undefined ? undefined : decodeURIComponent(parts[at + 1]).toUpperCase();
}

/** What a hit names for a wanted function module: its group. */
function targetOfHit(search, hits) {
  const hit = hits.find((each) => each.object_type === 'FUGR/FF');
  const group = hit === undefined ? undefined : groupOf(hit);
  return group === undefined ? undefined : { type: 'FUGR/F', name: group };
}

/** The type a search asks for: a function module's. */
function typeOfSearch() {
  return 'FUGR/FF';
}

/**
 * Each wanted name's object, the names of one hop described in one call
 * (`DescribeByList`, the set's batch form): `{ wanted, target }`, target
 * undefined where nothing of that name was found; `{ wanted, failed }` for
 * every name when the call failed.
 */
async function resolveAll(searches) {
  if (searches.length === 0) return [];
  let entries;
  try {
    const answer = await mcp.call(
      'DescribeByList',
      {
        objects: searches.map((search) => ({
          name: search.name,
          ...(typeOfSearch(search) === undefined ? {} : { type: typeOfSearch(search) }),
        })),
        detail: 'medium',
      },
      { session: 0 },
    );
    if (answer.isError) throw new Error(`DescribeByList: ${textOf(answer)}`);
    entries = answer.content
      .filter((entry) => entry.type === 'text')
      .map((entry) => JSON.parse(entry.text));
  } catch (error) {
    const failed = String(error?.message ?? error);
    return searches.map((search) => ({ wanted: search, failed }));
  }
  // Each entry: { name, results: [ { adtcore:objectReferences: { adtcore:objectReference } } ] }.
  const hitsByName = new Map();
  for (const entry of entries) {
    const hits = [];
    for (const result of entry.results ?? []) {
      const found = result?.['adtcore:objectReferences']?.['adtcore:objectReference'];
      for (const reference of Array.isArray(found) ? found : found === undefined ? [] : [found]) {
        const fields = reference?.['@'] ?? {};
        hits.push({
          object_type: fields['adtcore:type'],
          object_name: String(fields['adtcore:name'] ?? '').toUpperCase(),
          uri: fields['adtcore:uri'],
          package: fields['adtcore:packageName'],
        });
      }
    }
    const name = String(entry.name ?? '').toUpperCase();
    hitsByName.set(name, [...(hitsByName.get(name) ?? []), ...hits]);
  }
  return searches.map((search) => ({
    wanted: search,
    target: targetOfHit(
      search,
      (hitsByName.get(search.name) ?? []).filter((hit) => hit.object_name === search.name),
    ),
  }));
}

// ---- the targets ------------------------------------------------------------

/** The types where-used is asked for, by what a caller names. */
const TARGET_TYPES = { CLAS: 'CLAS/OC', INTF: 'INTF/OI', PROG: 'PROG/P', FUNC: 'FUGR/FF' };

/** A where-used target: { object_type, object_name }, a function module as GROUP|FM. */
const targetKey = (target) => `${target.object_type} ${target.object_name}`;

/** The user types followed in turn: those whose own users where-used reads. */
const FOLLOWED = new Set(['CLAS/OC', 'INTF/OI', 'PROG/P', 'PROG/I', 'FUGR/FF', 'TABL/DS', 'TABL/DT', 'TTYP/DA', 'DTEL/DE', 'DDLS/DF']);

let label;
const roots = [];
if (args.index !== undefined) {
  const index = JSON.parse((await call('ReadResource', { uri: args.index }, 0)).text);
  label = index.corpus;
  const groups = index.objects.filter((object) => object.object_type === 'FUGR/F');
  const groupData = await inLanes(groups, async (object, key) =>
    JSON.parse((await call('ReadResource', { uri: object.uri }, key)).text),
  );
  for (const object of index.objects) {
    if (object.object_type === 'FUGR/F') continue;
    roots.push({ object_type: object.object_type, object_name: object.object_name });
  }
  groupData.forEach((data, at) => {
    for (const unit of data.units) {
      if (unit.level === 'function') {
        roots.push({ object_type: 'FUGR/FF', object_name: `${groups[at].object_name}|${unit.name}` });
      }
    }
  });
} else {
  const unresolved = [];
  for (const given of args.targets) {
    const type = TARGET_TYPES[String(given.type).toUpperCase()] ?? String(given.type).toUpperCase();
    const name = String(given.name).toUpperCase();
    if (type === 'FUGR/FF' && !name.includes('|')) {
      if (given.group !== undefined) {
        roots.push({ object_type: type, object_name: `${String(given.group).toUpperCase()}|${name}` });
      } else unresolved.push(name);
    } else {
      roots.push({ object_type: type, object_name: name });
    }
  }
  for (const answer of await resolveAll(unresolved.map((name) => ({ how: 'function', name })))) {
    if (answer.target === undefined) {
      throw new Error(`${answer.wanted.name}: ${answer.failed ?? 'no function module of that name was found'}`);
    }
    roots.push({ object_type: 'FUGR/FF', object_name: `${answer.target.name}|${answer.wanted.name}` });
  }
  const [first] = roots;
  label =
    first === undefined
      ? 'no targets'
      : `${first.object_type.slice(0, 4)} ${first.object_name}${roots.length > 1 ? ` and ${roots.length - 1} more` : ''}`;
}

// ---- the walk over the users ------------------------------------------------------

/** A user of an answer as a where-used target: a function module as GROUP|FM. */
function asTarget(item) {
  if (item.object_type === 'FUGR/FF') {
    const group = item.parent_name ?? item.parent?.object_name ?? groupOf(item);
    return group === undefined ? undefined : { object_type: 'FUGR/FF', object_name: `${String(group).toUpperCase()}|${item.object_name}` };
  }
  return { object_type: item.object_type, object_name: item.object_name };
}

/** The include and the line of a snippet's URI (`…/source/main#start=L,C;…`). */
function placeOfSnippet(uri) {
  const text = String(uri ?? '');
  const hash = text.indexOf('#');
  if (hash === -1) return { include: text === '' ? null : text, line: null };
  const start = text.indexOf('start=', hash);
  const line = start === -1 ? null : Number.parseInt(text.slice(start + 6), 10);
  return { include: text.slice(0, hash), line: Number.isInteger(line) ? line : null };
}

const nodes = new Map();
const edges = [];
const gaps = [];
const byDepth = [];
const visited = new Set();
for (const root of roots) {
  visited.add(targetKey(root));
  nodes.set(targetKey(root), { id: targetKey(root), type: root.object_type, name: root.object_name, package: null, depth: 0 });
}

let level = roots;
for (let depth = 1; level.length > 0 && (depthLimit === undefined || depth <= depthLimit); depth += 1) {
  // The users of every target of the hop, in one where-used call.
  let queries = [];
  try {
    queries = (await call(
      'GetWhereUsed',
      { objects: level.map((target) => ({ object_type: target.object_type, object_name: target.object_name })) },
      0,
    )).queries;
  } catch (error) {
    for (const target of level) gaps.push({ target: targetKey(target), code: 'where_used_failed', message: String(error?.message ?? error) });
  }
  const pairs = [];
  queries.forEach((query, at) => {
    const target = level[at];
    for (const error of query.errors ?? []) {
      gaps.push({ target: targetKey(target), code: error.code, message: error.message });
    }
    const seen = new Set();
    for (const item of query.items) {
      if (item.role !== 'result' || !item.object_type || !item.object_name) continue;
      const key = `${item.object_type} ${item.object_name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ target, user: item });
    }
  });
  // Each use's lines: where-used inside the one using object, the line it is on.
  const lines = await inLanes(pairs, async ({ target, user }, key) => {
    try {
      const inside = await call(
        'GetWhereUsed',
        { object_type: target.object_type, object_name: target.object_name, in_object: { object_type: user.object_type, object_name: user.object_name } },
        key,
      );
      return { lines: inside.queries?.[0]?.items ?? [] };
    } catch (error) {
      return { failed: String(error?.message ?? error) };
    }
  });
  const next = new Map();
  const usersAt = new Set();
  pairs.forEach(({ target, user }, at) => {
    const userTarget = asTarget(user);
    const userId = userTarget === undefined ? `${user.object_type} ${user.object_name}` : targetKey(userTarget);
    usersAt.add(userId);
    if (!nodes.has(userId)) {
      nodes.set(userId, { id: userId, type: user.object_type, name: userTarget?.object_name ?? user.object_name, package: user.package ?? null, depth });
    }
    const found = lines[at];
    if (found.failed !== undefined) {
      gaps.push({ target: targetKey(target), user: userId, code: 'in_object_failed', message: found.failed });
    }
    const sites = (found.lines ?? []).filter((item) => item.code !== undefined || item.snippet !== undefined);
    if (sites.length === 0) {
      edges.push({ target: targetKey(target), user: userId, package: user.package ?? null, include: null, line: null, statement: null });
    }
    for (const site of sites) {
      const place = placeOfSnippet(site.snippet?.uri);
      edges.push({ target: targetKey(target), user: userId, package: user.package ?? null, include: place.include, line: place.line, statement: site.code ?? site.snippet?.content?.trim() ?? null });
    }
    if (userTarget !== undefined && FOLLOWED.has(userTarget.object_type) && !visited.has(userId)) {
      visited.add(userId);
      next.set(userId, userTarget);
    }
  });
  byDepth.push({ depth, targets: level.length, users: usersAt.size });
  level = [...next.values()];
}

const graph = { targets: label, nodes: [...nodes.values()], edges, gaps };
const saved = await call(
  'WriteResource',
  {
    kind: 'transfer',
    text: JSON.stringify(graph),
    description: `${label} / reverse dependency graph`,
    mime_type: 'application/json',
  },
  0,
);

return {
  graph_uri: saved.uri,
  targets: roots.length,
  users: nodes.size - roots.length,
  edges: edges.length,
  gaps: gaps.length,
  by_depth: byDepth,
};
