import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Database functions that write (migrations 031 to 033). Clients can't
 * call them; the server calls `<name>_as`, which runs `<name>` as the person
 * given, with its usual checks (is the event real, are they in the group).
 * Check the caller's session, account status (checkCanWrite) and rate limit
 * first: the database doesn't. Server only.
 */
export type WriteFunction =
  | "react_to_fragment"
  | "start_conversation"
  | "create_notification"
  | "report_message"
  | "accept_terms"
  | "review_blocked_dms"
  | "touch_activity"
  | "reorder_profile_photos"
  | "leave_group"
  | "invite_to_group";

export function rpcAs(actorId: string, name: WriteFunction, args: Record<string, unknown> = {}) {
  return createAdminClient().rpc(`${name}_as`, { p_actor: actorId, ...args });
}
