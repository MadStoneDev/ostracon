"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconDownload, IconTrash, IconAlertTriangle } from "@tabler/icons-react";
import { toast } from "@/hooks/use-toast";

export default function AccountDataControls({ username }: { username: string }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const handleExport = async () => {
    const res = await fetch("/api/account/export");
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast({
        title: data.error || "Failed to generate export",
        variant: "destructive",
      });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ostracon-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: confirmText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error || "Delete failed", variant: "destructive" });
        setDeleting(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      toast({ title: "Delete failed", variant: "destructive" });
      setDeleting(false);
    }
  };

  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold mb-4">Your data</h2>

      <div className="grid gap-3">
        <button
          type="button"
          onClick={handleExport}
          className="flex items-center gap-3 px-4 py-3 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:border-primary hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-all text-left"
        >
          <div className="p-2 rounded-md bg-primary/10 text-primary">
            <IconDownload size={18} />
          </div>
          <div className="flex-1">
            <div className="text-sm font-semibold">Download your data</div>
            <div className="text-xs opacity-60">
              Everything you&apos;ve posted, saved, or written, as a JSON file.
            </div>
          </div>
        </button>

        {!confirmOpen ? (
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg border border-rose-500/30 hover:border-rose-500 hover:bg-rose-500/5 transition-all text-left"
          >
            <div className="p-2 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <IconTrash size={18} />
            </div>
            <div className="flex-1">
              <div className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                Delete account
              </div>
              <div className="text-xs opacity-60">
                Permanent. Your posts and data will be removed.
              </div>
            </div>
          </button>
        ) : (
          <div className="p-4 rounded-lg border-2 border-rose-500/50 bg-rose-500/5 grid gap-3">
            <div className="flex items-start gap-2 text-rose-600 dark:text-rose-400">
              <IconAlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <div className="font-bold">This can&apos;t be undone.</div>
                <p className="opacity-80 mt-1">
                  Your posts, comments, reactions, and messages will be deleted.
                  Download your data first if you want a copy.
                </p>
              </div>
            </div>
            <label className="text-xs font-semibold opacity-70">
              Type <span className="font-mono text-rose-600 dark:text-rose-400">{username}</span> to confirm
            </label>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={username}
              className="w-full px-3 py-2 text-sm rounded-lg bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 focus:outline-none focus:border-rose-500"
              disabled={deleting}
              autoFocus
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  setConfirmText("");
                }}
                disabled={deleting}
                className="flex-1 px-3 py-2 text-sm font-semibold rounded-lg bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || confirmText !== username}
                className="flex-1 px-3 py-2 text-sm font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {deleting ? "Deleting…" : "Delete forever"}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
