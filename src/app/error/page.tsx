import Link from "next/link";
import SignOutButton from "@/components/auth/sign-out-button";

type Reason = "suspended" | "banned" | "deactivated";

const MESSAGES: Record<Reason, { heading: string; body: string }> = {
  suspended: {
    heading: "Your account is suspended",
    body: "While it's suspended you can't use Ostracon, but you can appeal a decision or contact support.",
  },
  banned: {
    heading: "Your account has been banned",
    body: "You can no longer use Ostracon. If you think this is a mistake, you can appeal or contact support.",
  },
  deactivated: {
    heading: "Your account is deactivated",
    body: "Contact support if you'd like to reactivate it.",
  },
};

export default async function ErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const { reason: raw } = await searchParams;
  const reason = (Array.isArray(raw) ? raw[0] : raw) as Reason | undefined;
  const message = reason && reason in MESSAGES ? MESSAGES[reason] : null;

  if (!message) {
    return (
      <main className="flex-grow flex flex-col h-full p-6" style={{ paddingTop: "60px" }}>
        <p>Sorry, something went wrong</p>
      </main>
    );
  }

  const canAppeal = reason === "suspended" || reason === "banned";

  return (
    <main
      className="flex-grow flex flex-col h-full p-6 max-w-xl mx-auto w-full"
      style={{ paddingTop: "60px" }}
    >
      <h1 className="text-2xl font-bold">{message.heading}</h1>
      <p className="mt-3 opacity-80">{message.body}</p>

      <div className="mt-6 flex flex-wrap gap-3">
        {canAppeal && (
          <Link
            href="/appeal"
            className="px-4 py-2 text-sm font-bold rounded-lg bg-primary text-light dark:text-dark hover:opacity-90"
          >
            Appeal a decision
          </Link>
        )}
        <Link
          href="/support"
          className="px-4 py-2 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          Contact support
        </Link>
        <SignOutButton />
      </div>

      <p className="mt-8 text-sm opacity-70">
        Need help now? Support and crisis lines are on the{" "}
        <Link href="/support" className="underline">
          support page
        </Link>
        .
      </p>
    </main>
  );
}
