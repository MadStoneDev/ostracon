import React from "react";

import BottomNav from "@/components/ui/bottom-nav";
import { createClient } from "@/utils/supabase/server";

export default async function PoliciesLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="flex flex-grow flex-col bg-paper">
      <main
        className={`flex flex-grow flex-col px-gutter md:px-6 ${
          user ? "pb-[calc(6.5rem+env(safe-area-inset-bottom))]" : "pb-8"
        }`}
      >
        {children}
      </main>

      {user ? <BottomNav user={user} /> : null}
    </div>
  );
}
