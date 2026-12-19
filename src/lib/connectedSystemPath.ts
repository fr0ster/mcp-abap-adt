function hasNonPathCharacters(text: string): boolean {
  return [...text].some((character) => {
    const code = character.charCodeAt(0);
    return character === '\\' || code < 32 || (code >= 127 && code <= 159);
  });
}

/**
 * An address a caller gives is a path on the connected system, written as it
 * is sent; anything else is refused before a request, naming the argument.
 */
export function connectedSystemPath(uri: string, argument: string): URL {
  const message = `${argument} must be a path on the connected system.`;
  if (!uri.startsWith('/') || uri.startsWith('//') || uri.trim() !== uri) {
    throw new Error(message);
  }
  const base = 'https://connected-system.invalid';
  try {
    const parsed = new URL(uri, base);
    if (
      !hasNonPathCharacters(uri) &&
      !hasNonPathCharacters(decodeURIComponent(uri)) &&
      parsed.origin === base &&
      parsed.pathname === uri.split('?')[0]?.split('#')[0]
    ) {
      return parsed;
    }
  } catch {
    // The address must parse as a path.
  }
  throw new Error(message);
}
