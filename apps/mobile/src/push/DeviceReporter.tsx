import * as Crypto from "expo-crypto";
import { useEffect } from "react";
import { deviceIdFrom, isDeviceId, shouldReport } from "@/lib/device";
import { secureGet, secureSet } from "@/lib/secure-storage";
import { useAccounts } from "@/state/accounts";

const ID_KEY = "ostracon.device.id";
const lastReported = new Map<string, number>();

async function deviceId(): Promise<string> {
  const stored = await secureGet(ID_KEY);
  if (isDeviceId(stored)) return stored;
  const id = deviceIdFrom(Crypto.getRandomBytes(32));
  await secureSet(ID_KEY, id);
  return id;
}

/**
 * POST /api/account/device after each sign-in and switch (api.md): staff
 * can see accounts that share a phone. Only a keyed hash is stored.
 */
export function DeviceReporter() {
  const { current, api, gate } = useAccounts();
  const userId = current?.userId ?? null;
  useEffect(() => {
    if (!userId || !api || gate !== "app") return;
    const now = Date.now();
    if (!shouldReport(lastReported.get(userId), now, !lastReported.has(userId))) return;
    lastReported.set(userId, now);
    deviceId()
      .then((id) => api.post("/api/account/device", { deviceId: id }))
      .catch(() => lastReported.delete(userId));
  }, [userId, api, gate]);
  return null;
}
