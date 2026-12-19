/** The shipped profiles by name: the kinds of work the use cases are grouped by. */

/** Every one of them, in the order they are listed. */
export const USE_CASE_PROFILES = [
  'analysis',
  'development',
  'support',
] as const;

/** One of them. */
export type UseCaseProfile = (typeof USE_CASE_PROFILES)[number];
