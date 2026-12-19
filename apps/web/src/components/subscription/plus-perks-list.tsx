import Link from "next/link";
import { IconChevronRight } from "@tabler/icons-react";
import { SettingsSection } from "@/components/settings/settings-ui";
import { PLUS_PERKS } from "@ostracon/shared/plus-perks";

/** What a supporter has, and where each thing is (Settings › Ostracon+). */
export function PlusPerksList() {
  return (
    <SettingsSection title="Your perks">
      {PLUS_PERKS.map((perk) => {
        const text = (
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-ui-lg text-ink">{perk.title}</span>
            <span className="text-ui-sm text-pencil">{perk.where}</span>
          </span>
        );
        const row = "flex min-h-14 items-center gap-3 px-4 py-3";
        return perk.href ? (
          <Link key={perk.title} href={perk.href} className={`${row} transition-colors duration-160 ease-out hover:bg-paper/70`}>
            {text}
            <IconChevronRight size={18} className="shrink-0 text-pencil" aria-hidden="true" />
          </Link>
        ) : (
          <div key={perk.title} className={row}>
            {text}
          </div>
        );
      })}
    </SettingsSection>
  );
}
