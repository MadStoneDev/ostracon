"use client";

import Link from "next/link";
import { User } from "@supabase/supabase-js";
import { IconShieldCheck, IconSettings } from "@tabler/icons-react";
import { useModerationPermissions } from "@/hooks/use-moderation-permissions";
import { Button } from "@/components/ui/button";

interface ModerationLinkProps {
  user: User;
  className?: string;
  showAdminLink?: boolean;
}

export default function ModerationLink({
  user,
  className = "",
  showAdminLink = true,
}: ModerationLinkProps) {
  const { permissions, isLoading } = useModerationPermissions(user);

  if (isLoading || !permissions.canModerate) {
    return null;
  }

  return (
    <div className={`flex gap-2 ${className}`}>
      {permissions.canModerate && (
        <Button asChild variant="secondary" className="px-4 text-ui">
          <Link href="/admin">
            <IconShieldCheck className="w-4 h-4" stroke={1.5} aria-hidden="true" />
            Moderation
          </Link>
        </Button>
      )}

      {permissions.canManageUsers && showAdminLink && (
        <Button asChild variant="secondary" className="px-4 text-ui">
          <Link href="/admin/users">
            <IconSettings className="w-4 h-4" stroke={1.5} aria-hidden="true" />
            Admin
          </Link>
        </Button>
      )}
    </div>
  );
}
