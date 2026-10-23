"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconShieldHalf,
  IconFlag3,
  IconUsers,
  IconBuildingCommunity,
  IconScale,
  IconHistory,
  IconLayoutDashboard,
  IconAlertTriangle,
} from "@tabler/icons-react";

interface Props {
  isAdmin: boolean;
}

type Item = {
  href: string;
  label: string;
  icon: React.ReactNode;
  adminOnly?: boolean;
};

const ITEMS: Item[] = [
  { href: "/admin", label: "Overview", icon: <IconLayoutDashboard size={16} /> },
  { href: "/admin/reports", label: "Reports", icon: <IconFlag3 size={16} /> },
  { href: "/admin/users", label: "Users", icon: <IconUsers size={16} /> },
  { href: "/admin/communities", label: "Communities", icon: <IconBuildingCommunity size={16} /> },
  { href: "/admin/warnings", label: "Age warnings", icon: <IconAlertTriangle size={16} /> },
  { href: "/admin/appeals", label: "Appeals", icon: <IconScale size={16} /> },
  { href: "/admin/audit", label: "Audit log", icon: <IconHistory size={16} /> },
];

export default function AdminSidebar({ isAdmin }: Props) {
  const pathname = usePathname();

  return (
    <aside className="md:sticky md:top-4 h-fit">
      <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 rounded-md bg-primary text-light">
            <IconShieldHalf size={16} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wide">
              {isAdmin ? "Admin" : "Moderator"}
            </div>
            <div className="text-[10px] opacity-60">Internal tools</div>
          </div>
        </div>

        <nav className="grid gap-0.5">
          {ITEMS.filter((i) => !i.adminOnly || isAdmin).map((item) => {
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-primary text-light"
                    : "hover:bg-neutral-200 dark:hover:bg-neutral-800 text-dark/80 dark:text-light/80"
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <Link
          href="/explore"
          className="mt-4 block text-center px-3 py-2 rounded-lg text-xs opacity-60 hover:opacity-100 transition-opacity"
        >
          ← Back to app
        </Link>
      </div>
    </aside>
  );
}
