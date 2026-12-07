import Link from "next/link";
import SignOutButton from "@/components/auth/sign-out-button";

/** Navigation for a suspended or banned account: appeals, support, sign out. */
export default function RestrictedAccountBar() {
  return (
    <nav className="flex items-center gap-4 px-6 py-3 border-b border-neutral-200 dark:border-neutral-800 text-sm">
      <Link href="/appeal" className="font-semibold hover:underline">
        Appeals
      </Link>
      <Link href="/support" className="hover:underline">
        Support
      </Link>
      <SignOutButton className="ml-auto" />
    </nav>
  );
}
