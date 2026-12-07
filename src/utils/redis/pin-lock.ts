import { getRedis } from "@/utils/redis/client";

/**
 * PIN lock state, stored in Valkey.
 *
 * Fail closed: `isUserLocked` reports "locked" when Valkey cannot be reached,
 * and every other function throws, so routes return an error instead of
 * unlocking or skipping checks.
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

/** Returns true (locked) if Valkey is unreachable: never fails open. */
export async function isUserLocked(userId: string): Promise<boolean> {
  try {
    return (await getRedis().get(lockKey(userId))) === "true";
  } catch (error) {
    console.error("[pin-lock] lock check failed, treating as locked:", error);
    return true;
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
