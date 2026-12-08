import { requireAdminContext } from "@/utils/admin";
import AdminSidebar from "@/components/admin/admin-sidebar";

export const metadata = {
  title: "Admin | Ostracon",
  robots: { index: false, follow: false },
};

/**
 * The admin frame, inside the app shell. Phone: a sticky row of section
 * chips under the top bar, then the page. From 1280px the admin takes the
 * side column's room (data-wide-main) and its sections become a rail beside
 * the page, next to the app's own rail.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAdminContext();

  return (
    <div
      data-wide-main
      className="flex min-h-[80vh] min-w-0 flex-col gap-4 xl:grid xl:grid-cols-[200px_minmax(0,1fr)] xl:items-start xl:gap-8"
    >
      <AdminSidebar isAdmin={ctx.isAdmin} />
      <div className="flex min-w-0 flex-col">{children}</div>
    </div>
  );
}
