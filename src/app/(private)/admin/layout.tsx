import { requireAdminContext } from "@/utils/admin";
import AdminSidebar from "@/components/admin/admin-sidebar";

export const metadata = {
  title: "Admin | Ostracon",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAdminContext();

  return (
    <div className="grid md:grid-cols-[220px_1fr] gap-4 md:gap-6 pb-[70px] min-h-[80vh] min-w-0">
      <AdminSidebar isAdmin={ctx.isAdmin} />
      <main className="min-w-0">{children}</main>
    </div>
  );
}
