import { NextResponse } from "next/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { setUpProfile } from "@/lib/server/profile";

/**
 * POST /api/profile/setup: first-time profile setup (docs/api.md), running
 * the web's checks (src/lib/server/profile.ts): reserved and taken
 * usernames, 21 and over, bio sanitising, the display name's text
 * moderation, and Terms acceptance. Session cookie or Bearer token.
 */
export async function POST(request: Request) {
  const auth = await apiAuth(request, { allowIncomplete: true, rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  const { user } = auth;

  if (user.profile?.username && user.dateOfBirth) {
    return jsonError("Your profile is already set up. Use PATCH /api/profile to change it.", 409, {
      code: "already_set_up",
    });
  }

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { body } = parsed;

  const result = await setUpProfile(user, {
    username: body.username,
    displayName: body.displayName,
    dateOfBirth: body.dateOfBirth,
    bio: body.bio,
    acceptedTerms: body.acceptedTerms,
  });
  if (!result.success) return respond(result);
  return NextResponse.json({ profile: result.profile }, { status: 201 });
}
