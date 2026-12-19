import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { hasPerk } from "@/lib/server/entitlements";
import ProfileEditForm from "@/components/profile/profile-edit-form";

export default async function EditProfilePage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, avatar_url, cover_url, profile_colour")
    .eq("id", user.id)
    .single();

  if (!profile) {
    redirect("/profile/setup");
  }

  return (
    <div className="grid z-0 pb-[70px]">
      <section className="pb-4 border-b border-rule">
        <h1 className="text-2xl font-bold text-ink">Edit Profile</h1>
      </section>

      <section className="pt-4">
        <ProfileEditForm profile={profile} canPickColour={await hasPerk(user.id, "colours")} />
      </section>
    </div>
  );
}
