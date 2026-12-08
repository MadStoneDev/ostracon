import type { Metadata } from "next";

import LockedPanel from "@/components/locked-panel";
import { SystemPage } from "@/components/system/system-page";

export const metadata: Metadata = {
  title: "Locked | Ostracon",
};

/**
 * The PIN lock screen (System). No app navigation and no account names:
 * someone else holding the device learns nothing from it.
 */
export default function LockedScreen() {
  return (
    <SystemPage logo="inline" logoHref={null} footer={false}>
      <LockedPanel />
    </SystemPage>
  );
}
