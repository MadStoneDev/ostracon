"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconPhoto, IconTrash } from "@tabler/icons-react";
import { createStory, updateStory } from "@/actions/story-actions";
import { uploadFile } from "@/utils/upload";
import StoryCover from "@/components/story/story-cover";
import {
  MAX_STORY_BLURB_LENGTH,
  MAX_STORY_CONTENT_WARNING_LENGTH,
  MAX_STORY_TITLE_LENGTH,
  STORY_STATUSES,
  STORY_STATUS_LABELS,
  normaliseStoryFields,
  type StoryStatus,
} from "@ostracon/shared/story-rules";
import { MAX_ALT_TEXT_LENGTH } from "@ostracon/shared/uploads";

export type StoryFormValues = {
  id?: string;
  title: string;
  blurb: string | null;
  coverUrl: string | null;
  /** The cover's alt text (F.23). */
  coverAlt?: string | null;
  status: StoryStatus;
  isNsfw: boolean;
  contentWarning: string | null;
  communityId: string | null;
};

const inputClass =
  "w-full px-4 py-2.5 min-h-tap rounded-field bg-sheet text-ink text-ui-lg placeholder:text-pencil border border-rule-strong transition-colors duration-160 ease-out focus-visible:outline-none focus-visible:border-coral-ink focus-visible:ring-2 focus-visible:ring-coral/50";

/** Create or edit a story's details. Chapters are written on the Write screen. */
export default function StoryForm({
  initial,
  communities,
  username,
}: {
  initial?: StoryFormValues;
  communities: { id: string; name: string; display_name: string | null }[];
  username: string;
}) {
  const router = useRouter();
  const isEditing = !!initial?.id;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [blurb, setBlurb] = useState(initial?.blurb ?? "");
  const [coverUrl, setCoverUrl] = useState<string | null>(initial?.coverUrl ?? null);
  const [coverAlt, setCoverAlt] = useState(initial?.coverAlt ?? "");
  const [status, setStatus] = useState<StoryStatus>(initial?.status ?? "ongoing");
  const [isNsfw, setIsNsfw] = useState(initial?.isNsfw ?? false);
  const [contentWarning, setContentWarning] = useState(initial?.contentWarning ?? "");
  const [communityId, setCommunityId] = useState(initial?.communityId ?? "");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const onCover = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      // Checked by Sightengine before it is stored (src/app/api/upload).
      const { url } = await uploadFile(file, "story-cover");
      setCoverUrl(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that image");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const submit = async () => {
    const fields = {
      title,
      blurb,
      coverUrl,
      coverAlt: coverUrl ? coverAlt.trim() || null : null,
      status,
      isNsfw,
      contentWarning,
      communityId: communityId || null,
    };
    const checked = normaliseStoryFields(fields);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    const result = isEditing
      ? await updateStory(initial!.id!, fields)
      : await createStory(fields);
    setBusy(false);
    if (!result.success || !result.data) {
      setError(result.error ?? "Something went wrong");
      return;
    }
    if (isEditing) {
      setSaved(true);
      router.refresh();
    } else {
      // Straight on to the first chapter.
      router.push(`/post/new?mode=story&story=${result.data.id}`);
    }
  };

  const blurbChars = [...blurb].length;

  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex gap-4 items-start">
        <StoryCover title={title.trim() || "Untitled"} coverUrl={coverUrl} author={`@${username}`} />
        <div className="grid gap-2 text-ui">
          <span className="text-label uppercase text-pencil">Cover</span>
          <p className="text-ui-xs text-pencil max-w-xs">
            Optional. Without one, readers see the title set on a plain cover.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="press inline-flex items-center gap-1.5 h-11 px-4 rounded-pill border border-rule-strong text-ink text-ui hover:bg-sand disabled:opacity-50"
            >
              <IconPhoto size={16} stroke={1.5} aria-hidden="true" />
              {uploading ? "Checking image…" : coverUrl ? "Change cover" : "Add cover"}
            </button>
            {coverUrl && (
              <button
                type="button"
                onClick={() => setCoverUrl(null)}
                className="press inline-flex items-center gap-1.5 h-11 px-4 rounded-pill border border-rule-strong text-ink text-ui hover:bg-sand"
              >
                <IconTrash size={16} stroke={1.5} aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => void onCover(e.target.files?.[0])}
          />
        </div>
      </div>

      {coverUrl && (
        <label className="grid gap-1.5">
          <span className="text-label uppercase text-pencil">Cover alt text</span>
          <input
            type="text"
            value={coverAlt}
            onChange={(e) => setCoverAlt(e.target.value)}
            maxLength={MAX_ALT_TEXT_LENGTH}
            placeholder="Describe the cover for people who can't see it"
            className={inputClass}
          />
        </label>
      )}

      <label className="grid gap-1.5">
        <span className="text-label uppercase text-pencil">Title</span>
        <input
          type="text"
          value={title}
          maxLength={MAX_STORY_TITLE_LENGTH}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="The Lighthouse Keeper"
          className={`${inputClass} font-reading text-lg`}
          required
        />
      </label>

      <label className="grid gap-1.5">
        <span className="flex justify-between text-label uppercase text-pencil">
          <span>Blurb</span>
          <span className={`tabular-nums ${blurbChars > MAX_STORY_BLURB_LENGTH ? "text-destructive" : ""}`}>
            {blurbChars}/{MAX_STORY_BLURB_LENGTH}
          </span>
        </span>
        <textarea
          value={blurb}
          onChange={(e) => setBlurb(e.target.value)}
          rows={4}
          placeholder="What's it about? A line or two for the contents page."
          className={`${inputClass} resize-none`}
        />
      </label>

      <fieldset className="grid gap-1.5">
        <legend className="text-label uppercase text-pencil mb-1.5">Status</legend>
        <div className="inline-flex w-fit gap-1 p-1 rounded-pill bg-sand">
          {STORY_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={`press tap-extend h-9 px-4 rounded-pill text-ui font-medium ${
                status === s ? "bg-ink text-paper" : "text-ink hover:bg-sheet"
              }`}
            >
              {STORY_STATUS_LABELS[s]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="grid gap-1.5">
        <span className="text-label uppercase text-pencil">
          Content warning (every chapter)
        </span>
        <input
          type="text"
          value={contentWarning}
          maxLength={MAX_STORY_CONTENT_WARNING_LENGTH}
          onChange={(e) => setContentWarning(e.target.value)}
          placeholder="Optional, e.g. grief, violence"
          className={inputClass}
        />
      </label>

      <label className="flex items-center justify-between gap-4 min-h-[48px]">
        <span className="grid">
          <span className="font-medium text-ink">NSFW</span>
          <span className="text-ui-xs text-pencil">
            Every chapter is hidden unless readers opt in on the web.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={isNsfw}
          onChange={(e) => setIsNsfw(e.target.checked)}
          className="h-6 w-11 accent-ink"
        />
      </label>

      {communities.length > 0 && (
        <label className="grid gap-1.5">
          <span className="text-label uppercase text-pencil">Community</span>
          <select
            value={communityId}
            onChange={(e) => setCommunityId(e.target.value)}
            className={inputClass}
          >
            <option value="">None (your profile only)</option>
            {communities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.display_name || c.name}
              </option>
            ))}
          </select>
          <span className="text-ui-xs text-pencil">New chapters are posted there too.</span>
        </label>
      )}

      <p className="text-ui-xs text-pencil">
        Stories are always posted under your name. To share something anonymously, use Vent.
      </p>

      {error && <p className="text-ui text-destructive">{error}</p>}
      {saved && <p className="text-ui text-coral-ink">Saved.</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || uploading}
          className="press h-11 px-6 rounded-pill bg-coral text-on-coral text-ui-lg font-semibold hover:bg-coral/90 disabled:opacity-50"
        >
          {busy ? "Saving…" : isEditing ? "Save story" : "Create and write chapter 1"}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="press h-11 px-6 rounded-pill border border-rule-strong text-ink text-ui-lg hover:bg-sand"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
