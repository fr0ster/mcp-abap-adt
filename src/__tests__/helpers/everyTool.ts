/**
 * A start that serves the model every tool of its family, as before `--set`
 * and `--profile`: `--set=rw --profile=full`, on the command line or in a
 * configuration already read.
 */

/** The arguments of such a start. */
export const EVERY_TOOL = ['--set=rw', '--profile=full'] as const;

/** `config` with the set and the profile of such a start. */
export function everyTool<Config extends object>(
  config: Config,
): Config & { readonly set: 'rw'; readonly profile: 'full' } {
  return { ...config, set: 'rw', profile: 'full' };
}
