import { relationshipRoute } from "@/lib/server/relationship-routes";

/** PUT/DELETE /api/users/:id/block (docs/api.md). */
const handlers = relationshipRoute("block");
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
