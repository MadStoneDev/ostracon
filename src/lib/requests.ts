/**
 * Message requests, group invites and conversation mutes through the routes
 * (api.md › Messages: POST /api/conversations/:id/accept and …/decline,
 * PUT/DELETE …/mute). What to tell the person, from the route's answer.
 * Pure, for `node --test`.
 */

export type ConversationAction = "accept" | "decline" | "mute" | "unmute";

/**
 * After a refusal, what the card should do: `gone` drops it (the request
 * no longer exists for this account), `accepted` treats it as an accepted
 * chat, `stay` leaves it as it is.
 */
export type RequestSettle = "gone" | "accepted" | "stay";

export type ConversationRefusal = { message: string; settle: RequestSettle };

/** The toast after Accept, by the answer's `group`. */
export function acceptedMessage(group: boolean): string {
  return group ? "Joined the group" : "Accepted";
}

/** The toast after Decline, by the answer's `group`. */
export function declinedMessage(group: boolean): string {
  return group ? "Left the group invite" : "Request declined";
}

/**
 * A clear message for the routes' own refusals (400, 403 without an
 * account code, 404). Null for anything else (rate limits, account
 * refusals, server errors): the caller's general wording applies.
 */
export function conversationRefusal(action: ConversationAction, status: number, body: Record<string, unknown> = {}): ConversationRefusal | null {
  const request = action === "accept" || action === "decline";
  if (status === 404) {
    return request
      ? { message: "This request isn't here any more. It may have been withdrawn or already declined.", settle: "gone" }
      : { message: "This chat isn't here any more, or you're no longer in it.", settle: "stay" };
  }
  if (status === 400) {
    if (action === "decline") return { message: "You've already accepted this chat, so there's nothing to decline.", settle: "accepted" };
    if (action === "mute") return { message: "Couldn't mute for that long. Try again.", settle: "stay" };
    return null;
  }
  if (status === 403 && typeof body.code !== "string") {
    if (request) return { message: "You sent this request, so only the other person can accept or decline it.", settle: "stay" };
    return { message: "You can't change that for this chat.", settle: "stay" };
  }
  return null;
}
