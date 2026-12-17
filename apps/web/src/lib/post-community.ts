/**
 * Where a post being edited is posted (audit #11, F.35). The form starts
 * from the community stored on the post, not from the list of communities
 * the writer is in, which may load late, fail, or not have it any more. It
 * changes only when the writer picks something else. Import-free for
 * `node --test`.
 */
export type CommunityName = { id: string; name: string; display_name?: string | null };

type StoredPost = {
  community_id?: string | null;
  communities?: CommunityName | CommunityName[] | null;
};

/** The form's first choice: the post's community, or "public". */
export function storedCommunity(post: StoredPost | null | undefined): CommunityName | "public" {
  const id = post?.community_id;
  if (!id) return "public";
  const embed = Array.isArray(post?.communities) ? post.communities[0] : post?.communities;
  // The name couldn't be read: still that community.
  return embed && embed.id === id ? embed : { id, name: "" };
}

/** What the form sends: the chosen community's id, or "" for none. */
export function communityIdToSend(selected: CommunityName | "public" | null): string {
  return selected && selected !== "public" ? selected.id : "";
}

/**
 * After the writer's communities load: what the form should show. Only a new
 * post opened from a community page (`fromUrl`: its id or name) changes, and only if the
 * writer hasn't picked something already.
 */
export function communityAfterLoading<T extends CommunityName>(opts: {
  current: CommunityName | "public" | null;
  isEditing: boolean;
  picked: boolean;
  fromUrl: string | null;
  loaded: readonly T[];
}): CommunityName | "public" | null {
  if (opts.isEditing || opts.picked || !opts.fromUrl) return opts.current;
  return opts.loaded.find((c) => c.id === opts.fromUrl || c.name === opts.fromUrl) ?? opts.current;
}
