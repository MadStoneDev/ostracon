import { redirect } from "next/navigation";

import { requireAdminContext } from "@/utils/admin";
import DesignShowcase from "@/components/admin/design-showcase";

export const metadata = {
  title: "Design system | Admin | Ostracon",
  robots: { index: false, follow: false },
};

/** Every ui component in both themes, for checking the design system. Admins only. */
export default async function AdminDesignPage() {
  const ctx = await requireAdminContext();
  if (!ctx.isAdmin) redirect("/admin");
  return <DesignShowcase />;
}
