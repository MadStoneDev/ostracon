// One-off: mark every user who already has a PIN in Valkey with
// app_metadata.pin_enabled = true in Supabase. Run once after deploying the
// change that reads the flag (safe to re-run):
//
//   node --env-file=.env.local scripts/backfill-pin-flags.mjs
//
// Needs REDIS_URL, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
import Redis from "ioredis";
import { createClient } from "@supabase/supabase-js";

const { REDIS_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } =
  process.env;
if (!REDIS_URL || !NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    "REDIS_URL, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set",
  );
  process.exit(1);
}

const redis = new Redis(REDIS_URL);
const supabase = createClient(
  NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

let updated = 0;
let failed = 0;
const stream = redis.scanStream({ match: "user:*:pin", count: 500 });

for await (const keys of stream) {
  for (const key of keys) {
    const userId = key.slice("user:".length, -":pin".length);
    const { error } = await supabase.auth.admin.updateUserById(userId, {
      app_metadata: { pin_enabled: true },
    });
    if (error) {
      failed++;
      console.error(`${userId}: ${error.message}`);
    } else {
      updated++;
    }
  }
}

console.log(`Flagged ${updated} user(s); ${failed} failure(s).`);
redis.disconnect();
process.exit(failed ? 1 : 0);
