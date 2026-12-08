"use client";

import { useTransition, useState, useEffect, useRef } from "react";
import { IconDotsVertical } from "@tabler/icons-react";
import { setUserRole, setAccountStatus } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface Props {
  userId: string;
  username: string;
  isSelf: boolean;
  isAdmin: boolean;
  currentStatus: string;
  currentRole: "admin" | "moderator" | "member";
}

export default function UserRowActions({
  userId,
  username,
  isSelf,
  isAdmin,
  currentStatus,
  currentRole,
}: Props) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const handleStatus = (status: "active" | "suspended" | "banned") => {
    const reason =
      status === "active" ? "" : prompt(`Reason for ${status}ing @${username}?`) ?? "";
    start(async () => {
      const res = await setAccountStatus(userId, status, reason);
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
      setOpen(false);
    });
  };

  const handleRole = (role: "admin" | "moderator" | "member") => {
    start(async () => {
      const res = await setUserRole(userId, role);
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
      setOpen(false);
    });
  };

  if (isSelf) {
    return <span className="px-2 text-ui-sm text-pencil">you</span>;
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="press grid size-11 place-items-center rounded-pill text-pencil hover:bg-sand hover:text-ink disabled:opacity-50"
        aria-label="Actions"
        aria-expanded={open}
        disabled={pending}
      >
        <IconDotsVertical size={20} stroke={1.5} aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-card border border-rule bg-sheet py-1 text-ink shadow-pop">
          <div className="px-4 pb-1 pt-2 text-label uppercase text-pencil">Status</div>
          <MenuItem
            onClick={() => handleStatus("active")}
            active={currentStatus === "active"}
            disabled={currentStatus === "active"}
          >
            Active
          </MenuItem>
          <MenuItem
            onClick={() => handleStatus("suspended")}
            active={currentStatus === "suspended"}
            tone="due"
          >
            Suspend
          </MenuItem>
          <MenuItem
            onClick={() => handleStatus("banned")}
            active={currentStatus === "banned"}
            tone="urgent"
          >
            Ban
          </MenuItem>

          {isAdmin && (
            <>
              <div className="my-1 border-t border-sand" />
              <div className="px-4 pb-1 pt-2 text-label uppercase text-pencil">Role</div>
              <MenuItem
                onClick={() => handleRole("member")}
                active={currentRole === "member"}
              >
                Member
              </MenuItem>
              <MenuItem
                onClick={() => handleRole("moderator")}
                active={currentRole === "moderator"}
              >
                Moderator
              </MenuItem>
              <MenuItem
                onClick={() => handleRole("admin")}
                active={currentRole === "admin"}
              >
                Admin
              </MenuItem>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MenuItem({
  children,
  onClick,
  active,
  disabled,
  tone,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  tone?: "due" | "urgent";
}) {
  const toneClass = tone === "due" ? "text-amber-ink" : tone === "urgent" ? "text-coral-ink" : "text-ink";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex min-h-tap w-full items-center gap-1.5 px-4 text-left text-ui transition-colors duration-160 ease-out hover:bg-paper/70 disabled:pointer-events-none disabled:opacity-50",
        toneClass,
        active && "font-semibold",
      )}
    >
      {children} {active && <span className="text-ui-xs font-normal text-pencil">· current</span>}
    </button>
  );
}
