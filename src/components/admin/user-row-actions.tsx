"use client";

import { useTransition, useState, useEffect, useRef } from "react";
import { IconDotsVertical } from "@tabler/icons-react";
import { setUserRole, setAccountStatus } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";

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
    return <span className="text-xs opacity-50 px-2">you</span>;
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="p-2 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
        aria-label="Actions"
        disabled={pending}
      >
        <IconDotsVertical size={16} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 z-20 w-52 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg shadow-lg overflow-hidden">
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide opacity-50">
            Status
          </div>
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
            tone="amber"
          >
            Suspend
          </MenuItem>
          <MenuItem
            onClick={() => handleStatus("banned")}
            active={currentStatus === "banned"}
            tone="rose"
          >
            Ban
          </MenuItem>

          {isAdmin && (
            <>
              <div className="border-t border-neutral-200 dark:border-neutral-800" />
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide opacity-50">
                Role
              </div>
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
  tone?: "amber" | "rose";
}) {
  const toneClass =
    tone === "amber"
      ? "text-amber-600 dark:text-amber-400"
      : tone === "rose"
        ? "text-rose-600 dark:text-rose-400"
        : "";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`w-full text-left px-3 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 disabled:pointer-events-none ${toneClass} ${
        active ? "font-bold" : ""
      }`}
    >
      {children} {active && <span className="opacity-50 text-xs">· current</span>}
    </button>
  );
}
