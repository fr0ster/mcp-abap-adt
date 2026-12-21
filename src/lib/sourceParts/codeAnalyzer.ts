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
import type {
  AdtOutlineCode,
  AdtReadVersion,
  IAdtAnalyseOptions,
  IAdtObjectOutlineOptions,
  IAdtObjectOutlineReadable,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import type { HandlerContext } from '../../handlers/interfaces';
import { failureOf } from '../auth/failures';
import { runPhaseOutcome, withSequentialFallback } from '../batch/phases';
import { type ServerVariant, variantOf } from '../clients';
import { isRfcConnection } from '../connectionKind';
import {
  heldReads,
  type IncludeRead,
  includeReadOf,
  readingOnce,
} from './heldReads';
import {
  bufferedMembers,
  etagOf,
  keepRead,
  type ReadBufferScope,
} from './readBuffer';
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
      withSharedGroupInclude(
        variant === 'onprem'
          ? onPremMembers(new AdtClientOnPrem(connection, logger, {}))
          : cloudMembers(new AdtClientCloud(connection, logger, {})),
      );
  const built = new WeakMap<IAbapConnection, AnalyzerMembers>();
  return (connection) => {
    const held = built.get(connection);
    if (held !== undefined) return held;
    const members = withSharedGroupInclude(
      bufferedOn(variant, connection, buffer, logger),
    );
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

/** The prefix of a function group's own includes, as SAP names them: `L<group>`, a namespace kept in front. */
function groupIncludePrefix(group: string): string {
  const name = group.toUpperCase();
  const cut = name.lastIndexOf('/') + 1;
  return `${name.slice(0, cut)}L${name.slice(cut)}`;
}

/**
 * Whether `include` is one of the group's own includes: its prefix and three
 * characters more (`TOP`, `D01`, `UXX`, `F01`, …). Plain code; the length
 * keeps another group whose name starts with this one's out.
 */
function isGroupInclude(include: string, prefix: string): boolean {
  const name = include.toUpperCase();
  return name.length === prefix.length + 3 && name.startsWith(prefix);
}

/**
 * The members with a function group's outline read when its first include
 * is shared. The analyzer reads a group's whole outline from its first
 * include's (`PROG/I`); SAP answers `422` for an include used in several
 * main programs (measured on premise, 2026-12-17: SALV's LSALVD01, "Include
 * LSALVD01 is used in 2 main programs", with or without a `context` query,
 * and `404` under the group's include address). The group's TOP include
 * belongs to the group alone and its outline answers the whole group (the
 * same 65,688 bytes as the group's own outline there), so after a `422`
 * for one of the group's own includes (`L<group>` and three characters) of
 * the group last asked, the TOP include's outline is read
 * in its place — one more request, and only then. The analyzer should take
 * the TOP include itself (its fix upstream); until then this keeps the
 * outline answering instead of failing whole.
 */
function withSharedGroupInclude(members: AnalyzerMembers): AnalyzerMembers {
  let group: string | undefined;
  const outline: IAdtObjectOutlineReadable<string> = {
    async getObjectOutline(
      objectType: AdtOutlineCode,
      objectName: string,
      options?: IAdtObjectOutlineOptions & IAdtAnalyseOptions,
    ): Promise<IAdtResponse<string>> {
      if (objectType === 'FUGR/F') group = objectName;
      const answer = await members.outline.getObjectOutline(
        objectType,
        objectName,
        options,
      );
      if (answer.ok || objectType !== 'PROG/I' || group === undefined)
        return answer;
      const prefix = groupIncludePrefix(group);
      const top = `${prefix}TOP`;
      if (
        answer.getError().response?.status !== 422 ||
        !isGroupInclude(objectName, prefix) ||
        objectName.toUpperCase() === top
      )
        return answer;
      return members.outline.getObjectOutline('PROG/I', top, options);
    },
  };
  return { ...members, outline };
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

/** The analyzer of one tool call that runs several analyzer calls, and its includes' joint read. */
export interface OnceAnalyzer {
  /** The call's analyzer: a source or a navigation one of its calls read is not asked again. */
  readonly analyzer: CodeAnalyzer;
  /**
   * Reads those of `includes` not read yet in one ADT batch, for the
   * analyzer's calls that follow: it reads the includes it needs one after
   * another. What is not answered here — the one include left, a read refused
   * with its whole envelope, a destination with no batch, and under a read
   * buffer over HTTP an include the buffer holds (it revalidates on its own
   * `ETag`, which an envelope cannot carry) or a class's own source (it
   * stands on the class metadata) — the analyzer reads itself. Under a read
   * buffer every answer read here is kept in it, as a read alone is.
   */
  together(includes: Iterable<string>, version: AdtReadVersion): Promise<void>;
  /**
   * The whole text of the include `include` (`version`) and its `etag`, as
   * the analyzer's calls of this tool call read it; `undefined` where none
   * read it, or its answer was no text.
   */
  heldText(include: string, version: AdtReadVersion): HeldText | undefined;
}

/** An include's whole text as one read answered it, and that read's `etag`. */
export interface HeldText {
  readonly text: string;
  readonly etag?: string | undefined;
}

/** The analyzer of one call as `codeAnalyzerOf` gives it, each source and navigation read once over the analyzer's calls. */
export function onceAnalyzerOf(context: HandlerContext): OnceAnalyzer {
  const { connection, logger, readBuffer } = context;
  const members = callMembersOn(
    variantOf(connection),
    connection,
    logger,
    readBuffer,
  );
  const held = heldReads();
  const factory = context.codeAnalyzer ?? shippedCodeAnalyzer;
  return {
    analyzer: factory((over) => readingOnce(members(over), held), connection),
    async together(includes, version) {
      // Over HTTP with a read buffer, an include it holds goes alone, sent
      // with its `ETag` (an envelope refuses a conditional part), and a
      // class's own source on the class metadata; every other read goes
      // here and its answer is kept in the buffer as a read alone keeps it.
      const buffer =
        readBuffer !== undefined && !isRfcConnection(connection)
          ? readBuffer
          : undefined;
      const reads = new Map<string, IncludeRead>();
      for (const include of includes) {
        const read = includeReadOf(include, version);
        if (read === undefined || held.sources.has(read.key)) continue;
        if (
          buffer !== undefined &&
          (read.reader === 'class' || buffer.source(read.key) !== undefined)
        )
          continue;
        reads.set(read.key, read);
      }
      if (reads.size < 2) return;
      const asked = [...reads.values()];
      await withSequentialFallback(
        context,
        async () => {
          const { results, envelope, unsent } = await runPhaseOutcome(
            context,
            asked,
            (read, batch) => read.read(members(batch).sources),
          );
          // A credential refusal is the call's end, as of any phase.
          if (envelope.failed && failureOf(envelope.error) !== undefined)
            throw envelope.error;
          for (const [at, result] of results.entries()) {
            const read = asked[at];
            if (read === undefined || !result.ok) continue;
            // Refused by itself, a read is answered; refused with its
            // envelope, or not sent, it is not.
            const own = !envelope.failed && unsent?.has(at) !== true;
            if (!result.value.ok && !own) continue;
            held.sources.set(read.key, result.value);
            if (buffer !== undefined) keepRead(buffer, read.key, result.value);
          }
        },
        async () => {},
      );
    },
    heldText(include, version) {
      const read = includeReadOf(include, version);
      const answer =
        read === undefined ? undefined : held.sources.get(read.key);
      if (answer === undefined || !answer.ok) return undefined;
      const value = answer.getResult().value;
      if (typeof value.data !== 'string') return undefined;
      const etag = etagOf(value);
      return { text: value.data, ...(etag === undefined ? {} : { etag }) };
    },
  };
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
