import '../instance.js';

/** The authenticated scope a host gives its resource store. */
export interface ResourceOwner {
  readonly system: string;
  readonly client: string;
  readonly user: string;
}

export const RESOURCE_KINDS = ['transfer', 'script', 'checkpoint'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export interface ResourceInput {
  readonly kind: ResourceKind;
  readonly text: string;
  readonly mime_type?: string | undefined;
}

export interface ResourceReference {
  readonly uri: string;
  readonly kind: ResourceKind;
  readonly mime_type: string;
  readonly bytes: number;
}

export interface ResourceRecord extends ResourceReference {
  readonly text: string;
}

/** A URI identifies a resource. Every read must also match its owner. */
export interface IResourceStore {
  write(owner: ResourceOwner, input: ResourceInput): Promise<ResourceReference>;
  read(owner: ResourceOwner, uri: string): Promise<ResourceRecord | undefined>;
}
