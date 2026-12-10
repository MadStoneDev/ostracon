"use client";

import BottomNav from "@/components/ui/bottom-nav";
import { SideRail } from "@/components/ui/side-rail";
import { useAppUnreadCounts } from "@/hooks/use-unread-counts";

/**
 * The app's navigation: the desktop rail (from 1024px) and the phone bottom
 * nav (below it), sharing the page's live unread counts (the TopBar's bell
 * reads them too). The rail sits in the shell's first grid column; the
 * bottom nav is fixed.
 */
export default function AppNav({ version }: { version: string }) {
  const counts = useAppUnreadCounts();
  return (
    <>
      <SideRail counts={counts} version={version} className="hidden lg:flex" />
      <BottomNav counts={counts} desktopRail />
    </>
  );
}
