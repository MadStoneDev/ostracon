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
    <section className="mt-8" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" className="mb-1 text-lg font-bold">
        Appearance
      </h2>
      <p className="mb-3 text-ui text-pencil">
        Day is paper, night is lamplight. Automatic follows your device.
      </p>
      <SegmentedControl<ThemeChoice>
        ariaLabel="Theme"
        value={value}
        onChange={setTheme}
        options={[
          { value: "system", label: "Automatic", icon: <IconSunMoon size={18} aria-hidden="true" /> },
          { value: "light", label: "Day", icon: <IconSun size={18} aria-hidden="true" /> },
          { value: "dark", label: "Night", icon: <IconMoon size={18} aria-hidden="true" /> },
        ]}
      />
    </section>
  );
}
