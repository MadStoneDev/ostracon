import { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Temporarily unavailable | Ostracon",
};

// Shown to users with a PIN while the PIN lock store (Valkey) is unreachable.
// Not a protected route, so the proxy never redirects away from it.
export default async function UnavailablePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  // Only same-site paths: a leading "/" but not "//" or "/\" (protocol-relative)
  const retryHref =
    typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/explore";

  return (
    <main className="flex flex-col items-center justify-center min-h-screen p-4">
      <div className="text-center max-w-md">
        <h1 className="text-4xl font-bold mb-4">Temporarily unavailable</h1>
        <p className="mb-6">
          We can&apos;t check your PIN lock right now. Please try again
          shortly.
        </p>
        <Link
          href={retryHref}
          prefetch={false}
          className="inline-block py-3 px-6 rounded-md text-sm font-medium text-white bg-primary hover:bg-primary/90"
        >
          Try again
        </Link>
      </div>
    </main>
  );
}
