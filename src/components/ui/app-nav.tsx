"use client";

import BottomNav from "@/components/ui/bottom-nav";
import { SideRail } from "@/components/ui/side-rail";
import { useUnreadCounts } from "@/hooks/use-unread-counts";

/**
 * The app's navigation: the desktop rail (from 1024px) and the phone bottom
 * nav (below it), sharing one set of live unread counts. The rail sits in
 * the shell's first grid column; the bottom nav is fixed.
 */
export default function AppNav({ userId }: { userId: string }) {
  const counts = useUnreadCounts(userId);
  return (
    <>
      <SideRail counts={counts} className="hidden lg:flex" />
      <BottomNav counts={counts} desktopRail />
    </>
  );
}
