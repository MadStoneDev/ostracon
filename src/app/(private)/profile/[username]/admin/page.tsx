import { redirect } from "next/navigation";

// The old per-profile moderation dashboard has been moved to /admin.
export default function DeprecatedAdminRedirect() {
  redirect("/admin");
}
