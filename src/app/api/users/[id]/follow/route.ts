import { relationshipRoute } from "@/lib/server/relationship-routes";

/** PUT/DELETE /api/users/:id/follow (docs/api.md). */
const handlers = relationshipRoute("follow");
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
