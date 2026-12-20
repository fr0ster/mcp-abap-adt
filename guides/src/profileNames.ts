/** The shipped profiles by name: the kinds of work the use cases are grouped by. */

/** Every one of them, in the order they are listed. */
export const USE_CASE_PROFILES = [
  'analysis',
  'development',
  'support',
] as const;

/** One of them. */
export type UseCaseProfile = (typeof USE_CASE_PROFILES)[number];

/** The group of the user's own work, under the profile whose tools every profile holds; no profile is made of it. */
export const OWN_WORK = 'tiny';

/** What a use case is grouped by. */
export type UseCaseGroup = UseCaseProfile | typeof OWN_WORK;

/** What each is for, in one line: `choose-profile`, the instructions and `UseProfile` say it. */
export const PROFILE_PURPOSES: Readonly<Record<UseCaseProfile, string>> = {
  analysis:
    'Understand code and data without changing them: explain a development, examine a change, find a business rule, trace a field, check authorizations and data.',
  development:
    'Write, test and correct code, data models and services, and prepare transports; where the server’s tool set is ro, read, run, test and debug only.',
  support:
    'Find a fault: analyze a dump, debug or trace a run, follow a failing request, an error message or a missing authorization.',
};
