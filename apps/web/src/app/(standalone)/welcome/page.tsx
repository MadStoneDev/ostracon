import { redirect } from "next/navigation";
import WelcomeScreen from "@/components/welcome/welcome-screen";
import { createClient } from "@/utils/supabase/server";
import { loadWelcome, wasWelcomed } from "@/lib/server/welcome";

export const metadata = {
  title: "Welcome | Ostracon",
  description: "A few communities to join and people to follow, to fill your feed.",
};

/**
 * First run (Welcome.dc.html): after profile setup, once per account. The
 * proxy has already sent anyone not set up to /profile/setup.
 */
export default async function WelcomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");
  if (await wasWelcomed(supabase, user.id)) redirect("/explore");
  const data = await loadWelcome(supabase, user.id);
  return <WelcomeScreen data={data} />;
}
