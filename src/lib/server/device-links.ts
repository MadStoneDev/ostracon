import { createAdminClient } from "@/utils/supabase/admin";

/**
 * "Accounts on this device" for the admin user page: other accounts seen on
 * the same browser or device (account_devices, migration 012). Staff only:
 * callers must have checked the viewer is staff. Never shown to users.
 */
export type DeviceLink = {
  userId: string;
  username: string | null;
  sharedDevices: number;
  lastSeenAt: string | null;
};

export async function accountsOnSameDevice(userId: string): Promise<DeviceLink[] | null> {
  const { data, error } = await createAdminClient().rpc("accounts_sharing_device", { p_user_id: userId });
  if (error) {
    // e.g. migration 012 not run yet: the page says so instead of failing.
    console.error("[admin] accounts on this device:", error.message);
    return null;
  }
  return ((data ?? []) as { user_id: string; username: string | null; shared_devices: number; last_seen_at: string | null }[]).map(
    (r) => ({ userId: r.user_id, username: r.username, sharedDevices: r.shared_devices, lastSeenAt: r.last_seen_at }),
  );
}
