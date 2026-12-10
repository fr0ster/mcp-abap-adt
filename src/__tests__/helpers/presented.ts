import { CurrentCredential } from '../../lib/auth/currentCredential';
import { SourcedCredential } from '../../lib/credentialSources';

/**
 * The credential a built connection presents: the provider a source's
 * `SourcedCredential` holds — for a held connection its `CurrentCredential`'s
 * credential in force; any other value as it is.
 */
export function presented(credential: unknown): unknown {
  const provider =
    credential instanceof SourcedCredential ? credential.provider : credential;
  return provider instanceof CurrentCredential ? provider.inForce : provider;
}
