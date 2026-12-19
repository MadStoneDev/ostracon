import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { editProfile } from "@/lib/server/profile";

/**
 * PATCH /api/profile: change your display name, bio, avatar, cover or
 * (Ostracon+) profile colour
 * (docs/api.md). Send only the fields to change; null or "" clears one.
 * Same checks as the web's Edit profile (src/lib/server/profile.ts).
 */
export async function PATCH(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { body } = parsed;

  return respond(
    await editProfile(auth.user, {
      displayName: body.displayName,
      bio: body.bio,
      avatarUrl: body.avatarUrl,
      coverUrl: body.coverUrl,
      profileColour: body.profileColour,
    }),
  );
}
