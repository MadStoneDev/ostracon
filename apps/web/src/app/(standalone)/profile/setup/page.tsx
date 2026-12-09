import ProfileSetupForm from "@/components/profile-setup-form";
import { SystemHeading, SystemPage } from "@/components/system/system-page";
import SignOutButton from "@/components/auth/sign-out-button";
import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";
import { calculateAge } from "@/utils/validation";
import { MIN_AGE } from "@ostracon/shared/age";

export const metadata = {
  title: "Set up your profile | Ostracon",
  description: "Choose a username to finish setting up your Ostracon account.",
};

export default async function ProfileSetup() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth");
  }

  const [{ data: profile }, { data: privateProfile }] = await Promise.all([
    supabase.from("profiles").select("username").eq("id", user.id).maybeSingle(),
    supabase
      .from("profile_private")
      .select("date_of_birth")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  const dateOfBirth: string | null = privateProfile?.date_of_birth ?? null;

  // If profile is fully set up, redirect to explore
  if (profile?.username && dateOfBirth) {
    redirect("/explore");
  }

  // If user is under the minimum age, redirect to age restriction page
  if (dateOfBirth) {
    const age = calculateAge(new Date(dateOfBirth));

    if (age < MIN_AGE) {
      redirect("/age-restricted");
    }
  }

  return (
    <SystemPage logo="none" footer={false} className="justify-start pt-7 sm:justify-center">
      <div className="flex flex-col gap-4">
        <SystemHeading title="Make it yours.">
          <p>You can post anonymously any time. Your username is how people find you otherwise.</p>
        </SystemHeading>
        <ProfileSetupForm />
        <div className="flex flex-wrap items-center gap-x-2 text-ui text-pencil">
          Signed in with the wrong email?
          <SignOutButton variant="ghost" size="sm" className="-ml-2" />
        </div>
      </div>
    </SystemPage>
  );
}
