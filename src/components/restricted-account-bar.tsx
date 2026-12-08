import Link from "next/link";
import SignOutButton from "@/components/auth/sign-out-button";

/** Navigation for a suspended or banned account: appeals, support, sign out. */
export default function RestrictedAccountBar() {
  return (
    <nav aria-label="Account" className="flex items-center gap-4 border-b border-rule px-gutter py-2 text-ui md:px-6">
      <Link href="/appeal" className="tap-extend font-semibold hover:text-coral-ink">
        Appeals
      </Link>
      <Link href="/support" className="tap-extend hover:text-coral-ink">
        Support
      </Link>
      <SignOutButton className="ml-auto" variant="ghost" size="sm" />
    </nav>
  );
}
