import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type {
  AdtModernVariant,
  AdtTypeCode,
  IAdtError,
  IAdtFailure,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { UtilsApi } from '../../../lib/adtClientContract';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import {
  notATableType,
  tableCodeOf,
  tableTypeOf,
} from '../../../lib/adtTypeCode';
import {
  answer,
  type FailureEntry,
  failedPayloadOf,
  failureEntry,
  isCredentialPayload,
  type McpResult,
  thrownEntry,
} from '../../../lib/answer';
import { appendAll } from '../../../lib/appendAll';
import { withSequentialFallback } from '../../../lib/batch/phases';
import { createAdtClient, variantOf } from '../../../lib/clients';
import {
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import {
  about,
  byListing,
  type Column,
  cellsOf,
  declared,
  type Head,
  headShape,
  type ListAnswerTable,
  listAnswerAt,
  listingModes,
  opensWith,
  partsOf,
  type RowSchemas,
  rows,
  terseListing,
  wireAnswer,
  writeListing,
  writeWhole,
} from '../../../lib/detail';
import {
  onEveryVariant,
  type RuleVariant,
  stated,
  withInCallSchema,
} from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import {
  type MetadataTarget,
  metadataKeyOf,
} from '../../../lib/strategies/metadataReads';
import {
  batchReader,
  childNodesOf,
  concurrentReader,
  endsTheCall,
  kindOf,
  metadataDescriptions,
  type NodeItem,
  type NodeLevel,
  type NodeRequest,
  nodeItemsOf,
  nodeStructureOn,
  readNode,
} from '../../../lib/strategies/packageWalk';
import { ourUtils } from '../../../lib/strategies/resultSets';
import { succeeded } from '../../../lib/strategies/stepResponse';
import { return_error } from '../../../lib/utils';
import { handleSearchObject } from '../../search/readonly/handleSearchObject';

/** GetObjectInfo's arguments but `background`. */
const FIELDS = {
  parent_type: z
    .string()
    .optional()
    .describe(
      '[read-only] Parent object type (e.g. DEVC/K, CLAS/OC, PROG/P); with parent_name, or give objects',
    ),
  parent_name: z.string().optional().describe('[read-only] Parent object name'),
  objects: z
    .array(
      z.object({
        object_type: z
          .string()
          .describe('Object type (e.g. DEVC/K, CLAS/OC, PROG/P)'),
        object_name: z.string().describe('Object name'),
      }),
    )
    .optional()
    .describe(
      '[read-only] Several objects, read together (give this or parent_type and parent_name)',
    ),
  maxDepth: z
    .number()
    .int()
    .optional()
    .describe(
      "[read-only] Maximum tree depth; absent, every level. 0 is the object alone. Every object's own type folders and their contents are shown at depth 1; a higher value only descends further for PACKAGES, expanding nested subpackages that many tiers deep — no captured node-structure document shows a non-package object usefully recursable beyond its own type folders, so other object types stay at one tier whatever the value.",
    ),
  enrich: z
    .boolean()
    .default(true)
    .optional()
    .describe(
      '[read-only] Whether to add description and package via SearchObject (default true)',
    ),
  include_descriptions: z
    .boolean()
    .default(false)
    .optional()
    .describe(
      "[read-only] Include each leaf's description, read from the leaf's metadata once the structure is read: one more read per leaf (in ADT batch envelopes where the system serves them), which on a large tree takes most of the call (default false)",
    ),
  ...ASSEMBLED_DETAIL_SHAPE,
};

type ObjectInfoFields = z.output<z.ZodObject<typeof FIELDS>>;

/**
 * The rules of a call: `parent_type` and `parent_name`, or a non-empty
 * `objects` alone, each entry with its type and name; on a stated variant
 * every type one of its table's.
 */
function objectInfoRules(variant: RuleVariant) {
  return (args: ObjectInfoFields, ctx: z.RefinementCtx): void => {
    const refuse = (message: string, path: string) =>
      ctx.addIssue({ code: 'custom', message, path: [path] });
    const typeOf = (argument: string, text: string) => {
      if (variant !== undefined && tableTypeOf(text, variant) === undefined) {
        refuse(notATableType(argument, text, variant), argument);
      }
    };
    const listed = args.objects;
    if (listed === undefined) {
      if (!stated(args.parent_type) || !stated(args.parent_name)) {
        refuse('parent_type and parent_name are required', 'parent_type');
      } else {
        typeOf('parent_type', args.parent_type);
      }
      return;
    }
    if (
      args.parent_type !== undefined ||
      args.parent_name !== undefined ||
      listed.length === 0
    ) {
      refuse(
        'Give exactly one of parent_type and parent_name, or objects (a non-empty list of { object_type, object_name })',
        'objects',
      );
      return;
    }
    if (listed.some((o) => !stated(o.object_type) || !stated(o.object_name))) {
      refuse(
        'Each entry of objects needs object_type and object_name',
        'objects',
      );
      return;
    }
    for (const o of listed) typeOf('objects[].object_type', o.object_type);
  };
}

/** The schema on `variant`, `background` listed; its in-the-call twin beside it. */
function schemaOn(variant: RuleVariant) {
  const rules = objectInfoRules(variant);
  return withInCallSchema(
    z
      .object({ background: LONG_BACKGROUND_FIELD, ...FIELDS })
      .superRefine(rules),
    z.object(FIELDS).superRefine(rules),
  );
}

interface TreeNode {
  OBJECT_TYPE: string;
  OBJECT_NAME: string;
  OBJECT_DESCRIPTION?: string;
  OBJECT_PACKAGE?: string;
  CHILDREN?: TreeNode[];
}

/** A root whose tree could not be read: its type and name, and its failure. */
interface FailedTree {
  OBJECT_TYPE: string;
  OBJECT_NAME: string;
  error: FailureEntry;
}

/** One root's entry in the answer: its tree, or its failure. */
type InfoEntry = TreeNode | FailedTree;

function ok<T>(value: T): IAdtResponse<T, IAdtError> {
  return succeeded(value);
}

/**
 * Each tree node is enriched with description/package via `SearchObject`
 * (best effort — a search failure never fails the tree, matching the
 * pre-migration handler).
 *
 * `SearchObject`'s answer is now the tab-separated `name\ttype\tdescription\t
 * package` table this migration gives it (`handleSearchObject.ts`), not the
 * `<adtcore:objectReference>` XML the pre-migration handler parsed — both
 * files were migrated together in this task, so the contract between them is
 * updated on both ends rather than one side guessing at the other's old shape.
 *
 * `Ended`: where a credential failure the enrichment search answered is
 * kept: every further request would be refused again, so the call ends with
 * that answer as it came.
 */
interface Ended {
  answer?: McpResult;
}

/** What a node's enrichment search found: its package, description and type. */
interface Enrichment {
  packageName?: string | undefined;
  description?: string | undefined;
  type: string;
}

/**
 * A node's enrichment from its `SearchObject` answer. A credential failure
 * is kept in `ended`; any other failed search leaves the node as it was.
 */
function enrichmentOf(
  searchResult: McpResult | undefined,
  objectType: string,
  objectName: string,
  ended: Ended,
): Enrichment {
  const none: Enrichment = { type: objectType };
  if (searchResult === undefined) return none;
  const failure = failedPayloadOf(searchResult, 'search');
  if (failure !== undefined && isCredentialPayload(failure)) {
    ended.answer = searchResult;
    return none;
  }
  if (!searchResult.isError && Array.isArray(searchResult.content)) {
    for (const entry of searchResult.content) {
      if (!('text' in entry) || typeof entry.text !== 'string') continue;
      const hit = searchHitsOf(entry.text).find(
        (row) => row.name.toUpperCase() === objectName.toUpperCase(),
      );
      if (hit !== undefined) {
        return {
          packageName: hit.packageName,
          description: hit.description,
          type: hit.type ?? objectType,
        };
      }
    }
  }
  return none;
}

/** One object a search found, read from its row by the header's column names. */
interface SearchHit {
  readonly name: string;
  readonly type: string | undefined;
  readonly description: string | undefined;
  readonly packageName: string | undefined;
}

/**
 * The objects a `SearchObject` terse answer lists: its head lines (`# …`,
 * the object counts) are left out — no row starts with `#`, the writer
 * escapes it —; the first line after them is the header, each later line a
 * row; every line is read back into its cells
 * (`cellsOf`, the inverse of the writer's escapes), and each cell is taken
 * by its column's name, never by its position. A cell left empty reads as
 * absent. An answer whose header names no `name` column lists nothing to
 * match; a missing `type`, `description` or `package` column leaves that
 * field absent.
 */
export function searchHitsOf(text: string): SearchHit[] {
  const [header, ...lines] = text
    .split('\n')
    .filter((line) => !line.startsWith('#'));
  if (header === undefined || header === '') return [];
  const columns = cellsOf(header);
  const at = (column: string): number | undefined => {
    const index = columns.indexOf(column);
    return index < 0 ? undefined : index;
  };
  const nameAt = at('name');
  if (nameAt === undefined) return [];
  const typeAt = at('type');
  const descriptionAt = at('description');
  const packageAt = at('package');
  const cellAt = (cells: readonly string[], index: number | undefined) => {
    if (index === undefined) return undefined;
    const value = cells[index];
    return value === undefined || value === '' ? undefined : value;
  };
  return lines.flatMap((line): SearchHit[] => {
    if (line === '') return [];
    const cells = cellsOf(line);
    const name = cellAt(cells, nameAt);
    if (name === undefined) return [];
    return [
      {
        name,
        type: cellAt(cells, typeAt),
        description: cellAt(cells, descriptionAt),
        packageName: cellAt(cells, packageAt),
      },
    ];
  });
}

/** A node of a tree: an object read with its own type folders. */
interface InfoNode {
  root: number;
  type: AdtTypeCode;
  name: string;
  depth: number;
  children: Array<TreeNode | InfoNode>;
  enrichment?: Enrichment;
}

function isInfoNode(node: TreeNode | InfoNode): node is InfoNode {
  return 'depth' in node;
}

function treeNodeOf(node: InfoNode): TreeNode {
  const children = node.children.map((c) =>
    isInfoNode(c) ? treeNodeOf(c) : c,
  );
  const enrichment = node.enrichment ?? { type: node.type };
  return {
    OBJECT_TYPE: enrichment.type || node.type,
    OBJECT_NAME: node.name,
    ...(enrichment.description
      ? { OBJECT_DESCRIPTION: enrichment.description }
      : {}),
    ...(enrichment.packageName
      ? { OBJECT_PACKAGE: enrichment.packageName }
      : {}),
    ...(children.length > 0 ? { CHILDREN: children } : {}),
  };
}

/**
 * The trees of a call: one per root; the roots whose walk failed, with their
 * first refused read; and the refusal that ended the call when SAP answered
 * a credential failure (a `401`).
 */
/** A root's read that threw: its throw, as it came. */
interface Thrown {
  ok: false;
  thrown: unknown;
}

interface Trees {
  roots: InfoNode[];
  failures: Map<number, IAdtFailure | Thrown>;
  ended?: IAdtFailure;
}

/** A refused read SAP answered with a credential failure. */
function credentialRefused(response: IAdtFailure): boolean {
  return isCredentialPayload(
    failureEntry(response.getError(), 'read node structure'),
  );
}

/**
 * A node's enrichment, searched on its own (the sequential version): best
 * effort — a search failure never fails the tree — and a credential failure
 * kept in `ended`.
 */
async function enrichNodeWithSearchObject(
  context: HandlerContext,
  objectType: string,
  objectName: string,
  ended: Ended,
): Promise<Enrichment> {
  try {
    const searchResult = await handleSearchObject(context, {
      object_name: objectName,
      object_type: objectType,
      maxResults: 1,
    });
    return enrichmentOf(searchResult, objectType, objectName, ended);
  } catch {
    // Enrichment is best-effort; the tree still answers without it.
    return { type: objectType };
  }
}

/** The utilities a tree is read on: our node reading (`ourUtils`). */
type NodeSource = UtilsApi<typeof ourUtils, AdtModernVariant>;

/** A leaf whose description its metadata answers, and that read. */
interface LeafRead {
  leaf: TreeNode;
  target: MetadataTarget;
}

/**
 * A leaf found under `parentType` `parentName`, without a description of
 * its node structure; with `describe`, kept in `leaves` for the metadata
 * phase, which gives it its description. A function module or include is
 * read at its group: the node it was found under.
 */
function leafOf(
  o: NodeItem,
  parentType: AdtTypeCode,
  parentName: string,
  describe: boolean,
  leaves: LeafRead[],
): TreeNode {
  const leaf: TreeNode = { OBJECT_TYPE: o.type, OBJECT_NAME: o.name };
  if (!describe) return leaf;
  const functionGroup =
    parentType === 'FUGR/F' ||
    parentType === 'FUGR/FF' ||
    parentType === 'FUGR/I'
      ? parentName
      : undefined;
  leaves.push({
    leaf,
    target: {
      type: o.type,
      name: o.name,
      ...(functionGroup !== undefined ? { functionGroup } : {}),
    },
  });
  return leaf;
}

/**
 * The metadata phase: every leaf's description from its metadata — the one
 * source of both paths. Batched, the reads go in envelopes (metadata reads
 * do not cross-talk); `alone` (the sequential version), one after another.
 * A leaf whose read SAP refused, a `401` included, has no description; the
 * call answers.
 */
async function describeLeaves(
  context: HandlerContext,
  leaves: readonly LeafRead[],
  alone: boolean,
): Promise<void> {
  if (leaves.length === 0) return;
  const { descriptions } = await metadataDescriptions(
    context,
    leaves.map(({ target }) => target),
    alone,
  );
  for (const { leaf, target } of leaves) {
    const key = metadataKeyOf(target);
    const description = key === undefined ? undefined : descriptions.get(key);
    if (description) leaf.OBJECT_DESCRIPTION = description;
  }
}

/**
 * One tree node: the object itself, enriched, plus its children — the
 * sequential version, where the destination has no communication batch.
 *
 * **Corpus-informed, not the pre-migration algorithm ported unchanged.** The
 * pre-migration handler read only `DATA.TREE_CONTENT.SEU_ADT_REPOSITORY_OBJ_NODE`
 * and recursed into an entry there when it looked like a "group node" (a
 * `NODE_ID` with no `OBJECT_URI`). Across all eight `read-object-tree-structure`
 * fixtures under `tests/fixtures/adt/` — BDEF, FUGR, service definition,
 * structure, table, across every depth captured — no entry ever carries a
 * `NODE_ID`: real content lives in `DATA.OBJECT_TYPES.SEU_ADT_OBJECT_TYPE_INFO`
 * (the type folders the node reading's `childNodes` lists), which the pre-migration
 * handler never read at all. For a package root, `TREE_CONTENT` is empty in
 * fixture 01 — so at the tool's own default `maxDepth` of 1, the pre-migration
 * handler answered an empty `CHILDREN` for the single most common call
 * (`parent_type: 'DEVC/K'`). This version reads both halves of the one
 * document `ourUtils.node` (`utilNodeContents`) already reads: direct objects at
 * this level, plus one fetch per type folder for the objects inside it —
 * matching `walkPackage`'s own two-tier walk in `packageWalk.ts`, which is
 * exercised by `handleGetPackageContents`/`handleGetPackageTree` today. Also
 * dropped: `PARENT_NODE_ID` — the pre-migration handler read that field name,
 * but the corpus shows the real field is `PARENT_NAME` (`PARENT_NODE_ID`
 * never appears at all); `PARENT_NODE_ID` was therefore always `undefined`
 * and `JSON.stringify` drops `undefined` values, so nothing observable
 * changes by not carrying it forward. Likewise the root call sends no
 * `nodeId` at all (`{withShortDescriptions:true}` only) — the corpus shows
 * ADT's own root request omits it too; the pre-migration handler's `'0000'`
 * was that handler's own invention, not something the wire ever needed.
 *
 * `maxDepth` is a real recursion limit, not a boolean gate. `depth < maxDepth`
 * still controls whether THIS node's own children are fetched at all — so
 * `maxDepth: 0` answers a leaf with no `CHILDREN`, matching the pre-migration
 * contract. Beyond that first tier, a child that is itself a PACKAGE
 * (`kindOf(o.type) === 'package'`, the same test `walkPackage` already uses
 * for exactly this) is recursed into as a fresh subtree when `depth + 1 <
 * maxDepth`, so `maxDepth: 2`/`3`/… genuinely walks further into nested
 * subpackages — the one case the corpus's `walkPackage` precedent actually
 * evidences. Every other object type's own children (a function group's
 * function modules, a program's includes, …) are added as leaves without a
 * further fetch: no captured document shows those usefully recursable this
 * same way, and inventing that behaviour blind is exactly what this task's
 * corpus-first rule forbids. Named in `maxDepth`'s own schema description
 * rather than left to silently do nothing past two tiers.
 *
 * A refusal at ANY fetch — the root's, a type folder's, or a recursed
 * subpackage's — is returned as-is and bubbles to `answer()` unchanged, the
 * same short-circuit `handleGetObjectsList.ts` uses.
 */
async function buildTree(
  context: HandlerContext,
  utils: NodeSource,
  objectType: AdtTypeCode,
  objectName: string,
  depth: number,
  maxDepth: number,
  enrich: boolean,
  describe: boolean,
  ended: Ended,
  leaves: LeafRead[],
): Promise<IAdtResponse<TreeNode, IAdtError>> {
  const enrichment = enrich
    ? await enrichNodeWithSearchObject(context, objectType, objectName, ended)
    : { type: objectType, description: undefined, packageName: undefined };
  // The credential failure ends the walk; the handler answers it as it came.
  if (ended.answer !== undefined)
    return ok({ OBJECT_TYPE: objectType, OBJECT_NAME: objectName });

  const children: TreeNode[] = [];

  if (depth < maxDepth) {
    const rootResponse = await withAdtHeaders(
      context,
      'utils.fetchNodeStructure',
      (headers) =>
        utils.fetchNodeStructure(objectType, objectName, {
          headers,
          analyse: analyseException,
          withShortDescriptions: describe,
        }),
    );
    if (!rootResponse.ok) {
      return rootResponse;
    }
    const root = rootResponse.getResult().value;

    // Each leaf's description is its metadata's (`describeLeaves`), as the
    // batched version reads it.
    for (const o of nodeItemsOf(root)) {
      children.push(leafOf(o, objectType, objectName, describe, leaves));
    }

    for (const child of childNodesOf(root)) {
      const childResponse = await withAdtHeaders(
        context,
        'utils.fetchNodeStructure',
        (headers) =>
          utils.fetchNodeStructure(objectType, objectName, {
            headers,
            analyse: analyseException,
            nodeId: child.nodeId,
            withShortDescriptions: describe,
          }),
      );
      if (!childResponse.ok) {
        return childResponse;
      }
      const childLevel = childResponse.getResult().value;
      for (const o of nodeItemsOf(childLevel)) {
        // A subpackage is walked further by its code; a type ADT sent that
        // is no code of the tables stays a leaf.
        const subType = tableCodeOf(o.type);
        if (
          subType !== undefined &&
          kindOf(o.type) === 'package' &&
          depth + 1 < maxDepth
        ) {
          const subtree = await buildTree(
            context,
            utils,
            subType,
            o.name,
            depth + 1,
            maxDepth,
            enrich,
            describe,
            ended,
            leaves,
          );
          if (ended.answer !== undefined) return subtree;
          if (!subtree.ok) {
            return subtree;
          }
          children.push(subtree.getResult().value);
        } else {
          children.push(leafOf(o, objectType, objectName, describe, leaves));
        }
      }
    }
  }

  return ok({
    OBJECT_TYPE: enrichment.type || objectType,
    OBJECT_NAME: objectName,
    ...(enrichment.description
      ? { OBJECT_DESCRIPTION: enrichment.description }
      : {}),
    ...(enrichment.packageName
      ? { OBJECT_PACKAGE: enrichment.packageName }
      : {}),
    ...(children.length > 0 ? { CHILDREN: children } : {}),
  });
}

/**
 * Every root's tree in ADT batch envelopes, tier by tier (spec §11): per
 * tier, (a) the root node structure of every node of the tier, read
 * together; (b) every type folder those roots list, read together; the next
 * tier is the packages found that are walked further, as `buildTree` walks
 * them. Then one phase: the metadata of every leaf, whose
 * `adtcore:description` is the leaf's description. With `enrich`, a last
 * phase: one search per node. A root's first
 * refused read is its answer, and nothing more of it is read; a credential
 * failure SAP answered ends the reads.
 */
async function buildTrees(
  context: HandlerContext,
  objects: ReadonlyArray<{
    type: AdtTypeCode;
    name: string;
    maxDepth: number;
  }>,
  enrich: boolean,
  describe: boolean,
  ended: Ended,
): Promise<Trees> {
  // The structure first, each node structure sent alone (a node structure
  // part in an envelope can carry another part's DESCRIPTION, measured
  // 2026-10-18); the descriptions after, in the metadata phase.
  const read = concurrentReader(context, (request: NodeRequest, c) =>
    readNode(
      nodeStructureOn(
        context,
        createAdtClient(c, context.logger).getUtils(ourUtils),
      ),
      request,
    ),
  );
  const failures = new Map<number, IAdtFailure | Thrown>();
  const roots: InfoNode[] = objects.map((o, root) => ({
    root,
    type: o.type,
    name: o.name,
    depth: 0,
    children: [],
  }));
  const nodes: InfoNode[] = [...roots];
  /** Every leaf of every tree, by root, for the metadata phase. */
  const leaves = objects.map((): LeafRead[] => []);
  const bareLeaf = (node: InfoNode, o: NodeItem) =>
    leafOf(o, node.type, node.name, describe, leaves[node.root] ?? []);
  const limit = (node: InfoNode) => objects[node.root].maxDepth;
  let ending: IAdtFailure | undefined;
  /** The level a read answered, or undefined once its root failed. */
  const settle = (
    node: InfoNode,
    result: Awaited<ReturnType<typeof read>>[number],
  ): NodeLevel | undefined => {
    if (failures.has(node.root) || ending !== undefined) return undefined;
    // A read that threw is its root's failure; one that ends the call (a
    // credential failure) is thrown as it came.
    if (!result.ok) {
      if (endsTheCall(result.error)) throw result.error;
      failures.set(node.root, { ok: false, thrown: result.error });
      return undefined;
    }
    const response = result.value;
    if (!response.ok) {
      if (credentialRefused(response)) ending = response;
      else failures.set(node.root, response);
      return undefined;
    }
    return response.getResult().value;
  };

  let tier = roots.filter((node) => node.depth < limit(node));
  while (tier.length > 0) {
    // (a) The root node structure of every node of the tier.
    const rootAnswers = await read(
      tier.map((node) => ({
        parentType: node.type,
        parentName: node.name,
        withShortDescriptions: describe,
        analysed: true,
      })),
    );
    const typeNodes: Array<{ node: InfoNode; nodeId: string }> = [];
    tier.forEach((node, i) => {
      const level = settle(node, rootAnswers[i]);
      if (level === undefined) return;
      appendAll(
        node.children,
        nodeItemsOf(level).map((o) => bareLeaf(node, o)),
      );
      for (const child of childNodesOf(level)) {
        typeNodes.push({ node, nodeId: child.nodeId });
      }
    });
    if (ending !== undefined) return { roots, failures, ended: ending };
    // (b) Every type folder those roots list.
    const typeAnswers =
      typeNodes.length > 0
        ? await read(
            typeNodes.map(({ node, nodeId }) => ({
              parentType: node.type,
              parentName: node.name,
              nodeId,
              withShortDescriptions: describe,
              analysed: true,
            })),
          )
        : [];
    const next: InfoNode[] = [];
    typeNodes.forEach(({ node }, i) => {
      const level = settle(node, typeAnswers[i]);
      if (level === undefined) return;
      for (const o of nodeItemsOf(level)) {
        const code = tableCodeOf(o.type);
        if (
          code !== undefined &&
          kindOf(code) === 'package' &&
          node.depth + 1 < limit(node)
        ) {
          const sub: InfoNode = {
            root: node.root,
            type: code,
            name: o.name,
            depth: node.depth + 1,
            children: [],
          };
          node.children.push(sub);
          nodes.push(sub);
          next.push(sub);
        } else {
          node.children.push(bareLeaf(node, o));
        }
      }
    });
    if (ending !== undefined) return { roots, failures, ended: ending };
    tier = next.filter((node) => !failures.has(node.root));
  }

  // Asked for: every leaf's description from its metadata, in the
  // metadata phase.
  if (describe) {
    await describeLeaves(
      context,
      leaves.flatMap((own, root) => (failures.has(root) ? [] : own)),
      false,
    );
  }

  if (enrich) {
    // The last phase: one search per node of every tree that answered.
    const searched = nodes.filter((node) => !failures.has(node.root));
    const searches = await batchReader<InfoNode, McpResult>(
      context,
      (node, c) =>
        handleSearchObject(
          { ...context, connection: c },
          { object_name: node.name, object_type: node.type, maxResults: 1 },
        ),
    )(searched);
    searched.forEach((node, i) => {
      const search = searches[i];
      // Enrichment is best-effort; the tree still answers without it.
      node.enrichment = enrichmentOf(
        search.ok ? search.value : undefined,
        node.type,
        node.name,
        ended,
      );
    });
  }

  return { roots, failures };
}

/**
 * The sequential version of a call for several objects — the code path this
 * tool has always had — one object after another (`buildTree`). A credential
 * failure, from a search or a node read SAP answered, ends the reads, and
 * nothing after it is read.
 */
async function buildTreesSequential(
  context: HandlerContext,
  objects: ReadonlyArray<{
    type: AdtTypeCode;
    name: string;
    maxDepth: number;
  }>,
  enrich: boolean,
  describe: boolean,
  ended: Ended,
): Promise<{
  trees: Array<IAdtResponse<TreeNode, IAdtError> | Thrown>;
  ended?: IAdtFailure;
}> {
  const utils = createAdtClient(context.connection, context.logger).getUtils(
    ourUtils,
  );
  const trees: Array<IAdtResponse<TreeNode, IAdtError> | Thrown> = [];
  for (const o of objects) {
    let tree: IAdtResponse<TreeNode, IAdtError> | Thrown;
    const leaves: LeafRead[] = [];
    try {
      tree = await buildTree(
        context,
        utils,
        o.type,
        o.name,
        0,
        o.maxDepth,
        enrich,
        describe,
        ended,
        leaves,
      );
      // Its leaves' descriptions from their metadata, one after another.
      if (tree.ok && ended.answer === undefined) {
        await describeLeaves(context, leaves, true);
      }
    } catch (thrown) {
      if (endsTheCall(thrown)) throw thrown;
      tree = { ok: false, thrown };
    }
    if (ended.answer !== undefined) break;
    if (!tree.ok && !('thrown' in tree) && credentialRefused(tree)) {
      return { trees, ended: tree };
    }
    trees.push(tree);
  }
  return { trees };
}

/** A tree row's columns: the type and the name, its description and package where read. */
const INFO_COLUMNS: readonly Column<TreeNode>[] = [
  { name: 'type', means: 'its type', cell: (node) => node.OBJECT_TYPE },
  { name: 'name', means: 'its name', cell: (node) => node.OBJECT_NAME },
  {
    name: 'description',
    means: 'its description, where read',
    cell: (node) => node.OBJECT_DESCRIPTION ?? '',
  },
  {
    name: 'package',
    means: 'its package, where read',
    cell: (node) => node.OBJECT_PACKAGE ?? '',
  },
];

/** The rows below a node, every node at its depth (terse). */
function infoTreeSchemas(): RowSchemas<TreeNode> {
  const schemas: RowSchemas<TreeNode> = {
    CHILDREN: about(
      'for each object below it, at its depth',
      rows('CHILDREN', {
        columns: INFO_COLUMNS,
        header: 'none',
        get lists() {
          return schemas;
        },
      }),
    ),
  };
  return schemas;
}

/** The lists below a tree's own row. */
export const OBJECT_INFO_LISTS = infoTreeSchemas();

/** An object's tree: its own row, then every node below it at its depth. */
const OBJECT_INFO_DECLARATION = {
  heads: [],
  root: { columns: INFO_COLUMNS },
  lists: OBJECT_INFO_LISTS,
};

/** A list call's lists: each object asked a part, its tree or its failure. */
const OBJECT_INFO_LIST_CALL_LISTS = {
  asked: partsOf(
    'asked',
    ({ asked, failed }: AskedInfo) => [
      { head: 'asked' as const, value: asked },
      ...(failed === undefined
        ? []
        : [{ head: 'error' as const, value: JSON.stringify(failed.error) }]),
    ],
    'tree',
    byListing(OBJECT_INFO_DECLARATION, () => []),
    opensWith(headShape('asked', 'the object asked'), [
      headShape('error', 'what SAP answered when its read failed'),
    ]),
  ),
};

/** A list call's listing: no heads of its own, a part per object. */
const OBJECT_INFO_LIST_CALL_DECLARATION = {
  heads: [],
  lists: OBJECT_INFO_LIST_CALL_LISTS,
};

export const TOOL_DEFINITION = {
  name: 'GetObjectInfo',
  listing: listingModes({
    objectInfo: {
      when: [{ argument: 'objects', stated: false }],
      declaration: OBJECT_INFO_DECLARATION,
    },
    objectInfoListCall: {
      when: [{ argument: 'objects', stated: true }],
      declaration: OBJECT_INFO_LIST_CALL_DECLARATION,
    },
  }),
  available_in: ['onprem', 'cloud'] as const,
  ...onEveryVariant(
    toolDescription({
      tag: 'read-only',
      purpose: purpose(
        'Reads the repository browser of a package, class, program, function group or other repository object, with descriptions and packages when asked.',
      ),
      notes: [longRunning],
    }),
    schemaOn,
  ),
} as const;

/** One object asked by a list call, as its terse part reads it: what was asked, its tree or its failure. */
interface AskedInfo {
  readonly asked: string;
  readonly tree: TreeNode | undefined;
  readonly failed: FailedTree | undefined;
}

/** What a call answers from: whether a list was asked, the objects asked, and each one's entry. */
interface InfoRead {
  readonly listed: boolean;
  readonly asked: ReadonlyArray<{
    readonly type: string;
    readonly name: string;
  }>;
  readonly entries: readonly InfoEntry[];
}

/** Whether an entry is a root whose tree could not be read. */
function isFailedTree(entry: InfoEntry): entry is FailedTree {
  return 'error' in entry;
}

/** The answer before `detail`: the one tree, or the list of entries. */
function wholeAnswer({ listed, entries }: InfoRead): InfoEntry | InfoEntry[] {
  const [first] = entries;
  return listed || first === undefined ? [...entries] : first;
}

/**
 * What GetObjectInfo answers at each `detail`, selected before the reads
 * (`src/lib/detail`): terse the tree written by the listing writer — the
 * object's own row, then every node at its depth (type, name, description,
 * package); a list call each object under its `# asked` line, a failed one
 * with its `# error`. Medium and full the tree as JSON, as before. Raw never
 * reaches this table: the handler answers it as the documents read
 * (`wireAnswer`).
 */
const INFO_ANSWERS: ListAnswerTable<InfoRead, string | object> = {
  terse: (read) => {
    // A single call writes its tree, a list call its parts: the two declared
    // modes. A single call's failure never reaches here: the handler answers
    // it as the failure.
    if (!read.listed) {
      const [first] = read.entries;
      if (first === undefined || isFailedTree(first)) {
        throw new Error(
          'GetObjectInfo: a single call answers its failure, never a listing',
        );
      }
      return writeListing({
        declaration: TOOL_DEFINITION.listing[declared].objectInfo,
        heads: [],
        reading: first,
      });
    }
    return writeListing({
      declaration: TOOL_DEFINITION.listing[declared].objectInfoListCall,
      heads: [],
      reading: {
        asked: read.entries.map(
          (entry, i): AskedInfo => ({
            asked: `${read.asked[i]?.type ?? entry.OBJECT_TYPE} ${read.asked[i]?.name ?? entry.OBJECT_NAME}`,
            tree: isFailedTree(entry) ? undefined : entry,
            failed: isFailedTree(entry) ? entry : undefined,
          }),
        ),
      },
    });
  },
  // The answer whole, as full gives it: complete by construction.
  medium: (read) => writeWhole(wholeAnswer(read)),
  full: wholeAnswer,
  raw: wholeAnswer,
};

/**
 * GetObjectInfo at the level asked: at `raw` what ADT sent — the documents
 * the call's reads answered, the searches and metadata reads included, read
 * with the tool at full (`wireAnswer`, `src/lib/detail/wire.ts`).
 */
export async function handleGetObjectInfo(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetObjectInfo',
        shape: 'assembled',
      },
      () => objectInfo(context, { ...args, detail: 'full' }),
    );
  }
  return objectInfo(context, args);
}

async function objectInfo(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  // The schema holds the rules: the forms, the names, the types.
  const { logger } = context;
  const listed = args?.objects;
  let objects: Array<{ type: AdtTypeCode; name: string }>;
  if (listed !== undefined) {
    objects = [];
    for (const o of listed) {
      // The schema accepted the type on this variant: its code. A call that
      // bypassed the schema gets the schema's words.
      const text = o.object_type;
      const variant = variantOf(context.connection);
      const type = tableTypeOf(text, variant);
      if (type === undefined) {
        return return_error(
          notATableType('objects[].object_type', text, variant),
        );
      }
      objects.push({ type, name: o.object_name });
    }
  } else {
    const parentType = args.parent_type ?? '';
    const variant = variantOf(context.connection);
    const type = tableTypeOf(parentType, variant);
    if (type === undefined) {
      return return_error(notATableType('parent_type', parentType, variant));
    }
    objects = [{ type, name: args.parent_name ?? '' }];
  }
  logger?.info(
    `Building object info tree for ${objects.map((o) => `${o.type}/${o.name}`).join(', ')}`,
  );
  // The consumer's depth; absent, no bound of the server's (#391): every
  // subpackage is walked, as deep as the package goes.
  const maxDepth = args.maxDepth ?? Number.POSITIVE_INFINITY;
  const enrich = typeof args.enrich === 'boolean' ? args.enrich : true;
  const describe = args.include_descriptions === true;
  const asked = objects.map((o) => ({ ...o, maxDepth }));

  const shown = listAnswerAt(INFO_ANSWERS, levelOf(args));
  let ended: Ended = {};
  const entryOf = (
    o: { type: string; name: string },
    failed: IAdtFailure | Thrown,
  ): FailedTree => ({
    OBJECT_TYPE: o.type,
    OBJECT_NAME: o.name,
    error:
      'thrown' in failed
        ? thrownEntry(failed.thrown, 'read node structure')
        : failureEntry(failed.getError(), 'read node structure'),
  });
  const answered = await answer(
    { tool: 'GetObjectInfo', detail: detailOf(args) },
    () =>
      withSequentialFallback<IAdtResponse<InfoEntry[], IAdtError>>(
        context,
        async () => {
          ended = {};
          const trees = await buildTrees(
            context,
            asked,
            enrich,
            describe,
            ended,
          );
          if (trees.ended !== undefined) return trees.ended;
          const single = listed === undefined && trees.failures.get(0);
          if (single) {
            if ('thrown' in single) throw single.thrown;
            return single;
          }
          return ok(
            trees.roots.map((root) => {
              const failed = trees.failures.get(root.root);
              return failed === undefined
                ? treeNodeOf(root)
                : entryOf(asked[root.root], failed);
            }),
          );
        },
        async () => {
          ended = {};
          if (listed === undefined) {
            const only = asked[0];
            const leaves: LeafRead[] = [];
            const tree = await buildTree(
              context,
              createAdtClient(context.connection, logger).getUtils(ourUtils),
              only.type,
              only.name,
              0,
              only.maxDepth,
              enrich,
              describe,
              ended,
              leaves,
            );
            if (!tree.ok) return tree;
            if (ended.answer === undefined) {
              await describeLeaves(context, leaves, true);
            }
            return ok([tree.getResult().value]);
          }
          const read = await buildTreesSequential(
            context,
            asked,
            enrich,
            describe,
            ended,
          );
          if (read.ended !== undefined) return read.ended;
          return ok(
            read.trees.map((tree, i) =>
              tree.ok ? tree.getResult().value : entryOf(asked[i], tree),
            ),
          );
        },
      ),
    (trees: InfoEntry[]) =>
      shown({ listed: listed !== undefined, asked, entries: trees }),
  );
  // A credential failure the enrichment search answered ends the call as it came.
  return ended.answer ?? answered;
}
