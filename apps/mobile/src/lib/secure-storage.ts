import * as SecureStore from "expo-secure-store";
import { chunkString } from "./accounts.ts";

/**
 * SecureStore with chunking, so a Supabase session (often over 2 KB) fits.
 * `key` holds the chunk count; `key.0`, `key.1`... hold the parts.
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export async function secureGet(key: string): Promise<string | null> {
  const head = await SecureStore.getItemAsync(key, OPTIONS);
  if (head === null) return null;
  const count = Number(head);
  if (!Number.isInteger(count) || count < 1 || count > 64) return null;
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const part = await SecureStore.getItemAsync(`${key}.${i}`, OPTIONS);
    if (part === null) return null;
    parts.push(part);
  }
  return parts.join("");
}

export async function secureSet(key: string, value: string): Promise<void> {
  const previous = Number((await SecureStore.getItemAsync(key, OPTIONS)) ?? 0);
  const chunks = chunkString(value);
  for (let i = 0; i < chunks.length; i++) {
    await SecureStore.setItemAsync(`${key}.${i}`, chunks[i], OPTIONS);
  }
  for (let i = chunks.length; i < previous; i++) {
    await SecureStore.deleteItemAsync(`${key}.${i}`, OPTIONS);
  }
  await SecureStore.setItemAsync(key, String(chunks.length), OPTIONS);
}

export async function secureDelete(key: string): Promise<void> {
  const count = Number((await SecureStore.getItemAsync(key, OPTIONS)) ?? 0);
  for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`, OPTIONS);
  await SecureStore.deleteItemAsync(key, OPTIONS);
}

/** Supabase's storage adapter, scoped to one account's key. */
export function supabaseStorage() {
  return {
    getItem: (key: string) => secureGet(key),
    setItem: (key: string, value: string) => secureSet(key, value),
    removeItem: (key: string) => secureDelete(key),
  };
}
