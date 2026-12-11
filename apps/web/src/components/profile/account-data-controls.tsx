"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconDownload, IconTrash } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { SettingsLinkRow, SettingsSection } from "@/components/settings/settings-ui";
import { toast } from "@/hooks/use-toast";
import { DELETE_ACCOUNT, SETTINGS } from "@ostracon/shared/account-copy";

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
        // 409: communities still owned, named in the body.
        const owned = Array.isArray(data.communities) ? data.communities.filter((c: unknown) => typeof c === "string") : [];
        toast({
          title: data.error || DELETE_ACCOUNT.failed,
          description: owned.length ? owned.join(", ") : undefined,
          variant: "destructive",
        });
        setDeleting(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      toast({ title: DELETE_ACCOUNT.failed, variant: "destructive" });
      setDeleting(false);
    }
  };

  return (
    <SettingsSection title={SETTINGS.data}>
      <SettingsLinkRow
        label={SETTINGS.download}
        hint="Everything you've posted, saved or written, as a JSON file."
        icon={<IconDownload />}
        onClick={handleExport}
      />
      <SettingsLinkRow label={DELETE_ACCOUNT.row} danger icon={<IconTrash />} onClick={() => setConfirmOpen(true)} />

      <Sheet
        open={confirmOpen}
        onOpenChange={(open) => {
          if (deleting) return;
          setConfirmOpen(open);
          if (!open) setConfirmText("");
        }}
      >
        <SheetContent
          title={DELETE_ACCOUNT.title}
          description={`${DELETE_ACCOUNT.body(username)} ${DELETE_ACCOUNT.communities} Download your data first if you want a copy.`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={deleting}>
                {DELETE_ACCOUNT.cancel}
              </Button>
              <Button variant="danger" onClick={handleDelete} loading={deleting} disabled={confirmText !== username}>
                {DELETE_ACCOUNT.button}
              </Button>
            </>
          }
        >
          <Field htmlFor="delete-confirm" label={<>Type <span className="font-semibold">{username}</span> to confirm</>}>
            <Input
              id="delete-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={username}
              autoComplete="off"
              autoCapitalize="none"
              disabled={deleting}
            />
          </Field>
        </SheetContent>
      </Sheet>
    </SettingsSection>
  );
}
