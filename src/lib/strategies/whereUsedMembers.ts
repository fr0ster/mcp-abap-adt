/**
 * The where-used requests of the client of a connection's variant, taking a
 * request of either variant ({@link WhereUsedScopeParams}).
 *
 * The on-premise table lists where-used codes the cloud's does not (Adobe
 * forms, `SFPF/5F`): GetWhereUsed's on-premise codes are a superset of the
 * cloud's (`WHERE_USED_CODES`). The on-premise client takes every code of
 * either; the cloud client is handed a request only once its code is read as
 * one of the cloud's — a code the cloud does not list is refused
 * `variant_not_served` before anything is sent. GetWhereUsed's cloud schema
 * names no such code, so only a caller outside the tool set meets it.
 */
import type {
  IAdtWhereUsedParamsOf,
  IAdtWhereUsedScopeParamsOf,
  IAnalyse,
} from '@mcp-abap-adt/interfaces-adt';
import {
  type AdtHeadersContext,
  withAdtHeaders,
} from '../adtHeaders/withAdtHeaders';
import { WHERE_USED_CODES, type WhereUsedCode } from '../adtProjections';
import { ServerRefusal } from '../auth/serverRefusal';
import type { ServerAdtClient } from '../clients';
import type { IAdtMessageFailure } from '../readings/refusals/analyse';
import { ourUtils } from './resultSets';
import {
  presentScopeOptions,
  type WhereUsedParams,
  type WhereUsedScopeParams,
  type WhereUsedSource,
} from './whereUsedList';

const CLOUD_CODES: ReadonlySet<string> = new Set(WHERE_USED_CODES.cloud);

/** Whether `code` is one of GetWhereUsed's cloud codes. */
function isCloudCode(code: string): code is WhereUsedCode<'cloud'> {
  return CLOUD_CODES.has(code);
}

/** `params` as a cloud request: its code one of the cloud's, else refused. */
export function cloudScopeParams(
  params: WhereUsedScopeParams,
): IAdtWhereUsedScopeParamsOf<'cloud'> {
  if (params.object_type === 'PROG/PX') {
    return {
      object_name: params.object_name,
      object_type: params.object_type,
      container: params.container,
    };
  }
  const code = params.object_type;
  if (!isCloudCode(code)) {
    throw new ServerRefusal('variant_not_served');
  }
  return { object_name: params.object_name, object_type: code };
}

/** The search's `params` as a cloud request, its scope document kept. */
function cloudParams(params: WhereUsedParams): IAdtWhereUsedParamsOf<'cloud'> {
  const scoped =
    params.scopeXml === undefined ? {} : { scopeXml: params.scopeXml };
  return { ...cloudScopeParams(params), ...scoped };
}

/**
 * A {@link WhereUsedSource} with the scope read that reads SAP's answer
 * through an analyse (`getAnalysedWhereUsedScope`): the scope a tool checks
 * its type filter against.
 */
export interface WhereUsedRequests extends WhereUsedSource {
  getAnalysedWhereUsedScope(
    params: WhereUsedScopeParams,
    options: { analyse: IAnalyse<IAdtMessageFailure> },
  ): ReturnType<WhereUsedSource['getWhereUsedScope']>;
}

/**
 * The where-used requests of `served`'s client: each request reaches the
 * client of the connection's variant with the header pair of its member for
 * the call's system (`withAdtHeaders`), a cloud request only with a cloud
 * code ({@link cloudScopeParams}).
 */
export function whereUsedSourceOf(
  context: AdtHeadersContext,
  served: ServerAdtClient,
): WhereUsedRequests {
  if (served.variant === 'onprem') {
    const utils = served.client.getUtils(ourUtils);
    return {
      getWhereUsedScope: (params) =>
        withAdtHeaders(context, 'utils.getWhereUsedScope', (headers) =>
          utils.getWhereUsedScope(params, { headers }),
        ),
      getAnalysedWhereUsedScope: (params, { analyse }) =>
        withAdtHeaders(context, 'utils.getWhereUsedScope', (headers) =>
          utils.getWhereUsedScope(params, { headers, analyse }),
        ),
      modifyWhereUsedScope: (scopeXml, options) =>
        utils.modifyWhereUsedScope(scopeXml, presentScopeOptions(options)),
      getWhereUsed: (params) =>
        withAdtHeaders(context, 'utils.getWhereUsed', (headers) =>
          utils.getWhereUsed(params, { headers }),
        ),
    };
  }
  const utils = served.client.getUtils(ourUtils);
  return {
    getWhereUsedScope: (params) =>
      withAdtHeaders(context, 'utils.getWhereUsedScope', (headers) =>
        utils.getWhereUsedScope(cloudScopeParams(params), { headers }),
      ),
    getAnalysedWhereUsedScope: (params, { analyse }) =>
      withAdtHeaders(context, 'utils.getWhereUsedScope', (headers) =>
        utils.getWhereUsedScope(cloudScopeParams(params), {
          headers,
          analyse,
        }),
      ),
    modifyWhereUsedScope: (scopeXml, options) =>
      utils.modifyWhereUsedScope(scopeXml, presentScopeOptions(options)),
    getWhereUsed: (params) =>
      withAdtHeaders(context, 'utils.getWhereUsed', (headers) =>
        utils.getWhereUsed(cloudParams(params), { headers }),
      ),
  };
}
