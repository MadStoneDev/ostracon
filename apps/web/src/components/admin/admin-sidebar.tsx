"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconArrowLeft,
  IconShieldHalf,
  IconFlag3,
  IconUsers,
  IconBuildingCommunity,
  IconScale,
  IconHistory,
  IconLayoutDashboard,
  IconAlertTriangle,
  IconRosetteDiscountCheck,
  IconPalette,
  type Icon,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";

type Item = {
  href: string;
  label: string;
  icon: Icon;
  adminOnly?: boolean;
};

const ITEMS: Item[] = [
  { href: "/admin", label: "Overview", icon: IconLayoutDashboard },
  { href: "/admin/reports", label: "Queue", icon: IconFlag3 },
  { href: "/admin/users", label: "Users", icon: IconUsers },
  { href: "/admin/subscribers", label: "Ostracon+", icon: IconRosetteDiscountCheck },
  { href: "/admin/communities", label: "Communities", icon: IconBuildingCommunity },
  { href: "/admin/warnings", label: "Age warnings", icon: IconAlertTriangle },
  { href: "/admin/appeals", label: "Appeals", icon: IconScale },
  { href: "/admin/audit", label: "Audit log", icon: IconHistory },
  { href: "/admin/design", label: "Design system", icon: IconPalette, adminOnly: true },
];

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The admin's sections. Phone and tablet: one sticky, sideways-scrolling row
 * of 44px pills (reachable without leaving the page). From 1280px: a rail
 * beside the page, with the role and a way back to the app.
 */
export default function AdminSidebar({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => !i.adminOnly || isAdmin);

  return (
    <aside className="sticky top-16 z-20 lg:top-0 -mx-gutter min-w-0 bg-paper/95 px-gutter py-2 backdrop-blur supports-[backdrop-filter]:bg-paper/85 md:-mx-6 md:px-6 lg:mx-0 lg:px-0 xl:top-6 xl:bg-transparent xl:p-0 xl:backdrop-blur-none">
      <div className="mb-4 hidden items-center gap-2.5 px-2 xl:flex">
        <span className="flex size-9 items-center justify-center rounded-tile bg-coral text-on-coral" aria-hidden="true">
          <IconShieldHalf size={18} stroke={1.5} />
        </span>
        <span className="flex flex-col">
          <span className="text-label uppercase text-ink">{isAdmin ? "Admin" : "Moderator"}</span>
          <span className="text-ui-xs text-pencil">Staff tools</span>
        </span>
      </div>

      <nav aria-label="Admin sections">
        <ul className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] xl:mx-0 xl:flex-col xl:gap-0.5 xl:overflow-visible xl:p-0">
          {items.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <li key={item.href} className="shrink-0">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "press flex min-h-tap items-center gap-2 whitespace-nowrap rounded-pill px-3.5 text-ui font-medium transition-colors duration-160 ease-out xl:px-3",
                    active
                      ? "bg-ink text-paper xl:bg-sand xl:text-ink"
                      : "border border-rule-strong text-ink hover:bg-sand xl:border-transparent",
                  )}
                >
                  <Icon size={18} stroke={1.5} aria-hidden="true" className={cn(!active && "text-pencil")} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <Link
        href="/explore"
        className="press mt-4 hidden min-h-tap items-center gap-2 rounded-pill px-3 text-ui text-pencil hover:bg-sand hover:text-ink xl:flex"
      >
        <IconArrowLeft size={16} aria-hidden="true" />
        Back to the app
      </Link>
    </aside>
  );
}
