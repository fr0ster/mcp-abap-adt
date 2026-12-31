import type { ClassicCheckVariant } from './classicCheckVariant';

/** What `remote_variant` is, where the variant holds no check itself. */
const KEPT_THERE =
  'remote_variant is the check variant of a remote check system this one stands for, not one of this system: the checks are kept there and are not read here';

/** The same where it holds checks of its own as well (measured on premise). */
const HELD_HERE =
  'remote_variant is what SAP keeps as the name of this variant in a remote check system, not one of this system: the checks listed are those held here';

/**
 * A classic variant as answered, its checks by their classes; terse names
 * those alone. `REM_VAR_NAME` is "for remote variants: name of this variant
 * in the check system" (`CL_CI_CHECKVARIANT`). Where such a variant holds no
 * check itself, no count and no list is answered: it would read as a variant
 * without checks.
 */
export function classicVariantAnswer(
  variant: ClassicCheckVariant,
  namesOnly: boolean,
) {
  const { remoteVariant, checks } = variant;
  const elsewhere = remoteVariant !== undefined && checks.length === 0;
  return {
    success: true,
    ...(namesOnly || variant.unread.length === 0
      ? {}
      : { parameters_unread: variant.unread }),
    name: variant.name,
    kind: 'classic',
    route: 'sql',
    description: variant.description,
    ...(remoteVariant === undefined
      ? {}
      : {
          remote_variant: remoteVariant,
          note: elsewhere ? KEPT_THERE : HELD_HERE,
        }),
    ...(elsewhere
      ? {}
      : {
          check_count: checks.length,
          named_by: namesOnly
            ? 'class'
            : 'class, and each parameter by its internal name',
          checks: namesOnly ? checks.map((each) => each.class) : checks,
        }),
  };
}
