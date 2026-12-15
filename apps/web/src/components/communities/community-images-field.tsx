"use client";

import { useState } from "react";
import { IconCamera, IconTrash } from "@tabler/icons-react";
import { uploadFile } from "@/utils/upload";
import { Avatar } from "@/components/ui/avatar";

const cameraClass =
  "grid place-content-center bg-ink/80 text-paper rounded-pill cursor-pointer hover:bg-ink transition-colors duration-200 ease-out focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-coral-ink";

/**
 * A community's banner and avatar, as the profile editor has them (F.28):
 * each is uploaded to POST /api/upload (avatars, covers), where it's checked
 * before it's stored; the form saves the URLs with the community. The app's
 * community form offers the same.
 */
export function CommunityImagesField({
  name,
  avatarUrl,
  coverUrl,
  onChange,
  onBusy,
  disabled,
}: {
  name: string;
  avatarUrl: string;
  coverUrl: string;
  onChange: (next: { avatarUrl: string; coverUrl: string }) => void;
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState<null | "avatar" | "cover">(null);
  const [error, setError] = useState<string | null>(null);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>, kind: "avatar" | "cover") => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(kind);
    onBusy?.(true);
    setError(null);
    try {
      const { url } = await uploadFile(file, kind);
      onChange(kind === "avatar" ? { avatarUrl: url, coverUrl } : { avatarUrl, coverUrl: url });
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "That image couldn't be uploaded. Please try again.");
    } finally {
      setBusy(null);
      onBusy?.(false);
      input.value = "";
    }
  };

  const off = disabled || busy !== null;

  return (
    <div className="grid gap-2">
      <div className="relative">
        <div className="relative h-[120px] w-full overflow-hidden rounded-card bg-sand">
          {coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
        </div>
        <label className={`absolute bottom-2 right-2 size-11 ${cameraClass} ${off ? "opacity-50 pointer-events-none" : ""}`}>
          <IconCamera size={20} stroke={1.5} aria-hidden="true" />
          <input
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            onChange={(e) => upload(e, "cover")}
            aria-label={coverUrl ? "Change banner" : "Add a banner"}
            className="sr-only"
            disabled={off}
          />
        </label>
        {busy === "cover" && (
          <div className="absolute inset-0 grid place-content-center rounded-card bg-ink/60">
            <span className="text-ui text-paper">Checking image…</span>
          </div>
        )}
      </div>
      <div className="-mt-12 ml-4 flex items-end gap-4">
        <div className="relative">
          <Avatar src={avatarUrl || null} name={name || "?"} shape="community" size="xl" className="ring-4 ring-paper" />
          <label className={`tap-extend absolute -bottom-1 -right-1 size-9 ${cameraClass} ${off ? "opacity-50 pointer-events-none" : ""}`}>
            <IconCamera size={16} stroke={1.5} aria-hidden="true" />
            <input
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              onChange={(e) => upload(e, "avatar")}
              aria-label={avatarUrl ? "Change avatar" : "Add an avatar"}
              className="sr-only"
              disabled={off}
            />
          </label>
          {busy === "avatar" && (
            <div className="absolute inset-0 grid place-content-center rounded-tile bg-ink/60">
              <span className="text-ui-xs text-paper">…</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-3 pb-1">
          {avatarUrl && (
            <button
              type="button"
              onClick={() => onChange({ avatarUrl: "", coverUrl })}
              className="press inline-flex min-h-tap items-center gap-1.5 text-ui-sm text-pencil hover:text-destructive"
            >
              <IconTrash size={16} aria-hidden="true" />
              Remove avatar
            </button>
          )}
          {coverUrl && (
            <button
              type="button"
              onClick={() => onChange({ avatarUrl, coverUrl: "" })}
              className="press inline-flex min-h-tap items-center gap-1.5 text-ui-sm text-pencil hover:text-destructive"
            >
              <IconTrash size={16} aria-hidden="true" />
              Remove banner
            </button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-ui-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
