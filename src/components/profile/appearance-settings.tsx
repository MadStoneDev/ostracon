"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { IconMoon, IconSun, IconSunMoon } from "@tabler/icons-react";

import { SegmentedControl } from "@/components/ui/segmented-control";

type ThemeChoice = "system" | "light" | "dark";

/**
 * Settings → Appearance: day (paper), night (lamplight), or follow the
 * device. Stored on this device by next-themes.
 */
export default function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  // The stored theme is only known in the browser: render "Automatic" on
  // the server and on the first client pass.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const value: ThemeChoice =
    mounted && (theme === "light" || theme === "dark") ? theme : "system";

  return (
    <section aria-labelledby="appearance-heading" className="flex flex-col gap-2">
      <h2 id="appearance-heading" className="mx-1 text-label uppercase text-pencil">
        Appearance
      </h2>
      <SegmentedControl<ThemeChoice>
        ariaLabel="Theme"
        value={value}
        onChange={setTheme}
        block
        options={[
          { value: "system", label: "Automatic", icon: <IconSunMoon size={18} aria-hidden="true" /> },
          { value: "light", label: "Day", icon: <IconSun size={18} aria-hidden="true" /> },
          { value: "dark", label: "Night", icon: <IconMoon size={18} aria-hidden="true" /> },
        ]}
      />
      <p className="mx-1 text-ui-xs text-pencil">Day is paper, night is lamplight. Automatic follows your device.</p>
    </section>
  );
}
