"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CreateCommunityForm } from "./create-community-form";
import { IconPlus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";

export function CreateCommunityModal() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <IconPlus aria-hidden="true" />
          Start a community
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[525px] max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Start a community</DialogTitle>
          <DialogDescription>
            Create a new community for people to connect and share interests.
          </DialogDescription>
        </DialogHeader>
        <CreateCommunityForm onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
