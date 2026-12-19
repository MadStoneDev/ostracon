"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { updateProfile } from "@/actions/profile-actions";
import { MAX_DISPLAY_NAME_LENGTH, personName } from "@ostracon/shared/display-name";
import { BIO_FORMAT_HINT, MAX_BIO_LENGTH } from "@ostracon/shared/bio";
import { uploadFile } from "@/utils/upload";
import { Avatar } from "@/components/ui/avatar";
import { ProfileColourPicker } from "@/components/profile/profile-colour-picker";
import { isProfileColourId, type ProfileColourId } from "@ostracon/shared/profile-colours";
import BioText from "@/components/profile/bio-text";
import { IconCamera, IconCheck, IconTrash } from "@tabler/icons-react";

type Profile = {
  id: string;
  username: string;
  display_name?: string | null;
  bio: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  /** As stored; null for none. */
  profile_colour?: string | null;
};

const fieldClass =
  "w-full bg-sheet text-ink text-ui-lg placeholder:text-pencil rounded-field border border-rule-strong transition-colors duration-160 ease-out focus-visible:outline-none focus-visible:border-coral-ink focus-visible:ring-2 focus-visible:ring-coral/50";

const cameraClass =
  "grid place-content-center bg-ink/80 text-paper rounded-pill cursor-pointer hover:bg-ink transition-colors duration-200 ease-out focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-coral-ink";

/**
 * Edit profile: banner, photo, display name and bio (PlusProfile.dc.html:
 * a 150px banner with the 80px photo overlapping it). Images are checked by
 * /api/upload before they're stored; the upload error says what went wrong.
 * After saving, the profile page opens with the saved values.
 */
export default function ProfileEditForm({
  profile,
  canPickColour = false,
}: {
  profile: Profile;
  /** Ostracon+ (the server checks again on save). */
  canPickColour?: boolean;
}) {
  const router = useRouter();

  const [displayName, setDisplayName] = useState(profile.display_name || "");
  const [bio, setBio] = useState(profile.bio || "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || "");
  const [coverUrl, setCoverUrl] = useState(profile.cover_url || "");
  const [colour, setColour] = useState<ProfileColourId | null>(
    canPickColour && isProfileColourId(profile.profile_colour) ? profile.profile_colour : null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [preview, setPreview] = useState(false);

  const bioLength = [...bio].length;

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "avatar" | "cover",
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const setBusy = kind === "avatar" ? setIsUploadingAvatar : setIsUploadingCover;
    setBusy(true);
    setError(null);
    try {
      const { url } = await uploadFile(file, kind);
      if (kind === "avatar") setAvatarUrl(url);
      else setCoverUrl(url);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "That image couldn't be uploaded. Please try again.");
    } finally {
      setBusy(false);
      input.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      const result = await updateProfile({
        displayName,
        bio,
        avatar_url: avatarUrl,
        cover_url: coverUrl,
        ...(canPickColour ? { profileColour: colour ?? "" } : {}),
      });

      if (result.success) {
        setSuccess(true);
        const username = result.profile?.username || profile.username;
        router.replace(`/profile/${username}`);
        router.refresh();
      } else {
        setError(result.error || "Your profile couldn't be saved. Please try again.");
      }
    } catch {
      setError("Couldn't reach Ostracon. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      {/* Banner (optional) */}
      <div className="grid gap-2">
        <div className="relative">
          <div className="relative h-[150px] w-full overflow-hidden rounded-card bg-sand">
            {coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            )}
          </div>
          <label className={`absolute bottom-2 right-2 size-11 ${cameraClass} ${isUploadingCover ? "opacity-50 pointer-events-none" : ""}`}>
            <IconCamera size={20} stroke={1.5} aria-hidden="true" />
            <input
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              onChange={(e) => handleUpload(e, "cover")}
              aria-label={coverUrl ? "Change banner" : "Add a banner"}
              className="sr-only"
              disabled={isUploadingCover}
            />
          </label>
          {isUploadingCover && (
            <div className="absolute inset-0 grid place-content-center rounded-card bg-ink/60">
              <span className="text-ui text-paper">Uploading…</span>
            </div>
          )}
        </div>
        {coverUrl && (
          <button
            type="button"
            onClick={() => setCoverUrl("")}
            className="press inline-flex min-h-tap items-center gap-1.5 self-start text-ui-sm text-pencil hover:text-destructive"
          >
            <IconTrash size={16} aria-hidden="true" />
            Remove banner
          </button>
        )}
      </div>

      {/* Photo, overlapping the banner */}
      <div className="-mt-[72px] ml-4 flex items-end gap-4">
        <div className="relative">
          <Avatar src={avatarUrl || null} name={profile.username} size="xl" className="ring-4 ring-paper" />
          <label className={`tap-extend absolute -bottom-1 -right-1 size-9 ${cameraClass} ${isUploadingAvatar ? "opacity-50 pointer-events-none" : ""}`}>
            <IconCamera size={16} stroke={1.5} aria-hidden="true" />
            <input
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              onChange={(e) => handleUpload(e, "avatar")}
              aria-label="Change photo"
              className="sr-only"
              disabled={isUploadingAvatar}
            />
          </label>
          {isUploadingAvatar && (
            <div className="absolute inset-0 grid place-content-center rounded-full bg-ink/60">
              <span className="text-ui-xs text-paper">…</span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1 pb-1">
          <h2 className="font-sans text-ui-lg font-bold text-ink">@{profile.username}</h2>
          {avatarUrl && (
            <button
              type="button"
              onClick={() => setAvatarUrl("")}
              className="press self-start text-ui-sm text-pencil hover:text-destructive"
            >
              Remove photo
            </button>
          )}
        </div>
      </div>

      {/* Display name (optional, migration 011) */}
      <div className="grid gap-2">
        <label htmlFor="display-name" className="text-label uppercase text-pencil">
          Display name ({[...displayName].length}/{MAX_DISPLAY_NAME_LENGTH})
        </label>
        <input
          id="display-name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          placeholder="Optional"
          autoComplete="nickname"
          aria-describedby="display-name-hint"
          className={`h-11 px-3 ${fieldClass}`}
        />
        <p id="display-name-hint" className="text-ui-xs text-pencil">
          Shows as “{personName(displayName, profile.username)}”. Never shown on anonymous posts.
        </p>
      </div>

      {/* Bio */}
      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <label htmlFor="bio" className="text-label uppercase text-pencil">
            Bio ({bioLength}/{MAX_BIO_LENGTH})
          </label>
          <button
            type="button"
            onClick={() => setPreview(!preview)}
            aria-pressed={preview}
            className="press text-ui-sm text-pencil hover:text-coral-ink"
          >
            {preview ? "Edit" : "Preview"}
          </button>
        </div>
        {preview ? (
          <div className="min-h-[120px] rounded-field border border-rule-strong bg-sheet p-3">
            {bio.trim() ? <BioText bio={bio} /> : <p className="text-ui-lg text-pencil">Nothing yet.</p>}
          </div>
        ) : (
          <textarea
            id="bio"
            value={bio}
            onChange={(e) => {
              if ([...e.target.value].length <= MAX_BIO_LENGTH) setBio(e.target.value);
            }}
            placeholder="Tell people about yourself..."
            rows={5}
            aria-describedby="bio-hint"
            className={`resize-none p-3 ${fieldClass}`}
          />
        )}
        <p id="bio-hint" className="text-ui-xs text-pencil">
          {BIO_FORMAT_HINT}. Links open in a new tab.
        </p>
      </div>

      {canPickColour && <ProfileColourPicker value={colour} onChange={setColour} />}

      {/* Error/Success Messages */}
      {error && (
        <div role="alert" className="rounded-field bg-destructive/10 p-3 text-ui text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="flex items-center gap-2 rounded-field border border-rule-strong p-3 text-ui text-ink">
          <IconCheck size={16} stroke={1.5} aria-hidden="true" />
          Profile saved
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={isSubmitting || isUploadingAvatar || isUploadingCover}
        className="press min-h-tap rounded-pill bg-coral py-3 text-ui-lg font-bold text-on-coral hover:bg-coral/90 disabled:opacity-50"
      >
        {isSubmitting ? "Saving..." : "Save Changes"}
      </button>
    </form>
  );
}
