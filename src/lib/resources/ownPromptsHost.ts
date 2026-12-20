/**
 * The own prompts a host's servers offer beside their own: the store they
 * are read from at every request, and who is told when one no session owns
 * is stored or discarded. The host makes one and hands it to every server
 * instance it makes, so that a change by one session reaches the others.
 */
import type { IResourceStore } from './index.js';

export interface OwnPromptsHostOptions {
  readonly store: IResourceStore;
  /** The tool profile every instance starts with, by name; absent: none. */
  readonly profileInUse?: string | undefined;
}

export class OwnPromptsHost {
  readonly store: IResourceStore;
  readonly profileInUse: string | undefined;
  private readonly followers = new Set<() => void>();

  constructor(options: OwnPromptsHostOptions) {
    this.store = options.store;
    this.profileInUse = options.profileInUse;
  }

  /** Tells `follower` of each change another one makes; answers the unsubscribe. */
  follow(follower: () => void): () => void {
    this.followers.add(follower);
    return () => {
      this.followers.delete(follower);
    };
  }

  /** A prompt every session reaches changed: every follower but `by`, who knows, is told. */
  changed(by: () => void): void {
    for (const follower of [...this.followers]) {
      if (follower !== by) follower();
    }
  }
}
