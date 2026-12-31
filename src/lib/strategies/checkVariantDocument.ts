/**
 * A repository check variant (`CHKV/TYP`) read from its document
 * (`chkv:checkvariant`): its header, and every check with its parameter
 * values (`atcCheckParameters.ts`). Measured on premise, 2026-12-30.
 */
import { attr, child, childAt, text } from '../xml/tree';
import { type CheckParameter, checkParametersOf } from './atcCheckParameters';
import { atcRoot } from './atcDocumentRoot';
import { atcElements } from './atcFindings';

/** A check of a variant and its parameters. */
export interface VariantCheck {
  readonly check: string;
  readonly parameters: readonly CheckParameter[];
}

/** A repository check variant as read. */
export interface CheckVariantReading {
  readonly name: string;
  readonly description: string;
  readonly package?: string | undefined;
  /** The user responsible for the variant, as SAP states him. */
  readonly responsible?: string | undefined;
  readonly createdBy?: string | undefined;
  /** `active` or `inactive`, as SAP states it. */
  readonly version?: string | undefined;
  readonly remoteEnabled: boolean;
  /** The variant this one stands for, when it names one. */
  readonly referencedVariant?: string | undefined;
  readonly checks: readonly VariantCheck[];
  /** The checks whose parameters are not the measured document. */
  readonly unread: readonly string[];
}

/** The variant of `document`; throws when it holds none. */
export function parseCheckVariant(document: string): CheckVariantReading {
  const variant = atcRoot(document, 'checkvariant');
  const header = child(variant, '@');
  const content = child(variant, 'content');
  const unread: string[] = [];
  const checks = atcElements(child(content, 'check')).map((each) => {
    const check = attr(childAt(each, 'checkObject', '@'), 'name') ?? '';
    const parameters = checkParametersOf(
      text(child(each, 'parameterValueXml')) ?? '',
    );
    if (parameters === undefined) unread.push(check);
    return { check, parameters: parameters ?? [] };
  });
  const packageName = attr(childAt(variant, 'packageRef', '@'), 'name');
  const responsible = attr(header, 'responsible');
  const createdBy = attr(header, 'createdBy');
  const version = attr(header, 'version');
  const referenced = text(child(content, 'referencedVariant'));
  return {
    name: attr(header, 'name') ?? '',
    description: attr(header, 'description') ?? '',
    ...(packageName === undefined ? {} : { package: packageName }),
    ...(responsible ? { responsible } : {}),
    ...(createdBy ? { createdBy } : {}),
    ...(version === undefined ? {} : { version }),
    remoteEnabled: text(child(content, 'remoteEnabled')) === 'true',
    ...(referenced ? { referencedVariant: referenced } : {}),
    checks,
    unread,
  };
}
