"use client";

import * as React from "react";
import {
  IconArrowDown,
  IconArrowUp,
  IconFlag,
  IconPencil,
  IconPhotoPlus,
  IconTrash,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { ImageViewer } from "@/components/ui/image-viewer";
import { toast } from "@/hooks/use-toast";
import {
  MAX_PROFILE_PHOTOS,
  PROFILE_PHOTOS_COPY as COPY,
  PROFILE_PHOTO_POLICY,
  canAddPhoto,
  PROFILE_PHOTO_REPORT_REASONS,
  movePhoto,
  photoStripShown,
  type ProfilePhoto,
} from "@ostracon/shared/profile-photos";
import { ALT_BADGE, IMAGE_UPLOAD_TYPES, MAX_ALT_TEXT_LENGTH, uploadFailureMessage, uploadProblem } from "@ostracon/shared/uploads";

/**
 * Profile photos (ProfilePhotos.dc.html, option A): a strip of tall
 * thumbnails under the bio that you swipe sideways; tapping one opens the
 * full-screen viewer, where you swipe through them all. On your own
 * profile "Add photo" sits at the end of the strip, and "Edit photos"
 * reorders, deletes and adds alt text. Anyone else can report a photo from
 * the viewer. Talks to /api/me/photos and /api/reports (docs/api.md).
 */
export default function ProfilePhotos({
  initial,
  own,
  ownerName,
}: {
  initial: ProfilePhoto[];
  own: boolean;
  /** The owner's one name, for the strip's label. */
  ownerName: string;
}) {
  const [photos, setPhotos] = React.useState(initial);
  const [viewing, setViewing] = React.useState<number | null>(null);
  const [adding, setAdding] = React.useState<File | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [reporting, setReporting] = React.useState<ProfilePhoto | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  if (!photoStripShown(own, photos.length)) return null;
  const canAdd = canAddPhoto(own, photos.length);
  const current = viewing !== null ? photos[viewing] : null;

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = uploadProblem({ size: file.size, type: file.type }, "photo");
    if (problem) {
      toast({ title: problem.message, variant: "destructive" });
      return;
    }
    setAdding(file);
  };

  return (
    <section aria-label={own ? COPY.heading : `${ownerName}'s photos`} className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-label font-semibold uppercase tracking-[0.07em] text-pencil">
          {COPY.heading}
          {own && <span className="ml-2 font-normal normal-case tracking-normal">{COPY.count(photos.length, MAX_PROFILE_PHOTOS)}</span>}
        </h2>
        {own && photos.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <IconPencil aria-hidden="true" />
            {COPY.edit}
          </Button>
        )}
      </div>

      <ul className="-mx-gutter flex snap-x snap-mandatory gap-2 overflow-x-auto px-gutter pb-1 md:-mx-6 md:px-6 lg:mx-0 lg:px-0">
        {photos.map((photo, i) => (
          <li key={photo.id} className="snap-start">
            <button
              type="button"
              onClick={() => setViewing(i)}
              aria-label={`${COPY.photoOf(i + 1, photos.length)}${photo.alt ? `: ${photo.alt}` : ""}`}
              className="press relative block h-[150px] w-[112px] cursor-zoom-in overflow-hidden rounded-[12px] bg-sand"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- R2 images, sized by the strip */}
              <img src={photo.url} alt="" loading="lazy" className="size-full object-cover" />
              {photo.alt && (
                <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 rounded-[5px] bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white">
                  {ALT_BADGE}
                </span>
              )}
            </button>
          </li>
        ))}
        {canAdd && (
          <li className="snap-start">
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="press flex h-[150px] w-[112px] flex-col items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-rule-strong text-ui text-pencil hover:bg-sand hover:text-ink"
            >
              <IconPhotoPlus size={24} stroke={1.5} aria-hidden="true" />
              {COPY.add}
            </button>
          </li>
        )}
      </ul>
      {own && (
        <input
          ref={fileInput}
          type="file"
          accept={IMAGE_UPLOAD_TYPES.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={pick}
        />
      )}

      {current && viewing !== null && (
        <ImageViewer
          src={current.url}
          alt={current.alt}
          open
          onOpenChange={(o) => !o && setViewing(null)}
          count={photos.length}
          index={viewing}
          onNavigate={setViewing}
          counterLabel={COPY.photoOf(viewing + 1, photos.length)}
          actions={
            own ? null : (
              <button
                type="button"
                onClick={() => {
                  setReporting(current);
                  setViewing(null);
                }}
                className="inline-flex h-11 items-center gap-1.5 rounded-pill bg-white/10 px-4 text-ui text-white hover:bg-white/20"
              >
                <IconFlag size={18} aria-hidden="true" />
                {COPY.report}
              </button>
            )
          }
        />
      )}

      {own && (
        <AddPhotoSheet
          // A new file starts a fresh form.
          key={adding ? `${adding.name}:${adding.size}:${adding.lastModified}` : "none"}
          file={adding}
          onClose={() => setAdding(null)}
          onAdded={(next) => {
            setPhotos(next);
            setAdding(null);
          }}
        />
      )}
      {own && <EditPhotosSheet open={editing} onOpenChange={setEditing} photos={photos} onChange={setPhotos} />}
      {!own && <ReportPhotoSheet key={reporting?.id ?? "none"} photo={reporting} onClose={() => setReporting(null)} />}
    </section>
  );
}

async function readError(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function AddPhotoSheet({
  file,
  onClose,
  onAdded,
}: {
  file: File | null;
  onClose: () => void;
  onAdded: (photos: ProfilePhoto[]) => void;
}) {
  const [alt, setAlt] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const preview = React.useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  React.useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const send = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    if (alt.trim()) form.append("alt", alt.trim());
    try {
      const res = await fetch("/api/me/photos", { method: "POST", body: form });
      const body = await readError(res);
      if (!res.ok) {
        // A refusal names the rule broken (packages/shared/src/profile-photos.ts).
        setError(
          body?.code === "rejected" || body?.code === "limit"
            ? String(body.error)
            : uploadFailureMessage(res.status, body, "photo"),
        );
        return;
      }
      onAdded((body?.photos as ProfilePhoto[]) ?? []);
    } catch {
      setError(uploadFailureMessage(0, null, "photo"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={!!file} onOpenChange={(o) => !o && !busy && onClose()}>
      <SheetContent title={COPY.add} description={PROFILE_PHOTO_POLICY.allowed}>
        <div className="flex flex-col gap-3 overflow-y-auto px-gutter pb-2 sm:px-6 sm:pb-6">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview
            <img src={preview} alt="" className="mx-auto h-[220px] w-[165px] rounded-[12px] object-cover" />
          )}
          <p className="text-ui-sm text-pencil">{PROFILE_PHOTO_POLICY.refused}</p>
          <label className="flex flex-col gap-1.5 text-ui font-medium" htmlFor="photo-alt">
            {COPY.altLabel}
            <Textarea
              id="photo-alt"
              value={alt}
              maxLength={MAX_ALT_TEXT_LENGTH}
              onChange={(e) => setAlt(e.target.value)}
              placeholder={COPY.altHint}
              rows={3}
            />
          </label>
          {error && (
            <p role="alert" className="rounded-field border border-coral/60 bg-coral-tint px-3 py-2.5 text-ui text-ink">
              {error}
            </p>
          )}
          <Button onClick={send} loading={busy} block>
            {busy ? COPY.uploading : COPY.add}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function EditPhotosSheet({
  open,
  onOpenChange,
  photos,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  photos: ProfilePhoto[];
  onChange: (photos: ProfilePhoto[]) => void;
}) {
  const [altFor, setAltFor] = React.useState<ProfilePhoto | null>(null);
  const [altText, setAltText] = React.useState("");
  const [deleting, setDeleting] = React.useState<ProfilePhoto | null>(null);
  const [busy, setBusy] = React.useState(false);

  const call = async (url: string, init: RequestInit, fallback: string): Promise<ProfilePhoto[] | null> => {
    setBusy(true);
    try {
      const res = await fetch(url, init);
      const body = await readError(res);
      if (!res.ok) {
        toast({ title: (body?.error as string) || fallback, variant: "destructive" });
        return null;
      }
      return (body?.photos as ProfilePhoto[] | undefined) ?? null;
    } catch {
      toast({ title: fallback, variant: "destructive" });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const move = async (id: string, step: -1 | 1) => {
    const ids = movePhoto(photos.map((p) => p.id), id, step);
    const before = photos;
    onChange(ids.map((x) => photos.find((p) => p.id === x)!));
    const next = await call(
      "/api/me/photos/order",
      { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) },
      "Couldn't reorder your photos. Try again.",
    );
    onChange(next ?? before);
  };

  const saveAlt = async () => {
    if (!altFor) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/me/photos/${altFor.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alt: altText.trim() || null }),
      });
      const body = await readError(res);
      if (!res.ok) {
        toast({ title: (body?.error as string) || "Couldn't save the alt text. Try again.", variant: "destructive" });
        return;
      }
      onChange(photos.map((p) => (p.id === altFor.id ? { ...p, alt: altText.trim() || null } : p)));
      setAltFor(null);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    const next = await call(`/api/me/photos/${deleting.id}`, { method: "DELETE" }, "Couldn't delete the photo. Try again.");
    if (next) onChange(next);
    setDeleting(null);
  };

  return (
    <>
      <Sheet open={open && !altFor && !deleting} onOpenChange={onOpenChange}>
        <SheetContent title={COPY.edit}>
          <ul className="flex flex-col gap-2 overflow-y-auto px-gutter pb-2 sm:px-6 sm:pb-6">
            {photos.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 rounded-card border border-rule bg-paper p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- R2 thumbnail */}
                <img src={p.url} alt="" className="h-[72px] w-[54px] shrink-0 rounded-[10px] object-cover" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-ui font-medium">{COPY.photoOf(i + 1, photos.length)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAltFor(p);
                      setAltText(p.alt ?? "");
                    }}
                    className="truncate text-left text-ui-sm text-coral-ink hover:underline"
                  >
                    {p.alt ? `${COPY.editAlt}: ${p.alt}` : COPY.addAlt}
                  </button>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label={COPY.moveEarlier} disabled={busy || i === 0} onClick={() => move(p.id, -1)}>
                  <IconArrowUp aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={COPY.moveLater}
                  disabled={busy || i === photos.length - 1}
                  onClick={() => move(p.id, 1)}
                >
                  <IconArrowDown aria-hidden="true" />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={COPY.delete} disabled={busy} onClick={() => setDeleting(p)}>
                  <IconTrash aria-hidden="true" className="text-destructive" />
                </Button>
              </li>
            ))}
            {photos.length === 0 && <li className="py-6 text-center text-ui text-pencil">{COPY.empty}</li>}
          </ul>
        </SheetContent>
      </Sheet>

      <Sheet open={!!altFor} onOpenChange={(o) => !o && setAltFor(null)}>
        <SheetContent title={altFor?.alt ? COPY.editAlt : COPY.addAlt} description={COPY.altHint}>
          <div className="flex flex-col gap-3 px-gutter pb-2 sm:px-6 sm:pb-6">
            <Textarea
              aria-label={COPY.altLabel}
              value={altText}
              maxLength={MAX_ALT_TEXT_LENGTH}
              onChange={(e) => setAltText(e.target.value)}
              rows={4}
            />
            <Button onClick={saveAlt} loading={busy} block>
              Save
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={COPY.deleteConfirm}
        description={COPY.deleteBody}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={remove}
        isLoading={busy}
      />
    </>
  );
}

function ReportPhotoSheet({ photo, onClose }: { photo: ProfilePhoto | null; onClose: () => void }) {
  const [reason, setReason] = React.useState<string | null>(null);
  const [details, setDetails] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const send = async () => {
    if (!photo || !reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "photo", targetId: photo.id, reason, details: details.trim() || undefined }),
      });
      const body = await readError(res);
      if (!res.ok) {
        setError((body?.error as string) || "Couldn't send the report. Try again.");
        return;
      }
      toast({ title: COPY.reported });
      onClose();
    } catch {
      setError("Couldn't send the report. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={!!photo} onOpenChange={(o) => !o && !busy && onClose()}>
      <SheetContent title={COPY.report}>
        <div className="flex flex-col gap-2 overflow-y-auto px-gutter pb-2 sm:px-6 sm:pb-6">
          <div role="radiogroup" aria-label="Reason" className="flex flex-col gap-1">
            {PROFILE_PHOTO_REPORT_REASONS.map((r) => (
              <label
                key={r.value}
                className={cn(
                  "flex min-h-tap cursor-pointer items-center gap-3 rounded-field px-3 text-ui-lg hover:bg-sand",
                  reason === r.value && "bg-coral-tint",
                )}
              >
                <input
                  type="radio"
                  name="photo-report-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                  className="accent-[rgb(var(--coral-ink))]"
                />
                {r.label}
              </label>
            ))}
          </div>
          <Textarea
            aria-label="More detail (optional)"
            placeholder="More detail (optional)"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            rows={3}
          />
          {error && (
            <p role="alert" className="text-ui text-destructive">
              {error}
            </p>
          )}
          <Button onClick={send} loading={busy} disabled={!reason} block>
            Send report
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
