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
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import type { HandlerContext } from '../../handlers/interfaces';
import { type ServerVariant, variantOf } from '../clients';
import { isRfcConnection } from '../connectionKind';
import { bufferedMembers, type ReadBufferScope } from './readBuffer';
import type { CodeAnalyzer, CodeAnalyzerFactory } from './types';

/**
 * The members the analyzer calls on `variant`, over any connection it is
 * given (the call's, or an envelope over it): the outline and the
 * navigation as their documents (`rawDocument`, the shipped slots), every
 * include reader as the wire answer itself (`wireItself`: text and `etag`).
 *
 * With a `buffer` — the instance's buffer under its one scope, or the long
 * session's scope an embedder gave
 * (docs/architecture/ARCHITECTURE.md "Transport Servers") — the members read through it
 * (`bufferedMembers`), a class's source and outline standing on the class
 * metadata read beside them. The factory is one call's: the member sets it
 * builds over one connection are one set, so the outline and the sources the
 * analyzer reads in that call share one metadata request per class.
 */
export function analyzerMembersOn(
  variant: ServerVariant,
  logger?: ILogger,
  buffer?: ReadBufferScope,
): AnalyzerMembersFactory {
  if (buffer === undefined)
    return (connection) =>
      variant === 'onprem'
        ? onPremMembers(new AdtClientOnPrem(connection, logger, {}))
        : cloudMembers(new AdtClientCloud(connection, logger, {}));
  const built = new WeakMap<IAbapConnection, AnalyzerMembers>();
  return (connection) => {
    const held = built.get(connection);
    if (held !== undefined) return held;
    const members = bufferedOn(variant, connection, buffer, logger);
    built.set(connection, members);
    return members;
  };
}

/** The members of `variant` over `connection`, reading through `buffer`. */
function bufferedOn(
  variant: ServerVariant,
  connection: IAbapConnection,
  buffer: ReadBufferScope,
  logger: ILogger | undefined,
): AnalyzerMembers {
  if (variant === 'onprem') {
    const client = new AdtClientOnPrem(connection, logger, {});
    return bufferedMembers(
      onPremMembers(client),
      buffer,
      client.getClass({ ...classDocuments, metadata: wireItself }),
    );
  }
  const client = new AdtClientCloud(connection, logger, {});
  return bufferedMembers(
    cloudMembers(client),
    buffer,
    client.getClass({ ...classDocuments, metadata: wireItself }),
  );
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
 *
 * With the context's `readBuffer` — the instance's buffer under its one
 * scope, or the long session's scope an embedder gave
 * (docs/architecture/ARCHITECTURE.md "Transport Servers") — the
 * members factory decides
 * per connection it is called with: the call's own connection, over HTTP,
 * reads through the buffer; any other connection — an envelope's or the
 * navigation's `$batch` view over the call's, another object — and an RFC
 * connection (`isRfcConnection`) read whole, as without one.
 */
export function codeAnalyzerOf(
  context: Pick<
    HandlerContext,
    'connection' | 'logger' | 'codeAnalyzer' | 'readBuffer'
  >,
): CodeAnalyzer {
  const variant = variantOf(context.connection);
  const factory = context.codeAnalyzer ?? shippedCodeAnalyzer;
  return factory(
    callMembersOn(
      variant,
      context.connection,
      context.logger,
      context.readBuffer,
    ),
    context.connection,
  );
}

/**
 * The members of one call: through `buffer` over `own` when it is HTTP,
 * whole over every other connection.
 */
function callMembersOn(
  variant: ServerVariant,
  own: IAbapConnection,
  logger: ILogger | undefined,
  buffer: ReadBufferScope | undefined,
): AnalyzerMembersFactory {
  const whole = analyzerMembersOn(variant, logger);
  if (buffer === undefined) return whole;
  const buffered = analyzerMembersOn(variant, logger, buffer);
  return (connection) =>
    connection === own && !isRfcConnection(connection)
      ? buffered(connection)
      : whole(connection);
}

/**
 * The members one call reads through over its own connection — the read
 * buffer's over HTTP, whole over RFC or without a buffer — as the shipped
 * analyzer reads them: what `GetProgramMain` reads a program's main source
 * with, so its text, `etag` and buffer are the part reads'.
 */
export function callMembersOf(
  context: Pick<HandlerContext, 'connection' | 'logger' | 'readBuffer'>,
): AnalyzerMembers {
  return callMembersOn(
    variantOf(context.connection),
    context.connection,
    context.logger,
    context.readBuffer,
  )(context.connection);
}
