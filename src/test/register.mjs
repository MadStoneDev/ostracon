// Import first in a route test: environment, then the module hooks.
import { register } from "node:module";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
process.env.NEXT_PUBLIC_R2_PUBLIC_URL = "https://cdn.test";
process.env.NEXT_PUBLIC_SITE_URL = "https://ostracon.test";
process.env.REDIS_URL = "redis://fake";
delete process.env.TURNSTILE_SECRET_KEY;

register("./hooks.mjs", import.meta.url);
