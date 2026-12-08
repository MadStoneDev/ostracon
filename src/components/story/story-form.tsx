"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconPhoto, IconTrash } from "@tabler/icons-react";
import { createStory, updateStory } from "@/actions/story-actions";
import { uploadFile } from "@/utils/upload";
import { STORY_COVER_PREFIX } from "@/lib/messages/message-rules";
import StoryCover from "@/components/story/story-cover";
import {
  MAX_STORY_BLURB_LENGTH,
  MAX_STORY_CONTENT_WARNING_LENGTH,
  MAX_STORY_TITLE_LENGTH,
  STORY_STATUSES,
  STORY_STATUS_LABELS,
  normaliseStoryFields,
  type StoryStatus,
} from "@/lib/story-rules";

export type StoryFormValues = {
  id?: string;
  title: string;
  blurb: string | null;
  coverUrl: string | null;
  status: StoryStatus;
  isNsfw: boolean;
  contentWarning: string | null;
  communityId: string | null;
};

const inputClass =
  "w-full px-4 py-2.5 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 focus:outline-none focus:border-primary";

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
      const { url } = await uploadFile(file, "ostracon-images", STORY_COVER_PREFIX);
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
        <div className="grid gap-2 text-sm">
          <span className="text-xs font-semibold uppercase tracking-wider opacity-60">Cover</span>
          <p className="text-xs opacity-60 max-w-xs">
            Optional. Without one, readers see the title set on a plain cover.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50"
            >
              <IconPhoto size={16} stroke={1.5} />
              {uploading ? "Checking image…" : coverUrl ? "Change cover" : "Add cover"}
            </button>
            {coverUrl && (
              <button
                type="button"
                onClick={() => setCoverUrl(null)}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <IconTrash size={16} stroke={1.5} />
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

      <label className="grid gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider opacity-60">Title</span>
        <input
          type="text"
          value={title}
          maxLength={MAX_STORY_TITLE_LENGTH}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="The Lighthouse Keeper"
          className={`${inputClass} font-serif text-lg`}
          required
        />
      </label>

      <label className="grid gap-1.5">
        <span className="flex justify-between text-xs font-semibold uppercase tracking-wider opacity-60">
          <span>Blurb</span>
          <span className={`tabular-nums ${blurbChars > MAX_STORY_BLURB_LENGTH ? "text-red-600 opacity-100" : ""}`}>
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
        <legend className="text-xs font-semibold uppercase tracking-wider opacity-60 mb-1.5">Status</legend>
        <div className="inline-flex w-fit gap-1 p-1 rounded-full bg-neutral-100 dark:bg-neutral-800">
          {STORY_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={`h-9 px-4 rounded-full text-sm font-medium transition-colors ${
                status === s ? "bg-dark text-light dark:bg-light dark:text-dark" : ""
              }`}
            >
              {STORY_STATUS_LABELS[s]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="grid gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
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
          <span className="font-medium">NSFW</span>
          <span className="text-xs opacity-60">
            Every chapter is hidden unless readers opt in on the web.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={isNsfw}
          onChange={(e) => setIsNsfw(e.target.checked)}
          className="h-6 w-11 accent-primary"
        />
      </label>

      {communities.length > 0 && (
        <label className="grid gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider opacity-60">Community</span>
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
          <span className="text-xs opacity-60">New chapters are posted there too.</span>
        </label>
      )}

      <p className="text-xs opacity-60">
        Stories are always posted under your name. To share something anonymously, use Vent.
      </p>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {saved && <p className="text-sm text-primary">Saved.</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || uploading}
          className="h-11 px-6 rounded-full bg-primary text-light font-semibold disabled:opacity-50"
        >
          {busy ? "Saving…" : isEditing ? "Save story" : "Create and write chapter 1"}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="h-11 px-6 rounded-full border border-neutral-300 dark:border-neutral-700"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
