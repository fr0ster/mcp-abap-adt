/**
 * Clusters: small sets of tools that are of no use apart — take a lock,
 * write, check, activate; start a run, ask for its state, read its
 * findings. A use case's call brings the cluster of its tool whole, and the
 * build refuses a profile that holds a part of one (`makeProfiles.ts`).
 *
 * A member is a tool (`RunATC`) or, on compact, one value of the tool's
 * dispatching argument (`HandlerGet.CLASS`, `HandlerSearch.where_used`), as a
 * profile grants it. The guide tools and `UseProfile` are in no table: the
 * server adds them beside a set.
 */

/** Tools of no use apart. */
export interface ToolCluster {
  readonly name: string;
  readonly members: readonly string[];
  /**
   * The members that change development objects: the part the set `ro` does
   * not serve, and no profile but `development` holds. The others stay
   * useful without them.
   */
  readonly writes?: readonly string[];
  /** The members served on premise alone; on cloud the cluster is the others. */
  readonly onprem?: readonly string[];
}

/**
 * Every tool of one family: each is a member of one cluster or stands
 * alone. A tool in neither, or in two places, fails the build.
 */
export interface FamilyClusters {
  readonly clusters: readonly ToolCluster[];
  /** Tools that are of use by themselves: a call brings the tool and nothing else. */
  readonly alone: readonly string[];
  /**
   * The ones that interfere with a running program (a debug variable
   * changed, the stopped program ended): `support` holds them, and no other
   * profile.
   */
  readonly supportOnly: readonly string[];
  /**
   * The tools that start a run, with the tool that reads its result by the
   * run id alone: a profile holds no value of the one without a value of
   * the other.
   */
  readonly runs: readonly {
    readonly starts: string;
    readonly readBy: string;
  }[];
}
