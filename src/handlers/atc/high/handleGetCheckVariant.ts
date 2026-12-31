import { checkVariantDocuments } from '@mcp-abap-adt/adt-clients';
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import { wireAnswer } from '../../../lib/detail';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { analyseException } from '../../../lib/readings';
import {
  type CheckVariantReading,
  parseCheckVariant,
} from '../../../lib/strategies/checkVariantDocument';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { succeeded } from '../../../lib/strategies/stepResponse';
import {
  type ClassicCheckVariant,
  readClassicCheckVariant,
} from './classicCheckVariant';

/**
 * A check variant with its checks: a repository variant (`CHKV/TYP`) from
 * ADT, a classic one from its tables (`classicCheckVariant.ts`) when ADT
 * answers `404` for the name. The answer says which kind it is and which
 * route read it. ADT names a check by its own name; the tables name the
 * class that implements it and the parameters by the check's internal
 * names, so a classic variant's checks are answered as `class`.
 */
export const TOOL_DEFINITION = {
  name: 'GetCheckVariant',
  available_in: ['onprem'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose(
        'Reads an ATC check variant, repository or classic (Code Inspector): its checks and their parameter values; what of them stays unread comes first.',
      ),
    }),
  ),
  inputSchema: z.object({
    check_variant_name: requiredText(
      'check_variant_name is required. ListCheckVariants names them.',
    ).describe('Check variant name.'),
    version: READ_VERSION_FIELD,
    ...ASSEMBLED_DETAIL_SHAPE,
  }),
} as const;

type GetCheckVariantArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The variant as read: ADT's document, or the classic one. */
type ReadVariant =
  | { readonly document: string }
  | { readonly classic: ClassicCheckVariant };

/** SAP's answer that nothing is under the name: the status alone, never its text. */
const NOT_FOUND = 404;

export async function handleGetCheckVariant(
  context: HandlerContext,
  args: GetCheckVariantArgs,
) {
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetCheckVariant',
        shape: 'assembled',
      },
      () => answeredVariant(context, { ...args, detail: 'full' }),
    );
  }
  return answeredVariant(context, args);
}

function answeredVariant(context: HandlerContext, args: GetCheckVariantArgs) {
  const { connection, logger } = context;
  const name = args.check_variant_name.trim().toUpperCase();
  const namesOnly = levelOf(args) === 'terse';
  let classicVariant: string | undefined;
  return answer(
    {
      tool: 'GetCheckVariant',
      detail: detailOf(args),
      beside: () =>
        classicVariant === undefined
          ? undefined
          : { classic_variant: classicVariant },
    },
    async (): Promise<IAdtResponse<ReadVariant, IAdtError>> => {
      const read = await createOnPremAdtClient(connection, logger)
        .getCheckVariant(resultsFor(checkVariantDocuments))
        .readMetadata(
          { checkVariantName: name },
          { version: args.version ?? 'active', analyse: analyseException },
        );
      if (read.ok) return succeeded({ document: read.getResult().value.raw });
      if (read.getError().response?.status !== NOT_FOUND) return read;
      const classic = await readClassicCheckVariant(context, name);
      if ('variant' in classic) return succeeded({ classic: classic.variant });
      classicVariant = classic.notRead;
      return read;
    },
    (variant) =>
      'document' in variant
        ? repositoryAnswer(parseCheckVariant(variant.document), namesOnly)
        : classicAnswer(variant.classic, namesOnly),
  );
}

/** A repository variant; terse names its checks alone. */
function repositoryAnswer(variant: CheckVariantReading, namesOnly: boolean) {
  return {
    success: true,
    ...(namesOnly || variant.unread.length === 0
      ? {}
      : { parameters_unread: variant.unread }),
    name: variant.name,
    kind: 'repository',
    route: 'adt',
    ...(variant.version === undefined ? {} : { version: variant.version }),
    description: variant.description,
    ...(variant.package === undefined ? {} : { package: variant.package }),
    ...(variant.responsible === undefined
      ? {}
      : { responsible: variant.responsible }),
    ...(variant.createdBy === undefined ||
    variant.createdBy === variant.responsible
      ? {}
      : { created_by: variant.createdBy }),
    remote_enabled: variant.remoteEnabled,
    ...(variant.referencedVariant === undefined
      ? {}
      : { referenced_variant: variant.referencedVariant }),
    check_count: variant.checks.length,
    checks: namesOnly
      ? variant.checks.map((each) => each.check)
      : variant.checks,
  };
}

/** A classic variant, its checks by their classes; terse names those alone. */
function classicAnswer(variant: ClassicCheckVariant, namesOnly: boolean) {
  return {
    success: true,
    ...(namesOnly || variant.unread.length === 0
      ? {}
      : { parameters_unread: variant.unread }),
    name: variant.name,
    kind: 'classic',
    route: 'sql',
    description: variant.description,
    ...(variant.remoteVariant === undefined
      ? {}
      : { referenced_variant: variant.remoteVariant }),
    check_count: variant.checks.length,
    named_by: namesOnly
      ? 'class'
      : 'class, and each parameter by its internal name',
    checks: namesOnly
      ? variant.checks.map((each) => each.class)
      : variant.checks,
  };
}
