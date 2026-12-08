import { relationshipRoute } from "@/lib/server/relationship-routes";

/** PUT/DELETE /api/users/:id/mute (docs/api.md). */
const handlers = relationshipRoute("mute");
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
