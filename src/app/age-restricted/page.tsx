// app/age-restricted/page.tsx
import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";
import { calculateAge } from "@/utils/validation";
import { MIN_AGE } from "@/utils/age";

export default async function AgeRestrictedPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth");
  }

  const { data: privateProfile } = await supabase
    .from("profile_private")
    .select("date_of_birth")
    .eq("user_id", user.id)
    .maybeSingle();

  // Additional age check
  if (privateProfile?.date_of_birth) {
    const age = calculateAge(new Date(privateProfile.date_of_birth));

    if (age >= MIN_AGE) {
      redirect("/profile/setup");
    }
  }

  return (
    <main className="flex flex-col items-center justify-center min-h-screen p-4">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4">Age Restriction</h1>
        <p className="mb-6">
          Ostracon is only available to users {MIN_AGE} years and older.
        </p>
        <p className="text-sm text-gray-600">
          We appreciate your understanding and look forward to welcoming you
          when you reach the appropriate age.
        </p>
      </div>
    </main>
  );
}
