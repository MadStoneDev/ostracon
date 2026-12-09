import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  PRIVACY_LAST_UPDATED,
  PRIVACY_VERSION,
  SUPPORT_EMAIL,
  TERMS_LAST_UPDATED,
  TERMS_VERSION,
  safeNextPath,
} from "@ostracon/shared/legal";
import AcceptTermsForm from "./accept-terms-form";

export const metadata = {
  title: "Updated Terms - Ostracon",
};

/**
 * Existing users who haven't accepted the current Terms and Privacy Policy
 * are sent here by src/proxy.ts. Not a protected route itself, so the proxy
 * doesn't redirect it in a loop; the checks are done here.
 */
export default async function AcceptTermsPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next: rawNext } = await searchParams;
  const next = safeNextPath(rawNext);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: profile }, { data: accepted }] = await Promise.all([
    supabase.from("profiles").select("username").eq("id", user.id).maybeSingle(),
    supabase
      .from("terms_acceptances")
      .select("accepted_at")
      .eq("user_id", user.id)
      .eq("terms_version", TERMS_VERSION)
      .eq("privacy_version", PRIVACY_VERSION)
      .limit(1)
      .maybeSingle(),
  ]);

  // New users accept at profile setup.
  if (!profile?.username) redirect("/profile/setup");
  if (accepted) redirect(next);

  return (
    <main
      className="flex-grow flex flex-col h-full bg-paper text-ink"
      style={{ paddingTop: "60px" }}
    >
      <section className="flex-grow px-[25px] grid grid-cols-1 items-center">
        <article className="max-w-md">
          <h1 className="font-reading text-4xl font-semibold">
            We&apos;ve updated our terms
          </h1>
          <p className="mt-4 text-ui-lg">
            To keep using Ostracon, please read and accept our updated{" "}
            <Link
              href="/terms-of-service"
              target="_blank"
              className="font-semibold text-coral-ink underline underline-offset-2"
            >
              Terms of Service
            </Link>{" "}
            (updated {TERMS_LAST_UPDATED}) and{" "}
            <Link
              href="/privacy-policy"
              target="_blank"
              className="font-semibold text-coral-ink underline underline-offset-2"
            >
              Privacy Policy
            </Link>{" "}
            (updated {PRIVACY_LAST_UPDATED}).
          </p>
          <p className="mt-2 text-ui text-pencil">
            Questions? Email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-coral-ink underline underline-offset-2">
              {SUPPORT_EMAIL}
            </a>
            . If you don&apos;t accept, you can{" "}
            <Link href="/support" className="font-semibold text-coral-ink underline underline-offset-2">
              contact us
            </Link>{" "}
            about closing your account.
          </p>

          <AcceptTermsForm next={next} />
        </article>
      </section>
    </main>
  );
}
