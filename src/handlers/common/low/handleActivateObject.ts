import * as z from 'zod';
import { type AnswerTable, answerAt, wireAnswer } from '../../../lib/detail';
import { DETAIL_LEVELS } from '../../../lib/detail/levels';
/**
 * ActivateObject Handler - Universal ABAP Object Activation via ADT API
 *
 * **The one collision between this migration's rule and the library's
 * surface (task 13, spec 2026-09-12).** Every other write handler in this
 * migration hands its member an `analyse` strategy so a refusal ADT embeds in
 * a 200 — group activation's own masking family, already fixed once in this
 * repository (`project_adt_activation_masking.md`) — is read as a failure.
 * `AdtUtils.activateObjectsGroup` cannot take one: its signature is
 * `(objects, preauditRequested?)`, with no `options` parameter at all, so
 * there is nowhere to inject a strategy. Giving it the `<E extends
 * IAdtError>` shape every other member here has is tracked as issue #200 in
 * `@mcp-abap-adt/adt-clients` — not something this migration can decide.
 *
 * **The decision: call the per-object `activate()` instead, for the case
 * that matters.** Every family's own `activate(config, options)` DOES accept
 * `analyse` (`AdtDomain`, `AdtClass` via `AdtClassMemberBase`, `AdtInterface`,
 * `AdtFunctionGroup`, `AdtTable`, `AdtStructure`, `AdtDdl`, `AdtDataElement`,
 * `AdtBehaviorDefinition`, `AdtMetadataExtension` all do). A single-object
 * call — the common case for this tool, matching what every other low-level
 * `ActivateXLow` handler already does one object at a time — is served by
 * mapping the object's ADT type code to that family and calling its
 * `activate()` directly, carrying `analyseActivation`. No masking on that
 * path: `answer()` reads the strategy's verdict, not the HTTP status.
 *
 * **What per-object activation does NOT serve, and why the group member
 * stays for it.** Two cases fall back to `activateObjectsGroup`:
 *
 *   1. More than one object in the call. Activating N objects one at a time
 *      cannot reproduce group activation's cross-object dependency handling
 *      (a BDEF that only activates cleanly together with the DDLS it is
 *      "FOR BEHAVIOR OF") — this is a real semantic gap, not only a mapping
 *      gap, so looping per-object is not equivalent here.
 *   2. A single object whose ADT type code this dispatcher does not map to a
 *      family client (`FUGR/FF` needs a group name this array does not carry;
 *      `service_binding`/`service_definition`/other families this generic
 *      tool has never dispatched).
 *
 * **What that fallback path answers, and why a run id is not a lesser
 * answer.** ADT is asynchronous here, and always has been: `POST
 * /activation/runs` answering means the request was accepted — the object
 * references were valid and a run was queued — not that activation
 * finished. Waiting inside one call for a `finished`/`error` status was the
 * 18.x wrapper's own invention (an internal poll loop); ADT never promised
 * it, so this is not a capability this migration lost. The fallback answers
 * what the protocol actually said: accepted or not, by whether a run id
 * came back, and it says that what is still inactive was not read
 * (`RUN_NOT_ENDED_WORDS`) rather than inventing a verdict this call does not
 * have.
 *
 * What genuinely IS a gap, and stays one on this path: `activateObjectsGroup`
 * cannot judge a refusal the way every per-object `activate()` above does.
 * It takes no `options` parameter at all, so there is nowhere to inject
 * `analyse`, and a refusal ADT embeds in this path's answer is not read as a
 * failure — the same masking family this repository has already fixed
 * twice, left open here. That is issue #200 in `@mcp-abap-adt/adt-clients`,
 * surfaced here, in the PR description and in the release notes — not fixed
 * by this migration.
 */

import {
  behaviorDefinitionDocuments,
  classDocuments,
  dataElementDocuments,
  ddlDocuments,
  domainDocuments,
  functionGroupDocuments,
  interfaceDocuments,
  metadataExtensionDocuments,
  programDocuments,
  structureDocuments,
  tableDocuments,
  wireItself,
} from '@mcp-abap-adt/adt-clients';
import { buildObjectUri, TEXT_ELEMENTS } from '@mcp-abap-adt/adt-clients/core';
import type {
  AdtUtilityCode,
  IAdtGroupActivationReference,
  IAdtListedReference,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import {
  ACTIVATION_CODES,
  ACTIVATION_NAMES,
  type AdtCodes,
  COMPACT_ACTIVATE,
  codesWithNames,
  MAIN_TYPE_SENTENCE,
  NAME_CASE_SENTENCE,
  type ProjectionVariant,
  SINGLE_ACTIVATION,
  SINGLE_ACTIVATION_NAMES,
  SINGLE_ACTIVATION_ROUTES,
  TYPE_NAMES,
  type TypeName,
} from '../../../lib/adtProjections';
import {
  acceptedCodeOf,
  acceptedOf,
  activationParentDescription,
  type GroupObject,
  namesItsParent,
  notAccepted,
} from '../../../lib/adtTypeCode';
import {
  type AnswerContext,
  answer,
  answerFailure,
  type McpResult,
} from '../../../lib/answer';
import {
  createAdtClient,
  createOnPremAdtClient,
  variantOf,
} from '../../../lib/clients';
import { activateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { activationRouteOf } from '../../../lib/strategies/activationEndpoint';
import {
  activationUri,
  functionGroupNamed,
  judgedActivation,
  namedUris,
} from '../../../lib/strategies/activationJudged';
import {
  listedParts,
  noteClassesOfParts,
  PARTS_SENTENCE,
  parentRequired,
  partsOfOneClass,
  separateParts,
  startedActivationAnswer,
} from '../../../lib/strategies/activationParts';
import {
  type ActivationMessage,
  type ActivationRunOutcome,
  activationVerdict,
  awaitActivationRun,
  isRefusal,
} from '../../../lib/strategies/activationRun';
import type { ActivationPart } from '../../../lib/strategies/activationWorklist';
import {
  DETAIL_WORDS,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import {
  checkModuleReferences,
  moduleGroupOf,
} from '../../../lib/strategies/functionModuleGroup';
import { projectActivation } from '../../../lib/strategies/projections';
import type { AdtReading } from '../../../lib/strategies/reading';
import { ourUtils, resultsFor } from '../../../lib/strategies/resultSets';
import { failedWith, succeededWith } from '../../../lib/strategies/sequence';
import { withStep } from '../../../lib/strategies/step';
import type { StepError } from '../../../lib/strategies/stepResponse';
import { return_error } from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';
import type { XmlRead } from '../../../lib/xml/tree';

/**
 * The APIs whose own `activate()` this dispatcher reaches directly: those of
 * `SINGLE_ACTIVATION_ROUTES`, which names each code and kind a single object
 * is activated by (the tables' `activate`). Every other code
 * goes to group activation; see the module doc comment.
 */
type SingleActivationApi =
  (typeof SINGLE_ACTIVATION_ROUTES)[keyof typeof SINGLE_ACTIVATION_ROUTES]['api'];

/**
 * What `preaudit` does on `variant`, for both activation tools: the codes and
 * kinds a single object is activated by through its own type's activation
 * there (`SINGLE_ACTIVATION`), and the names standing for those codes
 * (`SINGLE_ACTIVATION_NAMES`).
 */
export function preauditDescription(variant: ProjectionVariant): string {
  return `Request pre-audit before activation. Default: true. Sent as preauditRequested on both paths, single-object activation and group activation. With true a system may answer the objects still inactive and activate nothing. These codes and kinds (either case) and names (lower case) take single-object activation: ${[...SINGLE_ACTIVATION[variant], ...SINGLE_ACTIVATION_NAMES[variant]].join(', ')}. So does a main type or a search name standing for one of these codes; any other call is a group activation.`;
}

/**
 * What the text elements' codes are, for `objects[].type`: a write of text
 * elements lands inactive beside its object, and one activation naming both
 * activates both (measured on premise and on the cloud,
 * `texts-translation.md` §8, §10, §12.1, §13.4).
 */
const TEXT_ELEMENTS_SENTENCE =
  "PROG/PX is a program's text elements, or with parentName a function group's; CLAS/OCX is a class's text elements; each is activated together with its object when both are named.";

/**
 * What `objects[].type` takes on `variant`: a code a group activation takes
 * (`ACTIVATION_CODES`), or a name standing for one (`ACTIVATION_NAMES`); one
 * object alone also by the kind its own activation serves
 * (`SINGLE_ACTIVATION`).
 */
export function activationTypeDescription(variant: ProjectionVariant): string {
  const named = new Set<string>(ACTIVATION_NAMES[variant]);
  const kinds = SINGLE_ACTIVATION[variant].filter(
    (name) => !name.includes('/') && !named.has(name),
  );
  return `Object type: an ADT type code (either case), or a name standing for one (in brackets after it): ${codesWithNames(ACTIVATION_CODES[variant], ACTIVATION_NAMES[variant])}. One object alone may also be named ${kinds.join(', ')}. ${TEXT_ELEMENTS_SENTENCE} ${PARTS_SENTENCE} ${NAME_CASE_SENTENCE} ${MAIN_TYPE_SENTENCE}`;
}

export const TOOL_DEFINITION = {
  name: 'ActivateObjectLow',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: activateTool({
      tag: 'low-level',
      object: 'one or several ABAP repository objects of any type together',
      how: ', each by its name and type',
    }),
    inputSchema: activateObjectSchema(variant),
  })),
} as const;

/** ActivateObjectLow's input on `variant`. */
function activateObjectSchema(variant: ProjectionVariant) {
  return z.object({
    objects: z
      .array(
        z.object({
          name: z.string().describe('Object name in uppercase'),
          type: z.string().describe(activationTypeDescription(variant)),
          parentName: z
            .string()
            .optional()
            .describe(activationParentDescription(variant)),
        }),
      )
      .describe(
        "Array of objects to activate. Each object must have 'name' and 'type', and 'parentName' where its type needs one.",
      ),
    preaudit: z.boolean().optional().describe(preauditDescription(variant)),
    detail: z
      .enum(DETAIL_LEVELS)
      .default('terse')
      .optional()
      .describe(DETAIL_WORDS),
  });
}

/**
 * One object of the tool's argument, as the caller sent it: `type` is text
 * from outside the type system, checked once by {@link activationPlan}.
 */
export interface ActivationObject {
  name: string;
  type: string;
  parentName?: string;
}

/**
 * A group activation's references, typed by the variant they are sent on
 * (`IAdtGroupActivationReference<V>`): the codes a group activation takes
 * there, each naming its parent where the tables give its code one. `parts`
 * are the ones no name addresses: SAP's list of inactive objects gives their
 * references (`listedParts`).
 */
export type GroupActivation =
  | {
      readonly variant: 'onprem';
      readonly references: IAdtGroupActivationReference<'onprem'>[];
      readonly parts?: readonly ActivationPart[];
    }
  | {
      readonly variant: 'cloud';
      readonly references: IAdtGroupActivationReference<'cloud'>[];
      readonly parts?: readonly ActivationPart[];
    };

/**
 * What an activation does, decided once at the tool's boundary: one object
 * activated through its own API's `activate()`, or a group activation of
 * references the tables type.
 */
export type ActivationPlan =
  | {
      readonly single: {
        readonly api: SingleActivationApi;
        readonly name: string;
      };
    }
  | { readonly group: GroupActivation };

/**
 * `text` as the boundary of `objects[].type` reads it on `variant`: a code
 * of the group activation, a name standing for one or a main type of one
 * code is that code ({@link acceptedCodeOf}, the case rule included: `VIEW`
 * is `VIEW/DV`, `view` is `DDLS/DF`), read once here, so one object of a
 * name is routed exactly as one object of its code (every single-object
 * code is a group activation code, `adtBoundary.typecheck.ts`). Any other
 * text — a kind of a single-object activation, or what is refused — stays
 * as sent.
 */
function activationTextOf(text: string, variant: ProjectionVariant): string {
  return (
    acceptedCodeOf(
      text,
      ACTIVATION_CODES[variant],
      ACTIVATION_NAMES[variant],
    ) ?? text
  );
}

/**
 * The boundary of `objects[].type` on `variant`: one object of a code or
 * kind of `SINGLE_ACTIVATION`, or of a name standing for such a code, is
 * activated through its API; every other call is a group activation, each
 * type a code of `ACTIVATION_CODES` or a name of `ACTIVATION_NAMES` standing
 * for one. A main type one code has stands for
 * that code ({@link activationTextOf}). Anything else is refused in fixed
 * words naming what the argument takes there — for a main type two codes
 * share, those codes — and nothing is sent.
 */
export function activationPlan(
  sent: readonly ActivationObject[],
  variant: ProjectionVariant,
): ActivationPlan | string {
  const separated = separateParts(sent);
  if (typeof separated === 'string') return separated;
  const { parts } = separated;
  const objects = separated.objects.map((obj) => ({
    ...obj,
    type: activationTextOf(obj.type, variant),
  }));
  const withParts = parts.length === 0 ? {} : { parts };
  const [only] = objects;
  if (sent.length === 1 && only !== undefined) {
    const single = acceptedOf(only.type, SINGLE_ACTIVATION[variant]);
    if (single !== undefined) {
      return {
        single: { api: SINGLE_ACTIVATION_ROUTES[single].api, name: only.name },
      };
    }
  }
  if (variant === 'onprem') {
    const references = groupReferences(
      objects,
      ACTIVATION_CODES.onprem,
      ACTIVATION_NAMES.onprem,
      variant,
    );
    return typeof references === 'string'
      ? references
      : { group: { variant, references, ...withParts } };
  }
  const references = groupReferences(
    objects,
    ACTIVATION_CODES.cloud,
    ACTIVATION_NAMES.cloud,
    variant,
  );
  return typeof references === 'string'
    ? references
    : { group: { variant, references, ...withParts } };
}

/**
 * The group activation's references of `objects` (their types already read
 * by {@link activationTextOf}): each type a code of `codes` or a name of
 * `names` standing for one, and each object of a code the tables give a
 * parent naming it in `parentName`. Anything else is refused in fixed words
 * and nothing is sent.
 */
function groupReferences<C extends AdtUtilityCode, N extends TypeName>(
  objects: readonly ActivationObject[],
  codes: readonly C[],
  names: readonly N[],
  variant: ProjectionVariant,
) {
  const references: GroupObject<C | (typeof TYPE_NAMES)[N]>[] = [];
  for (const obj of objects) {
    const type = acceptedCodeOf(obj.type, codes, names);
    if (type === undefined) {
      return notAccepted(
        'objects[].type',
        obj.type,
        [
          ...codes,
          ...names,
          ...(objects.length === 1 ? SINGLE_ACTIVATION[variant] : []),
        ],
        codes,
      );
    }
    references.push({ ...obj, type, ...textElementsAddress(obj, type) });
  }
  const addressed = references.filter(namesItsParent);
  const unaddressed = references.find((obj) => !namesItsParent(obj));
  return unaddressed === undefined
    ? addressed
    : parentRequired(unaddressed.name, unaddressed.type);
}

/**
 * The address of a `PROG/PX` reference: a program's text elements, or with
 * `parentName` a function group's, at
 * `/sap/bc/adt/textelements/functiongroups/{group}` — the address decides
 * which (measured on premise and on the cloud: the pair, and the text
 * elements alone, activated, `texts-translation.md` §12.1, §13.4). The
 * library sends a `PROG/PX` reference at its `uri` (adt-clients 46.1.0), so
 * the address is set here, from the name or the parent, never taken as sent.
 * Every other code is addressed by its code (`buildObjectUri`).
 */
function textElementsAddress(
  obj: ActivationObject,
  type: AdtUtilityCode,
): { uri?: string } {
  if (type !== 'PROG/PX') return {};
  return {
    uri:
      obj.parentName === undefined
        ? TEXT_ELEMENTS.uri('program', obj.name)
        : TEXT_ELEMENTS.uri('functionGroup', obj.parentName),
  };
}

/**
 * A group activation's first request, `POST /activation/runs`, on the
 * variant its references are typed for: the on-premise client for an
 * on-premise group (it may hold codes only `ADT_TYPES_ONPREM` activates), the
 * client of what both modern tables serve for a cloud one.
 */
function startGroupActivation(
  context: HandlerContext,
  group: GroupActivation,
  listed: readonly IAdtListedReference[],
  preaudit: boolean,
) {
  const { connection, logger } = context;
  noteClassesOfParts(group);
  return withAdtHeaders(context, 'utils.activateObjectsGroup', (headers) =>
    group.variant === 'onprem'
      ? createOnPremAdtClient(connection, logger)
          .getUtils(ourUtils)
          .activateObjectsGroup([...group.references, ...listed], preaudit, {
            headers,
            analyse: analyseException,
          })
      : createAdtClient(connection, logger)
          .getUtils(ourUtils)
          .activateObjectsGroup([...group.references, ...listed], preaudit, {
            headers,
            analyse: analyseException,
          }),
  );
}

/**
 * A group activation of parts of one class (`partsOfOneClass`), or on a
 * system whose capability map does not read `activation/runs` served
 * (SAP_BASIS 751 and 7.40, or a system it knows nothing of): the one
 * synchronous `POST /sap/bc/adt/activation` of the same references (`activateObjects`),
 * judged by `analyseActivation` — the answer is in its body, as a single
 * object's is.
 */
function activateSynchronously(
  context: HandlerContext,
  group: GroupActivation,
  listed: readonly IAdtListedReference[],
  preaudit: boolean,
) {
  const { connection, logger } = context;
  noteClassesOfParts(group);
  return withAdtHeaders(context, 'utils.activateObjects', (headers) =>
    judgedActivation(context, activatedUris(group, listed), (analyse) =>
      group.variant === 'onprem'
        ? createOnPremAdtClient(connection, logger)
            .getUtils(ourUtils)
            .activateObjects([...group.references, ...listed], preaudit, {
              headers,
              analyse,
            })
        : createAdtClient(connection, logger)
            .getUtils(ourUtils)
            .activateObjects([...group.references, ...listed], preaudit, {
              headers,
              analyse,
            }),
    ),
  );
}

/** The uris a group activation names, its parts' as SAP lists them. */
function activatedUris(
  group: GroupActivation,
  listed: readonly IAdtListedReference[],
): string[] {
  return [
    ...namedUris(group.references),
    ...listed.map((reference) => reference.listed.uri),
  ];
}

/** What a group activation answered: a run, or the synchronous document. */
type GroupAnswer =
  | { readonly runs: ActivationRunOutcome }
  | { readonly synchronous: AdtReading<XmlRead> };

type ActivateObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

function activateFamily(
  context: HandlerContext,
  client: IServerAdtClient,
  api: SingleActivationApi,
  name: string,
  preauditRequested: boolean,
) {
  switch (api) {
    case 'class':
      return withAdtHeaders(context, 'class.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'CLAS/OC')],
          (analyse) =>
            client
              .getClass(resultsFor(classDocuments))
              .activate(
                { className: name },
                { headers, preauditRequested, analyse },
              ),
        ),
      );
    case 'program':
      // A program is activated on premise only (`ADT_TYPES_ONPREM`).
      return withAdtHeaders(context, 'program.activate', (headers) =>
        judgedActivation(context, [buildObjectUri(name, 'PROG/P')], (analyse) =>
          createOnPremAdtClient(context.connection, context.logger)
            .getProgram(resultsFor(programDocuments))
            .activate(
              { programName: name },
              { headers, preauditRequested, analyse },
            ),
        ),
      );
    case 'interface':
      return withAdtHeaders(context, 'interface.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'INTF/OI')],
          (analyse) =>
            client
              .getInterface(resultsFor(interfaceDocuments))
              .activate(
                { interfaceName: name },
                { headers, preauditRequested, analyse },
              ),
        ),
      );
    case 'functionGroup':
      return withAdtHeaders(context, 'functionGroup.activate', (headers) =>
        judgedActivation(context, functionGroupNamed(name), (analyse) =>
          client
            .getFunctionGroup(resultsFor(functionGroupDocuments))
            .activate(
              { functionGroupName: name },
              { headers, preauditRequested, analyse },
            ),
        ),
      );
    case 'table':
      return withAdtHeaders(context, 'table.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'TABL/DT')],
          (analyse) =>
            client
              .getTable(resultsFor(tableDocuments))
              .activate(
                { tableName: name },
                { headers, preauditRequested, analyse },
              ),
        ),
      );
    case 'structure':
      return withAdtHeaders(context, 'structure.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'TABL/DS')],
          (analyse) =>
            client
              .getStructure(resultsFor(structureDocuments))
              .activate(
                { structureName: name },
                { headers, preauditRequested, analyse },
              ),
        ),
      );
    case 'ddl':
      return withAdtHeaders(context, 'ddl.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'DDLS/DF')],
          (analyse) =>
            client
              .getDdl(resultsFor(ddlDocuments))
              .activate(
                { ddlName: name },
                { headers, preauditRequested, analyse },
              ),
        ),
      );
    case 'domain':
      return withAdtHeaders(context, 'domain.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'DOMA/DD')],
          (analyse) =>
            client
              .getDomain(resultsFor(domainDocuments))
              .activate(
                { domainName: name },
                { headers, preauditRequested, analyse },
              ),
        ),
      );
    case 'dataElement':
      return withAdtHeaders(context, 'dataElement.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'DTEL/DE')],
          (analyse) =>
            client
              .getDataElement(resultsFor(dataElementDocuments))
              .activate(
                { dataElementName: name },
                { headers, preauditRequested, analyse },
              ),
        ),
      );
    case 'behaviorDefinition':
      return withAdtHeaders(context, 'behaviorDefinition.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'BDEF/BDO')],
          (analyse) =>
            client
              .getBehaviorDefinition(resultsFor(behaviorDefinitionDocuments))
              .activate({ name }, { headers, preauditRequested, analyse }),
        ),
      );
    case 'metadataExtension':
      return withAdtHeaders(context, 'metadataExtension.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(name, 'DDLX/EX')],
          (analyse) =>
            client
              .getMetadataExtension(resultsFor(metadataExtensionDocuments))
              .activate({ name }, { headers, preauditRequested, analyse }),
        ),
      );
  }
}

/**
 * One object activated through its own API's `activate()`, `preaudit` sent as
 * its `preauditRequested`: its verdict.
 */
function activateSingle(
  context: HandlerContext,
  single: { readonly api: SingleActivationApi; readonly name: string },
  detail: 'terse' | 'full' | 'raw',
  preaudit: boolean,
  tool: string,
) {
  const client = createAdtClient(context.connection, context.logger);
  return answer(
    { tool, detail },
    () => activateFamily(context, client, single.api, single.name, preaudit),
    projectActivation(detail),
  );
}

/**
 * `tool`: the name of the tool that was called, which every answer names —
 * this handler serves `ActivateObjectLow` (its own definition) and
 * `ActivateObjects` (`handleActivateObjects`).
 */
/** The type of a function module as a reference names it: its code, or a name standing for it (`TYPE_NAMES`). */
const MODULE_CODE: AdtCodes<'FUGR/FF'> = 'FUGR/FF';
const MODULE_TYPES: ReadonlySet<string> = new Set(
  [
    MODULE_CODE,
    ...Object.entries(TYPE_NAMES)
      .filter(([, code]) => code === MODULE_CODE)
      .map(([name]) => name),
  ].map((type) => type.toUpperCase()),
);

/**
 * The objects of an activation, each named upper-case, with a function
 * module given without its group (no `parentName`) under the group SAP's
 * repository search names: one search each, before anything else is sent;
 * the first failed search is the call's answer.
 */
export async function withModuleParents(
  context: HandlerContext,
  objects: readonly {
    readonly type: string;
    readonly name: string;
    readonly parentName?: string | undefined;
  }[],
): Promise<
  | { readonly failed: McpResult }
  | {
      readonly objects: {
        type: string;
        name: string;
        parentName?: string;
      }[];
    }
> {
  const named: {
    type: string;
    name: string;
    parentName?: string;
  }[] = [];
  for (const obj of objects) {
    let parentName = obj.parentName;
    if (!parentName && MODULE_TYPES.has(obj.type.toUpperCase())) {
      const found = await moduleGroupOf(context, obj.name, undefined);
      if (!found.ok) return { failed: answerFailure(found.getError()) };
      parentName = found.getResult().value;
    }
    named.push({
      type: obj.type,
      name: obj.name.toUpperCase(),
      ...(parentName ? { parentName } : {}),
    });
  }
  return { objects: named };
}

export async function handleActivateObject(
  context: HandlerContext,
  params: ActivateObjectArgs,
  tool: string = TOOL_DEFINITION.name,
): Promise<McpResult> {
  const { connection, logger } = context;
  const args = params;

  if (
    !args.objects ||
    !Array.isArray(args.objects) ||
    args.objects.length === 0
  ) {
    return return_error(
      new Error(
        'Missing required parameter: objects (must be non-empty array)',
      ),
    );
  }

  const preaudit = args.preaudit !== false; // default true
  const detail = detailOf(args);
  const client = createAdtClient(connection, logger);

  // An object is named by its type, name and parent, never by a uri: the
  // library builds the address of what a name addresses, and SAP's own list
  // gives the reference of a class's part (`listedParts`).
  // A function module given without its group (no `parentName`) is
  // activated under the group SAP's repository search names
  // (`withModuleParents`).
  const parented = await withModuleParents(context, args.objects);
  if ('failed' in parented) return parented.failed;
  const activationObjects = parented.objects;
  const plan = activationPlan(activationObjects, variantOf(connection));
  const runShown = answerAt(runAnswers(activationObjects), levelOf(args));
  if (typeof plan === 'string') return return_error(new Error(plan));

  logger?.info(`Starting activation of ${activationObjects.length} object(s)`);

  // An activation assembles its reads (a group's run and results; one
  // object's activation): at `raw` the documents, as SAP sent
  // them, in read order — the tool's shape, whichever path the call takes.
  if (detail === 'raw') {
    return wireAnswer({ connection, tool, shape: 'assembled' }, () =>
      handleActivateObject(context, { ...params, detail: 'full' }, tool),
    );
  }

  if ('single' in plan)
    return activateSingle(context, plan.single, detail, preaudit, tool);

  // Group activation: multiple objects, or a single object of a type this
  // dispatcher does not map to a family client. Parts of one class go to the
  // synchronous `POST /activation`; else the endpoint is the system's
  // capability map's (its logon's discovery): `activation/runs` served, the
  // run; else (SAP_BASIS 751 and 7.40, or a system it knows nothing of) the
  // one synchronous `POST /activation`, whose document says what happened.
  // Where runs are offered — **three requests, because only the third says
  // what happened.** The POST
  // answers `202` with the run id in `Location` and a body that carries
  // nothing, so a handler that stopped there had acceptance and no verdict —
  // and the empty body parses to zero messages, which reads exactly like "no
  // errors". `getActivationRun` then says whether the run is still going, and
  // `getActivationResults` carries the `chkl:messages` the single-object
  // endpoint answers inline. See `lib/strategies/activationRun.ts`.
  // The inactive list read after a silent results checklist is judged on
  // the wire as it came (`stillInactiveAmong`).
  const utils = client.getUtils({ ...ourUtils, inactive: wireItself });
  const parts = await listedParts(context, plan.group.parts, { tool, detail });
  if ('answered' in parts) return parts.answered;
  const { listed } = parts;
  return answer(
    { tool, detail },
    async () => {
      // SAP ignores the group of a module's address (#2): each module
      // reference's group is checked before the run starts.
      const refused = await checkModuleReferences(
        context,
        plan.group.references,
      );
      if (refused !== undefined) return refused;
      // Which endpoint: parts of one class alone, the synchronous one; else
      // the system's capability map (its logon's discovery); no discovery is
      // read here.
      if (
        partsOfOneClass(plan.group) ||
        activationRouteOf(context) === 'classic'
      ) {
        const done = await activateSynchronously(
          context,
          plan.group,
          listed,
          preaudit,
        );
        if (!done.ok) return failedWith<GroupAnswer>(done.getError());
        return succeededWith<GroupAnswer>({
          synchronous: done.getResult().value,
        });
      }
      const started = await startGroupActivation(
        context,
        plan.group,
        listed,
        preaudit,
      );
      if (!started.ok) return failedWith<GroupAnswer>(started.getError());
      const runId = started.getResult().value;
      const outcome = await awaitActivationRun(
        utils,
        runId,
        analyseException,
        [
          ...plan.group.references.map((reference) => ({
            name: reference.name,
            type: reference.type,
            uri: activationUri(reference),
          })),
          ...listed.map((reference) => reference.listed),
        ],
        activatedUris(plan.group, listed),
      );
      // Reading the run failed: the method's error as it is, with its step.
      if (outcome.failure !== undefined)
        return failedWith<GroupAnswer>(outcome.failure);
      // A silent results checklist with run references still listed: not
      // activated, those entries named.
      if (
        outcome.stillInactive !== undefined &&
        outcome.stillInactive.length > 0
      )
        return failedWith<GroupAnswer>(notActivatedRun(outcome));
      // A run whose results carry an error-severity message: refused, an
      // error with SAP's messages, as a single object's refusal is.
      const refusal = refusedRun(outcome, activationObjects.length);
      if (refusal !== undefined) return failedWith<GroupAnswer>(refusal);
      return succeededWith<GroupAnswer>({ runs: outcome });
    },
    (answered) =>
      'synchronous' in answered
        ? projectActivation(detail)(answered.synchronous)
        : runShown(answered.runs),
  );
}

/**
 * A run whose results said no activation ran, with no message, and whose
 * references the inactive list still names: a failure carrying them, rendered
 * as `still_inactive`.
 */
function notActivatedRun(outcome: ActivationRunOutcome) {
  const stillInactive = outcome.stillInactive ?? [];
  return {
    origin: 'refusal' as const,
    message: `Activation run ${outcome.runId} finished without activating: its results say no activation ran and give no message, and the inactive list still names ${stillInactive.length} object(s) of the run.`,
    stillInactive,
  };
}

/**
 * A run whose results carry an error-severity message: a refusal naming each
 * refused object and SAP's words, with every message of the results as SAP
 * listed them. The count is of objects, not messages: the distinct objects
 * an error-severity message is about — the run's object it names, by `href`
 * or by `objName` (`uri`, `activationMessagesOf`), else the `objName` it
 * states, once.
 * Where the results state `activationExecuted="false"`, SAP activated none
 * of the objects, and the words say so. `undefined` for a run with no such
 * message, and for one that answered no run id (no run was read, so no
 * message is SAP's).
 */
function refusedRun(
  outcome: ActivationRunOutcome,
  objects: number,
): (StepError & { readonly messages: ActivationMessage[] }) | undefined {
  if (outcome.runId === '') return undefined;
  const refusals = outcome.messages.filter(isRefusal);
  if (refusals.length === 0) return undefined;
  const refused = new Set(
    refusals.flatMap((m) => {
      const object = m.uri ?? m.objectName;
      return object === undefined ? [] : [object];
    }),
  );
  const verdict =
    refused.size === 0
      ? `finished with ${refusals.length} error message(s) about none of the ${objects} object(s) it was given`
      : `finished and refused ${refused.size} of ${objects} object(s)`;
  const none =
    outcome.executed === false
      ? `; its results say activationExecuted="false": none of the ${objects} object(s) was activated`
      : '';
  return {
    origin: 'refusal',
    message:
      `Activation run ${outcome.runId} ${verdict}${none}: ` +
      refusals
        .map((m) => `${m.objectName ? `${m.objectName}: ` : ''}${m.text}`)
        .join('; '),
    messages: outcome.messages,
  };
}

/**
 * A finished run at each `detail` (terse answers, step 5): terse its verdict
 * as the synchronous activation answers it — `activated`, and
 * `nothing_to_activate` and SAP's messages only when there are any; medium
 * the run with its id, status and messages; full the answer before `detail`,
 * which repeats the objects sent and explains itself in prose.
 */
function runAnswers(
  activationObjects: readonly ActivationObject[],
): AnswerTable<ActivationRunOutcome, object> {
  const full = (outcome: ActivationRunOutcome) =>
    runAnswer(outcome, activationObjects);
  return {
    terse: (outcome) => {
      const answered = full(outcome);
      if (!answered.accepted) return { accepted: false, activated: null };
      return {
        activated: answered.activated,
        ...(answered.nothing_to_activate === true
          ? { nothing_to_activate: true }
          : {}),
        ...(answered.messages.length > 0
          ? { messages: answered.messages }
          : {}),
      };
    },
    medium: (outcome) => {
      const {
        objects: _objects,
        message: _message,
        ...answered
      } = full(outcome);
      return answered;
    },
    full,
    // Never reached: a group's `raw` is its wire documents (`wireAnswer`).
    raw: full,
  };
}

/** A finished run, as `ActivateObjectLow` answered it before `detail` (full). */
function runAnswer(
  outcome: ActivationRunOutcome,
  activationObjects: readonly ActivationObject[],
) {
  // A run id is the only evidence that anything was accepted —
  // `utilActivationRunId` answers `''` when no `Location` header carried
  // one. `accepted` says so rather than being hardcoded true.
  const accepted = outcome.runId !== '';
  // `activated` is a verdict, and `null` only where there genuinely is
  // none: no run id came back, so no run was read. A run is waited for
  // until it ends, and its verdict is SAP's own: its results'
  // `activationExecuted` (false for a run SAP cancelled, "Activation was
  // cancelled.", whatever the messages' severity) and no error-severity
  // message; where the results state no `activationExecuted`, the
  // messages alone decide — the errata is explicit that only such a
  // message is a failure.
  const activated = !accepted
    ? null
    : outcome.status !== 'failed' &&
      activationVerdict(outcome.executed, outcome.messages);
  // As the single-object answer says it: SAP ran no activation and gave
  // no message to explain it — nothing to activate.
  const nothingToActivate =
    outcome.executed === false && outcome.messages.length === 0;
  return {
    accepted,
    run_id: accepted ? outcome.runId : null,
    run_status: outcome.status || null,
    activated,
    messages: outcome.messages,
    ...(nothingToActivate ? { nothing_to_activate: true } : {}),
    objects_count: activationObjects.length,
    objects: activationObjects,
    message: !accepted
      ? `activateObjectsGroup did not accept the request for ${activationObjects.length} ` +
        'object(s) — no run id came back, so there is no evidence a run was ' +
        'queued at all.'
      : activated
        ? `Activation run ${outcome.runId} finished for ${activationObjects.length} object(s) with no ` +
          "error-severity message. still_inactive, where present, names what SAP's list of " +
          'inactive objects still holds of them.'
        : `Activation run ${outcome.runId} finished without activating ${activationObjects.length} ` +
          'object(s): its results say activationExecuted="false"' +
          (outcome.messages.length === 0
            ? ', with no message: nothing to activate.'
            : `: ${outcome.messages
                .map(
                  (m) =>
                    `${m.type} ${m.objectName ? `${m.objectName}: ` : ''}${m.text}`,
                )
                .join('; ')}`),
  };
}

/**
 * The compact names `HandlerWrite` activate activates from `object_type` alone on
 * the variant declared for `connection` (`COMPACT_ACTIVATE`): what its
 * refusal lists.
 */
export function compactActivatableTypes(connection: object): readonly string[] {
  return COMPACT_ACTIVATE[variantOf(connection)];
}

/** The step a run start's failure arose at. */
const START_ACTIVATION_RUN = 'start activation run';

/** A run start SAP answered with no run id: the fixed words. */
export const RUN_START_WITHOUT_ID =
  'SAP answered the activation run start without a run id: no Location header carried one, so the run cannot be read.';

/**
 * The activation in one request (compact `HandlerWrite` activate; spec §4.6, one
 * ADT request per tool call).
 *
 * One object of a type the per-object activation maps is that activation —
 * the same request and answer as `handleActivateObject`; parts of one class
 * are the one `POST /activation`, with its verdict. Every other call is the
 * one `POST /activation/runs`, answered `{ run_id }`: the run was
 * accepted and has no verdict yet. Its status and its messages are separate
 * reads by that id (`handleGetActivationStatus`,
 * `handleGetActivationResults`); waiting between them is the caller's.
 */
export async function handleActivateObjectOnce(
  context: HandlerContext,
  params: ActivateObjectArgs,
) {
  const { connection } = context;
  const args = params;
  if (
    !args.objects ||
    !Array.isArray(args.objects) ||
    args.objects.length === 0
  ) {
    return return_error(
      new Error(
        'Missing required parameter: objects (must be non-empty array)',
      ),
    );
  }
  const parented = await withModuleParents(context, args.objects);
  if ('failed' in parented) return parented.failed;
  const plan = activationPlan(parented.objects, variantOf(connection));
  if (typeof plan === 'string') return return_error(new Error(plan));
  return activatePlanOnce(context, plan, args.preaudit);
}

/**
 * An activation decided at its tool's boundary ({@link ActivationPlan}), in
 * one request: one object through its own API's `activate()`, or parts of one
 * class as one `POST /activation` (`partsOfOneClass`), answered with the
 * verdict; any other group as one `POST /activation/runs`, answered
 * `{ run_id }`.
 */
export async function activatePlanOnce(
  context: HandlerContext,
  plan: ActivationPlan,
  preauditRequested?: boolean,
) {
  const preaudit = preauditRequested !== false;
  if ('single' in plan)
    return activateSingle(
      context,
      plan.single,
      'terse',
      preaudit,
      'HandlerWrite',
    );
  const asked: AnswerContext = { tool: 'HandlerWrite', detail: 'terse' };
  const parts = await listedParts(context, plan.group.parts, asked);
  if ('answered' in parts) return parts.answered;
  if (partsOfOneClass(plan.group)) {
    return answer(
      asked,
      () => activateSynchronously(context, plan.group, parts.listed, preaudit),
      projectActivation('terse'),
    );
  }
  return answer(
    asked,
    async () => {
      const refused = await checkModuleReferences(
        context,
        plan.group.references,
      );
      if (refused !== undefined) return refused;
      const started = await startGroupActivation(
        context,
        plan.group,
        parts.listed,
        preaudit,
      );
      if (!started.ok) {
        return failedWith<string>(
          withStep(started.getError(), START_ACTIVATION_RUN),
        );
      }
      // A run is read by its id alone, and the id travels only in `Location`:
      // an answer without one started nothing the caller can read.
      const runId = started.getResult().value;
      if (runId === '') {
        return failedWith<string>(
          withStep(
            { message: RUN_START_WITHOUT_ID, origin: 'refusal' },
            START_ACTIVATION_RUN,
          ),
        );
      }
      return succeededWith(runId);
    },
    startedActivationAnswer,
  );
}
