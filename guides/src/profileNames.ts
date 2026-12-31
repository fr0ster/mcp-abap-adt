/** The shipped profiles by name: the kinds of work the use cases are grouped by. */

/** Every one of them, in the order they are listed. */
export const USE_CASE_PROFILES = [
  'code',
  'model',
  'changes',
  'quality',
  'support',
  'debug',
  'development',
] as const;

/** One of them. */
export type UseCaseProfile = (typeof USE_CASE_PROFILES)[number];

/** One that changes no development object: what a call of another profile's work is marked with. */
export type ReadingProfile = Exclude<UseCaseProfile, 'development'>;

/** The group of the user's own work, under the profile whose tools every profile holds; no profile is made of it. */
export const OWN_WORK = 'tiny';

/** What a use case is grouped by. */
export type UseCaseGroup = UseCaseProfile | typeof OWN_WORK;

/** What each is for, in one line: `choose-profile`, the instructions and `UseProfile` say it. */
export const PROFILE_PURPOSES: Readonly<Record<UseCaseProfile, string>> = {
  code: 'Read code: explain a program, a class or a function group, find a business rule, enhancements and authorization checks, write a specification.',
  model:
    'Read the data model: tables, CDS views, RAP, services, forms and packages; trace a field, find a reusable API, check data.',
  changes:
    'Read what changed: the versions of an object, saved changes nobody has activated, and transports.',
  quality:
    'Read what the checks say: syntax checks, stored ATC results, check variants.',
  support:
    'Find a fault without the debugger: a dump, a log, a failing request, a trace of a run, an error message, a missing authorization.',
  debug:
    'Follow a running program with the debugger: breakpoints, watchpoints, the stack, variables, steps.',
  development:
    'Write, test and correct code, data models and services, and prepare transports; where the server’s tool set is ro, read, run, test and debug only.',
};
