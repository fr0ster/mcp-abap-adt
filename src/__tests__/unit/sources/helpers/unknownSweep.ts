/**
 * The type gate (`unknownSweep.test.ts`), over every production project the
 * repository builds, each program checked by the compiler first: every
 * expression the checker types `any` (`JSON.parse`'s answer, an element of
 * `Array.isArray`'s `any[]`, `Reflect.get`'s, a third party's declaration)
 * is an error — kept, read, inspected or handed into a narrower slot —
 * unless it is inside a listed boundary or handed on whole into a slot
 * declared `unknown` or `any` (an argument, a return, an initializer, an
 * assignment, through parentheses, a conditional's branch, the right
 * operand of `??` or `||`, an `await`).
 *
 * The keyword `any` written is Biome's (`noExplicitAny`), not this gate's;
 * no lint rule or compiler option sees an expression typed `any`, so that
 * is what is left here.
 *
 * No analysis of who brought a value in: the type and the written text say.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { REPO, rel } from './failureScan';

/**
 * Slots of a contract whose value only leaves the program — serialized to
 * JSON, given to the MCP SDK — and is never read back, each with the one
 * function that reads it to hand it out (`file#function`). None today: a
 * tool result's content is typed (`ToolContentItem`).
 */
export const SINK_SLOTS: ReadonlyMap<string, string> = new Map<string, string>(
  [],
);

/**
 * The readers of thrown values and the failure slots (the owner's
 * decision): whatever is thrown reaches them untyped. Named
 * `file#owner(name)`; an entry no site has is stale.
 */
export const THROWN_READERS: ReadonlySet<string> = new Set<string>([
  'server-runtime/src/http/InstancePool.ts#failureWordsOf(e)',
  'server-runtime/src/http/InstancePool.ts#ownFailures(e)',
  'server-runtime/src/http/InstancePool.ts#ownFailures(value)',
  'server-runtime/src/http/StreamableHttpServer.ts#createRequestHandler(error)',
  'server-runtime/src/sse/SseServer.ts#answerFailure(error)',
  'server-runtime/src/sse/SseServer.ts#failureWords(error)',
  'server-runtime/src/stdio/StdioServer.ts#noConnectionOf(thrown)',
  'server-runtime/src/stdio/auth/brokerFactory.ts#ownValue(ownValue)',
  'server-runtime/src/stdio/auth/brokerFactory.ts#ownValue(value)',
  'server-runtime/src/stdio/auth/brokerFactory.ts#unstoredLines(error)',
  'server-runtime/src/stdio/auth/destinationFailure.ts#destinationConfigFailure(thrown)',
  'server-runtime/src/stdio/auth/destinationFailure.ts#destinationFailureOf(thrown)',
  'server-runtime/src/stdio/auth/destinationFailure.ts#destinationFailureWords(thrown)',
  'server-runtime/src/stdio/auth/destinationFailure.ts#recordFormatFailure(thrown)',
  'server-runtime/src/stdio/launcher.ts#launcherFailedLine(thrown)',
  'server-runtime/src/stdio/launcher.ts#startConnectionWords(error)',
  'server-runtime/src/stdio/launcher.ts#startupWords(error)',
  'src/embeddable/BaseMcpServer.ts#readFailure(thrown)',
  'src/embeddable/BaseMcpServer.ts#refusalAnswer(error)',
  'src/handlers/enhancement/readonly/handleGetEnhancements.ts#Resolved(error)',
  'src/handlers/enhancement/readonly/handleGetEnhancements.ts#carriedFailures(error)',
  'src/handlers/enhancement/readonly/handleGetEnhancements.ts#credentialFailure(thrown)',
  'src/handlers/enhancement/readonly/handleGetEnhancements.ts#enhancementsAnswerFrom(thrown)',
  'src/handlers/enhancement/readonly/handleGetEnhancements.ts#enhancementsInPhases(thrown)',
  'src/handlers/search/readonly/handleGetObjectsList.ts#Thrown(thrown)',
  'src/handlers/structure/readonly/handleGetStructuresList.ts#WhereUsedOutcome(lastErr)',
  'src/handlers/structure/readonly/handleGetStructuresList.ts#findExtensions(lastErr)',
  'src/handlers/structure/readonly/handleGetStructuresList.ts#messageOf(thrown)',
  'src/handlers/structure/readonly/handleGetStructuresList.ts#outcomeOf(lastErr)',
  'src/handlers/system/readonly/handleGetObjectInfo.ts#Thrown(thrown)',
  'src/handlers/system/readonly/handleRuntimeListFeeds.ts#Asked(error)',
  'src/handlers/system/readonly/handleRuntimeListFeeds.ts#end(error)',
  'src/lib/adtHeaders/withAdtHeaders.ts#Settled(error)',
  'src/lib/adtHeaders/withAdtHeaders.ts#headerCorrection(failure)',
  'src/lib/adtHeaders/withAdtHeaders.ts#failureOf(failureOf)',
  'src/lib/readSafely.ts#readSafely(read)',
  'src/lib/readSafely.ts#readSafely(readSafely)',
  'src/lib/readSafely.ts#readSafely(value)',
  'src/lib/answer.ts#answerCaught(thrown)',
  'src/lib/answer.ts#answerRequestThrown(thrown)',
  'src/lib/answer.ts#answerThrown(thrown)',
  'src/lib/answer.ts#isCredentialFailure(thrown)',
  'src/lib/answer.ts#local(thrown)',
  'src/lib/answer.ts#messageCarriedBy(thrown)',
  'src/lib/answer.ts#messageOf(thrown)',
  'src/lib/answer.ts#requestErrorOf(thrown)',
  'src/lib/answer.ts#requestFailureOf(thrown)',
  'src/lib/answer.ts#requestThrownEntry(thrown)',
  'src/lib/answer.ts#thrownEntry(thrown)',
  'src/lib/auth/connectionCause.ts#connectionCauseOf(code)',
  'src/lib/auth/connectionCause.ts#connectionCauseOf(thrown)',
  'src/lib/auth/errors.ts#errorClassOf(error)',
  'src/lib/auth/errors.ts#errorClassOf(name)',
  'src/lib/auth/failures.ts#chainErrorOf(thrown)',
  'src/lib/auth/failures.ts#failureOf(thrown)',
  'src/lib/auth/failures.ts#isClosedInstanceRefusal(value)',
  'src/lib/auth/failures.ts#readGuarded(thrown)',
  'src/lib/auth/failures.ts#readOwn(readOwn)',
  'src/lib/auth/failures.ts#readOwn(value)',
  'src/lib/auth/serverRefusal.ts#serverRefusalOf(value)',
  'src/lib/batch/InstanceBatch.ts#PartSettlement(error)',
  'src/lib/batch/envelopeWatch.ts#EnvelopeWatch(thrown)',
  'src/lib/batch/envelopeWatch.ts#threw(error)',
  'src/lib/batch/execute.ts#Rejection(error)',
  'src/lib/batch/execute.ts#cameBack(envelopeError)',
  'src/lib/batch/execute.ts#failureAnswer(error)',
  'src/lib/batch/phases.ts#PartAnswer(error)',
  'src/lib/batch/phases.ts#PhaseOutcome(error)',
  'src/lib/batch/phases.ts#PhaseResult(error)',
  'src/lib/batch/phases.ts#isNoBatchEndpoint(error)',
  'src/lib/batch/phases.ts#sendEnvelope(error)',
  'src/lib/batch/phases.ts#statusOf(response)',
  'src/lib/batch/recorder.ts#thrownRawPart(response)',
  'src/lib/debugger/AmdpSession.ts#thrown(e)',
  'src/lib/debugger/AmdpSession.ts#withNotUndone(error)',
  'src/lib/debugger/AmdpSession.ts#withNotUndone(withNotUndone)',
  'src/lib/debugger/DebugSession.ts#credentialEntryOf(error)',
  'src/lib/debugger/DebugSession.ts#listenerThrown(e)',
  'src/lib/debugger/DebugSession.ts#thrown(e)',
  'src/lib/debugger/DebuggerInstance.ts#cleanupErrorOf(thrown)',
  'src/lib/debugger/failures.ts#asFailure(e)',
  'src/lib/debugger/failures.ts#(module)(thrownBehind)',
  'src/lib/debugger/failures.ts#messageOf(e)',
  'src/lib/debugger/failures.ts#thrownFailure(thrown)',
  'src/lib/draft/readDraftEtags.ts#DraftReads(thrown)',
  'src/lib/draft/readDraftEtags.ts#VersionRead(thrown)',
  'src/lib/httpTransport/headerSource.ts#requestFailureAnswer(error)',
  'src/lib/json.ts#answerObjectOf(value)',
  'src/lib/json.ts#answerValueOf(value)',
  'src/lib/leftoverSessions/port.ts#sapAnswerOf(thrown)',
  'src/lib/requestSystemResolution.ts#isCredentialFailure(error)',
  'src/lib/search-source/orchestrator.ts#runWithLimit(error)',
  'src/lib/search-source/readFailure.ts#DecidedPrimitive(value)',
  'src/lib/search-source/readFailure.ts#classify(failure)',
  'src/lib/search-source/readFailure.ts#decide(failure)',
  'src/lib/search-source/readFailure.ts#decidedFailure(decidedFailure)',
  'src/lib/search-source/readFailure.ts#decidedFailure(failure)',
  'src/lib/search-source/readFailure.ts#decisionOf(failure)',
  'src/lib/search-source/readFailure.ts#envelopeFailure(error)',
  'src/lib/search-source/readFailure.ts#failedRead(failure)',
  'src/lib/search-source/readFailure.ts#failedRead(key)',
  'src/lib/search-source/readFailure.ts#isCredential(failure)',
  'src/lib/search-source/readFailure.ts#isObject(value)',
  'src/lib/search-source/readFailure.ts#isSapAnswer(failure)',
  'src/lib/search-source/readFailure.ts#statusOf(response)',
  'src/lib/search-source/readFailure.ts#undecided(thrown)',
  'src/lib/search-source/readFailure.ts#undecided(undecided)',
  'src/lib/search-source/sourceReader.ts#readable(failure)',
  'src/lib/search-source/sourceReader.ts#readable(key)',
  'src/lib/shutdownSequence.ts#crash(thrown)',
  'src/lib/shutdownSequence.ts#pipeError(error)',
  'src/lib/shutdownSequence.ts#pipeGone(error)',
  'src/lib/shutdownSequence.ts#processFailedLine(thrown)',
  'src/lib/state/InstanceState.ts#messageOf(e)',
  'src/lib/strategies/packageWalk.ts#endsTheCall(thrown)',
  'src/lib/strategies/packageWalk.ts#onFailure(failure)',
  'src/lib/strategies/packageWalk.ts#reader(error)',
  'src/lib/strategies/packageWalk.ts#walkPackages(failures)',
  'src/lib/strategies/safeFields.ts#requestRead(value)',
  'src/lib/strategies/safeFields.ts#safeLockedObject(value)',
  'src/lib/strategies/safeFields.ts#thrownCleanup(value)',
  'src/lib/strategies/step.ts#StepThrew(cause)',
  'src/lib/strategies/step.ts#StepThrew(cleanup)',
  'src/lib/strategies/step.ts#StepThrew(operation)',
  'src/lib/strategies/step.ts#methodFailureOf(thrown)',
  'src/lib/strategies/step.ts#payloadCarriedBy(thrown)',
  'src/lib/strategies/step.ts#stepOf(value)',
  'src/lib/strategies/withLock.ts#LockNotReleased(cause)',
  'src/lib/strategies/withLock.ts#Released(thrown)',
  'src/lib/strategies/withLock.ts#withLock(thrown)',
  'src/lib/systemInformation.ts#isCredentialRefusedStatus(error)',
  'src/lib/systemInformation.ts#isSystemInformationUnavailable(error)',
  'src/lib/systemInformation.ts#statusOf(error)',
  'src/lib/systemInformation.ts#statusOf(statusOf)',
  'src/lib/thrownValue.ts#Element([index])',
  'src/lib/thrownValue.ts#attr(value)',
  'src/lib/thrownValue.ts#child(child)',
  'src/lib/thrownValue.ts#child(value)',
  'src/lib/thrownValue.ts#childAt(childAt)',
  'src/lib/thrownValue.ts#childAt(value)',
  'src/lib/thrownValue.ts#entries(entries)',
  'src/lib/thrownValue.ts#entries(value)',
  'src/lib/thrownValue.ts#isElement(value)',
  'src/lib/thrownValue.ts#asError(thrown)',
  'src/lib/thrownValue.ts#isList(value)',
  'src/lib/thrownValue.ts#listOf(listOf)',
  'src/lib/thrownValue.ts#listOf(value)',
  'src/lib/thrownValue.ts#thrownAs(thrown)',
  'src/lib/utils.ts#_safeStringifyError(error)',
  'src/lib/utils.ts#extractAdtErrorMessage(error)',
  'src/lib/utils.ts#httpFailureOf(code)',
  'src/lib/utils.ts#httpFailureOf(error)',
  'src/lib/utils.ts#httpFailureOf(response)',
  'src/lib/utils.ts#isAlreadyExistsError(error)',
  'src/lib/utils.ts#logErrorSafely(error)',
  'src/lib/utils.ts#logErrorSafely(responseHeaders)',
  'src/lib/utils.ts#logErrorSafely(status)',
  'src/lib/utils.ts#logErrorSafely(statusText)',
  'src/lib/utils.ts#return_error(error)',
  'src/lib/wireResponse.ts#headerValueOf(value)',
  'src/lib/wireResponse.ts#headersOf(value)',
  'src/lib/wireResponse.ts#wireResponseOf(value)',
]);

/** Parse results held up to the function that checks them, by exact site. */
export const PARSE_SITES: ReadonlySet<string> = new Set<string>([
  // A request's `params`: the connection contract (`IAbapRequestOptions`)
  // types them `unknown` and they are the caller's (adt-clients'), so the
  // batch reads `_action` out of them as a parse. Typing `params` is a
  // contract change of its own, after 24.0.0 (the owner, 2026-11-14).
  'src/lib/batch/sessionKind.ts#paramAction(params)',
  'src/lib/config/yamlConfig.ts#loadYamlConfig(parsed)',
  // A registry entry, handed by the language's `every` over a list read off
  // the global: checked here.
  'src/lib/instance.ts#isEntry(entry)',
  'src/lib/instance.ts#isRegistry(value)',
  'src/lib/instance.ts#registry(found)',
  'src/lib/json.ts#jsonOf(value)',
  'src/lib/json.ts#jsonValueOf(value)',
  'src/lib/json.ts#parseJson(parsed)',
  'src/lib/packageManifest.ts#packageManifestOf(value)',
  'src/lib/systemInformation.ts#bodyOf(data)',
  'src/lib/utils.ts#parseActivationResponse(responseData)',
  // A value a wire contract types `unknown` (an answer's `data`, a request's
  // `params`, the transport's `request`), told apart once.
  'src/lib/wireValue.ts#wireValueOf(value)',
  'src/lib/xml/node.ts#parseXml(parsed)',
  'src/lib/xml/node.ts#xmlNodeOf(value)',
]);

/** Slots holding a value of `process.argv` / `process.env`, by exact site. */
export const PROGRAM_INPUT_SITES: ReadonlySet<string> = new Set<string>([]);

/** Functions of a sink contract's own, by exact site. */
export const SINK_SITES: ReadonlySet<string> = new Set<string>([
  'src/embeddable/BaseMcpServer.ts#registrationOf(args)',
  'src/embeddable/BaseMcpServer.ts#withSearchMeta(name)',
  'src/embeddable/BaseMcpServer.ts#withSearchMeta(registered)',
  'src/embeddable/BaseMcpServer.ts#withSearchMeta(withSearchMeta)',
  // A log line's replacer, which `JSON.stringify` hands every value it
  // serialises: only serialised on.
  'src/lib/logger.ts#safeStringify(value)',
]);

/** The lists of boundaries, together. */
const LISTED: readonly string[] = [
  ...THROWN_READERS,
  ...PARSE_SITES,
  ...PROGRAM_INPUT_SITES,
  ...SINK_SITES,
  ...[...SINK_SLOTS.values()].map((reader) => `${reader}(`),
];

/** One site the gate reports: an expression typed `any`. */
export interface GateSite {
  /** `file:line`, the file relative to the repository. */
  readonly where: string;
  /** `file#owner(name)`, as the lists name a site. */
  readonly key: string;
  /** The expression, on one line. */
  readonly text: string;
}

function fileKey(name: string): string {
  return path.resolve(name);
}

/** The name a declaration writes, as the lists name a site. */
function nameOf(node: ts.Node): string {
  if (
    (ts.isParameter(node) ||
      ts.isVariableDeclaration(node) ||
      ts.isPropertySignature(node) ||
      ts.isPropertyDeclaration(node) ||
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isMethodSignature(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isTypeParameterDeclaration(node) ||
      ts.isGetAccessorDeclaration(node)) &&
    node.name
  ) {
    return node.name.getText();
  }
  if (ts.isIndexSignatureDeclaration(node)) return '[index]';
  return '(anonymous)';
}

/** The name of the function or type a site belongs to. */
function ownerOf(node: ts.Node): string {
  let current: ts.Node | undefined = node.parent;
  if (ts.isFunctionLike(node)) current = node;
  while (current) {
    if (
      (ts.isFunctionDeclaration(current) ||
        ts.isMethodDeclaration(current) ||
        ts.isMethodSignature(current) ||
        ts.isInterfaceDeclaration(current) ||
        ts.isClassDeclaration(current) ||
        ts.isTypeAliasDeclaration(current)) &&
      current.name
    ) {
      return current.name.getText();
    }
    if (
      (ts.isArrowFunction(current) || ts.isFunctionExpression(current)) &&
      (ts.isVariableDeclaration(current.parent) ||
        ts.isPropertyAssignment(current.parent))
    ) {
      return current.parent.name.getText();
    }
    current = current.parent;
  }
  return '(module)';
}

/** The declaration a type position belongs to: the nearest named one. */
function declarationOf(node: ts.Node): ts.Node {
  for (let at: ts.Node | undefined = node; at; at = at.parent) {
    if (nameOf(at) !== '(anonymous)' || ts.isFunctionLike(at)) return at;
  }
  return node;
}

/** `file#owner(name)` of the declaration a node belongs to. */
function keyOf(node: ts.Node): string {
  const declaration = declarationOf(node);
  return `${rel(node.getSourceFile().fileName)}#${ownerOf(declaration)}(${nameOf(declaration)})`;
}

/** Whether a node is inside a listed boundary: a function or a type the lists name. */
function listed(node: ts.Node): boolean {
  const file = rel(node.getSourceFile().fileName);
  if (LISTED.includes(keyOf(node))) return true;
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (!ts.isFunctionLike(at)) continue;
    const owner = ownerOf(at);
    if (owner === '(module)') continue;
    const prefix = `${file}#${owner}(`;
    if (LISTED.some((entry) => entry.startsWith(prefix))) return true;
  }
  return false;
}

/**
 * Whether a name is a value read: not a declaration's own name, a member's
 * name, an import or an export, a label.
 */
function valueNode(node: ts.Expression): boolean {
  if (ts.isPartOfTypeNode(node)) return false;
  const parent = node.parent;
  if (
    ts.isLiteralTypeNode(parent) ||
    ts.isImportDeclaration(parent) ||
    ts.isExportDeclaration(parent) ||
    ts.isExternalModuleReference(parent) ||
    ts.isModuleDeclaration(parent) ||
    ts.isImportTypeNode(parent) ||
    // An import attribute's name and value (`with { 'resolution-mode':
    // 'import' }`) are syntax, like the module specifier: no value.
    ts.isImportAttribute(parent)
  ) {
    return false;
  }
  if (ts.isPrivateIdentifier(node)) return false;
  if (node.kind === ts.SyntaxKind.ImportKeyword) return false;
  if (!ts.isIdentifier(node)) return true;
  if (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    ts.isQualifiedName(parent) ||
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    (ts.isBindingElement(parent) &&
      (parent.propertyName === node || parent.name === node)) ||
    ts.isImportSpecifier(parent) ||
    ts.isExportSpecifier(parent) ||
    ts.isImportClause(parent) ||
    ts.isNamespaceImport(parent) ||
    ts.isLabeledStatement(parent) ||
    ts.isBreakOrContinueStatement(parent) ||
    ts.isJsxAttribute(parent) ||
    ts.isMetaProperty(parent) ||
    ts.isExpressionWithTypeArguments(parent)
  ) {
    return false;
  }
  return (
    !('name' in parent && parent.name === node) ||
    ts.isShorthandPropertyAssignment(parent)
  );
}

/** Whether a type node writes `unknown` or `any`. */
function writesUnknownOrAny(type: ts.TypeNode | undefined): boolean {
  return (
    type !== undefined &&
    (type.kind === ts.SyntaxKind.UnknownKeyword ||
      type.kind === ts.SyntaxKind.AnyKeyword)
  );
}

/**
 * Whether an `any` expression is handed on whole into a slot declared
 * `unknown` or `any`: through the carriers (parentheses, a conditional's
 * branch, the right operand of `??` or `||`, an `await`), as an argument
 * whose parameter is so declared, a return of a function so declared, an
 * initializer or an assignment into a declaration so written.
 */
function handedOnWhole(checker: ts.TypeChecker, node: ts.Expression): boolean {
  let current: ts.Expression = node;
  for (;;) {
    const parent = current.parent;
    if (ts.isParenthesizedExpression(parent) || ts.isAwaitExpression(parent)) {
      current = parent;
      continue;
    }
    if (ts.isConditionalExpression(parent) && parent.condition !== current) {
      current = parent;
      continue;
    }
    if (
      ts.isBinaryExpression(parent) &&
      parent.right === current &&
      (parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
        parent.operatorToken.kind === ts.SyntaxKind.BarBarToken)
    ) {
      current = parent;
      continue;
    }
    break;
  }
  const parent = current.parent;
  if (
    (ts.isCallExpression(parent) || ts.isNewExpression(parent)) &&
    parent.expression !== current
  ) {
    const handed: readonly ts.Expression[] = parent.arguments ?? [];
    const at = handed.indexOf(current);
    const parameters =
      checker.getResolvedSignature(parent)?.getParameters() ?? [];
    const last = parameters.at(-1)?.valueDeclaration;
    const rest =
      last !== undefined &&
      ts.isParameter(last) &&
      last.dotDotDotToken !== undefined;
    const declaration = (
      parameters[at] ?? (rest ? parameters.at(-1) : undefined)
    )?.valueDeclaration;
    if (declaration === undefined || !ts.isParameter(declaration)) return false;
    const type = declaration.type;
    if (writesUnknownOrAny(type)) return true;
    // A rest parameter written `unknown[]` or `any[]`.
    return (
      declaration.dotDotDotToken !== undefined &&
      type !== undefined &&
      ts.isArrayTypeNode(type) &&
      writesUnknownOrAny(type.elementType)
    );
  }
  if (
    ts.isReturnStatement(parent) ||
    (ts.isArrowFunction(parent) && parent.body === current)
  ) {
    const fn = ts.isReturnStatement(parent)
      ? ts.findAncestor(parent, ts.isFunctionLike)
      : parent;
    if (fn === undefined) return false;
    if (fn.type !== undefined) return writesUnknownOrAny(fn.type);
    // Written without a return type, a function expression returns into its
    // contract's (`ProxyHandler.get`'s `any`), as its contract declares it.
    if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) return false;
    const contextual = checker.getContextualType(fn);
    const signatures =
      contextual === undefined
        ? []
        : checker.getNonNullableType(contextual).getCallSignatures();
    return (
      signatures.length > 0 &&
      signatures.every((signature) => {
        const declaration = signature.getDeclaration();
        return writesUnknownOrAny(declaration.type);
      })
    );
  }
  if (
    (ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent)) &&
    parent.initializer === current
  ) {
    return writesUnknownOrAny(parent.type);
  }
  if (
    ts.isBinaryExpression(parent) &&
    parent.right === current &&
    parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
  ) {
    const target = parent.left;
    const symbol = checker.getSymbolAtLocation(
      ts.isPropertyAccessExpression(target) ? target.name : target,
    );
    const declaration = symbol?.valueDeclaration;
    return (
      declaration !== undefined &&
      (ts.isVariableDeclaration(declaration) ||
        ts.isPropertyDeclaration(declaration) ||
        ts.isPropertySignature(declaration) ||
        ts.isParameter(declaration)) &&
      writesUnknownOrAny(declaration.type)
    );
  }
  return false;
}

/** The text of a node, on one line. */
function oneLine(node: ts.Node): string {
  return node
    .getText()
    .split('\n')
    .map((part) => part.trim())
    .join(' ')
    .slice(0, 80);
}

/** Every expression typed `any` in `files` of `program`, outside a boundary. */
export function gateSites(
  program: ts.Program,
  files: ReadonlySet<string>,
): GateSite[] {
  const checker = program.getTypeChecker();
  const own = new Set([...files].map(fileKey));
  const out: GateSite[] = [];
  for (const source of program.getSourceFiles()) {
    if (!own.has(fileKey(source.fileName))) continue;
    const visit = (node: ts.Node): void => {
      if (
        ts.isExpression(node) &&
        valueNode(node) &&
        checker.getTypeAtLocation(node).flags & ts.TypeFlags.Any &&
        !listed(node) &&
        !handedOnWhole(checker, node)
      ) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        out.push({
          where: `${rel(source.fileName)}:${line + 1}`,
          key: keyOf(node),
          text: oneLine(node),
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return out;
}

/** Every declaration key of `files`: what a list entry may name. */
export function declarationKeys(
  program: ts.Program,
  files: ReadonlySet<string>,
): Set<string> {
  const own = new Set([...files].map(fileKey));
  const keys = new Set<string>();
  for (const source of program.getSourceFiles()) {
    if (!own.has(fileKey(source.fileName))) continue;
    const visit = (node: ts.Node): void => {
      if (nameOf(node) !== '(anonymous)' || ts.isFunctionLike(node)) {
        keys.add(`${rel(source.fileName)}#${ownerOf(node)}(${nameOf(node)})`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return keys;
}

/** A program over `files` with the root project's options. */
export function fixtureProgram(files: readonly string[]): ts.Program {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    path.join(REPO, 'tsconfig.json'),
    { noEmit: true },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: () => undefined,
    },
  );
  return ts.createProgram({
    rootNames: [...files],
    options: parsed?.options ?? {},
  });
}

/**
 * Every production project: its configuration and the directory it owns —
 * the root's `src`, the root's TypeScript scripts (checked by
 * `tsconfig.test.json`) and every package's `src`.
 */
export function productionProjects(): { tsconfig: string; dir: string }[] {
  const out = [
    { tsconfig: 'tsconfig.json', dir: 'src' },
    { tsconfig: 'tsconfig.test.json', dir: 'scripts' },
  ];
  for (const entry of fs.readdirSync(REPO, { withFileTypes: true })) {
    const tsconfig = path.join(entry.name, 'tsconfig.json');
    if (
      entry.isDirectory() &&
      entry.name !== 'node_modules' &&
      fs.existsSync(path.join(REPO, tsconfig)) &&
      fs.existsSync(path.join(REPO, entry.name, 'src'))
    ) {
      out.push({ tsconfig, dir: path.join(entry.name, 'src') });
    }
  }
  return out;
}

/** `scan` over each production project's program and the files it owns. */
export function eachProductionProject<T>(
  scan: (program: ts.Program, own: ReadonlySet<string>) => T[],
): T[] {
  return eachProject(productionProjects(), scan);
}

/** A diagnostic as one line: where, and the compiler's words. */
function diagnosticLine(diagnostic: ts.Diagnostic): string {
  const words = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
  const file = diagnostic.file;
  if (file === undefined || diagnostic.start === undefined) return words;
  const { line } = file.getLineAndCharacterOfPosition(diagnostic.start);
  return `${rel(file.fileName)}:${line + 1} ${words}`;
}

/**
 * `scan` over each project's program and the files it owns. A project whose
 * configuration does not parse, or whose program has a diagnostic before
 * emit, fails the sweep, naming the project and its first diagnostics: an
 * import left unresolved (a sibling's `dist` not built) types what it
 * names as the error type, which would read as `any` unnoticed.
 */
export function eachProject<T>(
  projects: readonly { tsconfig: string; dir: string }[],
  scan: (program: ts.Program, own: ReadonlySet<string>) => T[],
): T[] {
  const out: T[] = [];
  for (const project of projects) {
    const unrecoverable: ts.Diagnostic[] = [];
    const parsed = ts.getParsedCommandLineOfConfigFile(
      path.join(REPO, project.tsconfig),
      { noEmit: true },
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
          unrecoverable.push(diagnostic);
        },
      },
    );
    const configured = [...unrecoverable, ...(parsed?.errors ?? [])];
    if (parsed === undefined || configured.length > 0) {
      throw new Error(
        `the sweep cannot read ${project.tsconfig}: ${
          configured.slice(0, 3).map(diagnosticLine).join('; ') ||
          'no configuration'
        }`,
      );
    }
    const dir = fileKey(path.join(REPO, project.dir)) + path.sep;
    const own = new Set(
      parsed.fileNames
        .map(fileKey)
        .filter(
          (file) =>
            file.startsWith(dir) &&
            !file.includes(`${path.sep}__tests__${path.sep}`) &&
            !file.includes(`${path.sep}__fixtures__${path.sep}`) &&
            !file.includes(`${path.sep}__typechecks__${path.sep}`),
        ),
    );
    const program = ts.createProgram({
      rootNames: parsed.fileNames,
      options: parsed.options,
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length > 0) {
      throw new Error(
        `the sweep refuses ${project.tsconfig}: ${diagnostics.length} diagnostic(s) before emit, first ${diagnostics
          .slice(0, 3)
          .map(diagnosticLine)
          .join('; ')}`,
      );
    }
    out.push(...scan(program, own));
  }
  return out;
}

/**
 * One sweep of every production project: its gate sites, and every
 * declaration key (what a list entry may name) — each program built and
 * checked once for both.
 */
export function sweepProduction(): {
  sites: GateSite[];
  keys: Set<string>;
} {
  const keys = new Set<string>();
  const sites = eachProductionProject((program, own) => {
    for (const key of declarationKeys(program, own)) keys.add(key);
    return gateSites(program, own);
  });
  return { sites, keys };
}
