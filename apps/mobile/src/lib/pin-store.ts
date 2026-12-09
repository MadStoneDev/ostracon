import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { NO_ATTEMPTS, parsePinRecord, pinRecord, type PinAttempts } from "./pin.ts";

const key = (userId: string) => `ostracon.pin.${userId.replace(/[^A-Za-z0-9._-]/g, "_")}`;
const attemptsKey = (userId: string) => `${key(userId)}.attempts`;

async function digest(salt: string, pin: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

export async function hasPin(userId: string): Promise<boolean> {
  return parsePinRecord(await SecureStore.getItemAsync(key(userId))) !== null;
}

export async function setPin(userId: string, pin: string): Promise<void> {
  const salt = Crypto.randomUUID();
  await SecureStore.setItemAsync(key(userId), pinRecord(salt, await digest(salt, pin)));
  await SecureStore.deleteItemAsync(attemptsKey(userId));
}

export async function removePin(userId: string): Promise<void> {
  await SecureStore.deleteItemAsync(key(userId));
  await SecureStore.deleteItemAsync(attemptsKey(userId));
}

export async function checkPin(userId: string, pin: string): Promise<boolean> {
  const record = parsePinRecord(await SecureStore.getItemAsync(key(userId)));
  if (!record) return true;
  return (await digest(record.salt, pin)) === record.hash;
}

export async function getAttempts(userId: string): Promise<PinAttempts> {
  try {
    const raw = await SecureStore.getItemAsync(attemptsKey(userId));
    if (!raw) return NO_ATTEMPTS;
    const data = JSON.parse(raw) as PinAttempts;
    return { failures: Number(data.failures) || 0, lockedUntil: Number(data.lockedUntil) || 0 };
  } catch {
    return NO_ATTEMPTS;
  }
}

export async function saveAttempts(userId: string, attempts: PinAttempts): Promise<void> {
  await SecureStore.setItemAsync(attemptsKey(userId), JSON.stringify(attempts));
}
