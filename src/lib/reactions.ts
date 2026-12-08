/**
 * fragment_reactions.type and comment_reactions.type are uuids that point at
 * fragment_reaction_types. The baseline seeds one row: the like. Import-free.
 */
export const LIKE_REACTION_TYPE_ID = "daa3148f-b839-4a06-8bb8-319bfe14a5cd";

/** The reaction type id for a name the app uses ("like"), or null. */
export function reactionTypeId(type: string): string | null {
  return type === "like" ? LIKE_REACTION_TYPE_ID : null;
}
