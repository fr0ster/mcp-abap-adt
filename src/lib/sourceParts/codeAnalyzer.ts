/**
 * The analyzer seam (spec §5.1, design §4.3): the members the analyzer calls,
 * built from lib's own adt-clients client, and the shipped analyzer
 * (`AdtCodeAnalyzer`) as the default factory. An embedder replaces the whole
 * analyzer with the `codeAnalyzer` option of the server or the exporter; a
 * tool takes the call's analyzer with `codeAnalyzerOf`.
 */

import {
  AdtClientCloud,
  AdtClientOnPrem,
  classDocuments,
  functionGroupDocuments,
  functionIncludeDocuments,
  functionModuleDocuments,
  includeDocuments,
  interfaceDocuments,
  programDocuments,
  wireItself,
} from '@mcp-abap-adt/adt-clients';
import {
  AdtCodeAnalyzer,
  type AnalyzerMembers,
  type AnalyzerMembersFactory,
  blockEndScanner,
} from '@mcp-abap-adt/adt-code-analyzer';
import {
  readNavigationTarget,
  readObjectOutline,
} from '@mcp-abap-adt/adt-strategies';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import type { HandlerContext } from '../../handlers/interfaces';
import { type ServerVariant, variantOf } from '../clients';
import type { CodeAnalyzer, CodeAnalyzerFactory } from './types';

/**
 * The members the analyzer calls on `variant`, over any connection it is
 * given (the call's, or an envelope over it): the outline and the
 * navigation as their documents (`rawDocument`, the shipped slots), every
 * include reader as the wire answer itself (`wireItself`: text and `etag`).
 */
export function analyzerMembersOn(
  variant: ServerVariant,
  logger?: ILogger,
): AnalyzerMembersFactory {
  return (connection) =>
    variant === 'onprem'
      ? onPremMembers(new AdtClientOnPrem(connection, logger, {}))
      : cloudMembers(new AdtClientCloud(connection, logger, {}));
}

/** The members over an on-premise client. */
function onPremMembers(client: AdtClientOnPrem): AnalyzerMembers {
  const utils = client.getUtils();
  return {
    outline: utils,
    navigation: utils,
    sources: {
      class: client.getClass({ ...classDocuments, source: wireItself }),
      localTypes: client.getLocalTypes({
        ...classDocuments,
        source: wireItself,
      }),
      localDefinitions: client.getLocalDefinitions({
        ...classDocuments,
        source: wireItself,
      }),
      localMacros: client.getLocalMacros({
        ...classDocuments,
        source: wireItself,
      }),
      localTestClass: client.getLocalTestClass({
        ...classDocuments,
        source: wireItself,
      }),
      interface: client.getInterface({
        ...interfaceDocuments,
        source: wireItself,
      }),
      program: client.getProgram({ ...programDocuments, source: wireItself }),
      include: client.getInclude({ ...includeDocuments, source: wireItself }),
      functionInclude: client.getFunctionInclude({
        ...functionIncludeDocuments,
        source: wireItself,
      }),
      functionModule: client.getFunctionModule({
        ...functionModuleDocuments,
        source: wireItself,
      }),
      functionGroup: client.getFunctionGroup({
        ...functionGroupDocuments,
        source: wireItself,
      }),
    },
  };
}

/** The members over an ABAP cloud client: the same readers, its table's. */
function cloudMembers(client: AdtClientCloud): AnalyzerMembers {
  const utils = client.getUtils();
  return {
    outline: utils,
    navigation: utils,
    sources: {
      class: client.getClass({ ...classDocuments, source: wireItself }),
      localTypes: client.getLocalTypes({
        ...classDocuments,
        source: wireItself,
      }),
      localDefinitions: client.getLocalDefinitions({
        ...classDocuments,
        source: wireItself,
      }),
      localMacros: client.getLocalMacros({
        ...classDocuments,
        source: wireItself,
      }),
      localTestClass: client.getLocalTestClass({
        ...classDocuments,
        source: wireItself,
      }),
      interface: client.getInterface({
        ...interfaceDocuments,
        source: wireItself,
      }),
      program: client.getProgram({ ...programDocuments, source: wireItself }),
      include: client.getInclude({ ...includeDocuments, source: wireItself }),
      functionInclude: client.getFunctionInclude({
        ...functionIncludeDocuments,
        source: wireItself,
      }),
      functionModule: client.getFunctionModule({
        ...functionModuleDocuments,
        source: wireItself,
      }),
      functionGroup: client.getFunctionGroup({
        ...functionGroupDocuments,
        source: wireItself,
      }),
    },
  };
}

/**
 * The shipped analyzer: `AdtCodeAnalyzer` with adt-strategies' readings and
 * the shipped block-end scanner, on the variant declared for the call's
 * connection.
 */
export const shippedCodeAnalyzer: CodeAnalyzerFactory = (client, connection) =>
  new AdtCodeAnalyzer({
    client,
    connection,
    variant: variantOf(connection),
    readings: { outline: readObjectOutline, navigation: readNavigationTarget },
    scanner: blockEndScanner,
  });

/**
 * The analyzer of one call: the context's factory (the embedder's
 * `codeAnalyzer` option), else the shipped one, over the call's connection
 * and the members of its variant. A connection with no declared variant is
 * refused `system_type_required` before anything is sent.
 */
export function codeAnalyzerOf(
  context: Pick<HandlerContext, 'connection' | 'logger' | 'codeAnalyzer'>,
): CodeAnalyzer {
  const variant = variantOf(context.connection);
  const factory = context.codeAnalyzer ?? shippedCodeAnalyzer;
  return factory(
    analyzerMembersOn(variant, context.logger),
    context.connection,
  );
}
