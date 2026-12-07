import type { User } from "@supabase/supabase-js";

import { getRedis } from "@/utils/redis/client";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * PIN lock state, stored in Valkey.
 *
 * Whether a user has a PIN is also recorded in Supabase as
 * `app_metadata.pin_enabled` (writable only with the service role), so it is
 * known even when Valkey is down:
 *  - users without a PIN never touch Valkey on page loads;
 *  - users with a PIN get "unavailable" while Valkey is unreachable, never a
 *    silent unlock.
 * Every other function throws when Valkey is unreachable, so routes return an
 * error instead of unlocking or skipping checks.
 */

const pinKey = (userId: string) => `user:${userId}:pin`;
const lockKey = (userId: string) => `user:${userId}:lock`;
const attemptsKey = (userId: string) => `user:${userId}:attempts`;

async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(pin);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);

  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function setUserPin(userId: string, pin: string): Promise<void> {
  const hashedPin = await hashPin(pin);
  await getRedis().set(pinKey(userId), hashedPin);
}

export async function verifyUserPin(
  userId: string,
  pin: string,
): Promise<boolean> {
  const storedHash = await getRedis().get(pinKey(userId));

  if (!storedHash) {
    return false;
  }

  const inputHash = await hashPin(pin);
  return inputHash === storedHash;
}

export async function userHasPin(userId: string): Promise<boolean> {
  return (await getRedis().exists(pinKey(userId))) === 1;
}

export async function lockUserAccount(userId: string): Promise<void> {
  await getRedis().set(lockKey(userId), "true");
}

export async function unlockUserAccount(userId: string): Promise<void> {
  await getRedis().del(lockKey(userId));
}

/** True if the user has turned on a PIN (read from Supabase, not Valkey). */
export function isPinEnabled(user: Pick<User, "app_metadata">): boolean {
  return user.app_metadata?.pin_enabled === true;
}

/** Records in Supabase whether the user has a PIN. Throws on failure. */
export async function setPinEnabled(
  userId: string,
  enabled: boolean,
): Promise<void> {
  const { error } = await createAdminClient().auth.admin.updateUserById(
    userId,
    { app_metadata: { pin_enabled: enabled } },
  );
  if (error) throw error;
}

export type PinLockState = "unlocked" | "locked" | "unavailable";

/**
 * Lock state for page navigation. Users without a PIN are always "unlocked"
 * and never wait on Valkey. Users with a PIN get "unavailable" while Valkey
 * is unreachable: never fails open.
 */
export async function getPinLockState(
  user: Pick<User, "id" | "app_metadata">,
): Promise<PinLockState> {
  if (!isPinEnabled(user)) return "unlocked";

  try {
    return (await getRedis().get(lockKey(user.id))) === "true"
      ? "locked"
      : "unlocked";
  } catch (error) {
    console.error("[pin-lock] lock check failed, Valkey unavailable:", error);
    return "unavailable";
  }
}

export async function removeUserPin(userId: string): Promise<void> {
  await getRedis().del(pinKey(userId), lockKey(userId));
}

// Rate limiting for PIN attempts
export const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_TIME = 15 * 60; // 15 minutes in seconds

export async function recordPinAttempt(userId: string): Promise<number> {
  const key = attemptsKey(userId);
  const attempts = await getRedis().incr(key);

  if (attempts === 1) {
    await getRedis().expire(key, LOCKOUT_TIME);
  }

  return attempts;
}

export async function getRemainingAttempts(userId: string): Promise<number> {
  const attempts = Number(await getRedis().get(attemptsKey(userId))) || 0;
  return Math.max(0, MAX_PIN_ATTEMPTS - attempts);
}

export async function resetPinAttempts(userId: string): Promise<void> {
  await getRedis().del(attemptsKey(userId));
}
