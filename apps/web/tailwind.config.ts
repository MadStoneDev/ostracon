import type { Config } from "tailwindcss";
import { fontFamily } from "tailwindcss/defaultTheme";

/** A token from globals.css (RGB channels), with Tailwind's alpha modifier. */
const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    screens: {
      xs: "480px",
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px",
    },
    extend: {
      fontFamily: {
        // Geist for the interface, Newsreader for reading, headings and
        // display numbers (src/app/fonts.ts).
        sans: ["var(--font-geist)", ...fontFamily.sans],
        serif: ["var(--font-newsreader)", "Georgia", ...fontFamily.serif],
        reading: ["var(--font-newsreader)", "Georgia", ...fontFamily.serif],
        // Legacy name, still used by screens not yet restyled (E.2–E.5).
        accent: ["var(--font-newsreader)", "Georgia", ...fontFamily.serif],
      },

      // Type scale (DESIGN.md "Type"). Interface sizes are Geist, reading
      // and display sizes are Newsreader: pair with font-sans / font-reading.
      fontSize: {
        label: ["0.75rem", { lineHeight: "1rem", letterSpacing: "0.07em", fontWeight: "600" }],
        "ui-xs": ["0.75rem", { lineHeight: "1rem" }],
        "ui-sm": ["0.8125rem", { lineHeight: "1.125rem" }],
        ui: ["0.875rem", { lineHeight: "1.25rem" }],
        "ui-lg": ["0.9375rem", { lineHeight: "1.375rem" }],
        "body-sm": ["1.125rem", { lineHeight: "1.55" }],
        body: ["1.1875rem", { lineHeight: "1.6" }],
        "body-lg": ["1.25rem", { lineHeight: "1.65" }],
        title: ["1.25rem", { lineHeight: "1.3", letterSpacing: "-0.005em" }],
        h2: ["1.375rem", { lineHeight: "1.25", letterSpacing: "-0.01em" }],
        h1: ["1.6875rem", { lineHeight: "1.15", letterSpacing: "-0.015em" }],
        display: ["2.75rem", { lineHeight: "1.1", letterSpacing: "-0.015em" }],
        hero: ["4.75rem", { lineHeight: "1.02", letterSpacing: "-0.025em" }],
      },

      colors: {
        // Design tokens: day (paper) and night (lamplight), see globals.css.
        paper: token("paper"),
        sheet: token("sheet"),
        sand: token("sand"),
        rule: { DEFAULT: token("rule"), strong: token("rule-strong") },
        ink: token("ink"),
        pencil: token("pencil"),
        coral: {
          DEFAULT: token("coral"),
          tint: token("coral-tint"),
          ink: token("coral-ink"),
        },
        "on-coral": token("on-coral"),
        // Admin queue "due soon" (12h); overdue (20h) uses coral-ink.
        amber: { ink: token("amber-ink"), tint: token("amber-tint") },
        // Good news in words: "@name is available" (Setup).
        moss: { ink: token("moss-ink") },

        // Legacy palette, kept (nudged onto the new tones) for screens that
        // are restyled in E.2–E.5. New code uses the tokens above.
        light: "#FDFCFA",
        dark: "#1F1D1B",
        primary: {
          DEFAULT: "#F29A8D",
          foreground: token("primary-foreground"),
        },
        secondary: {
          DEFAULT: "#FCE3DE",
          foreground: token("secondary-foreground"),
        },
        nsfw: "#EA0A84",

        background: token("background"),
        foreground: token("foreground"),
        card: { DEFAULT: token("card"), foreground: token("card-foreground") },
        popover: { DEFAULT: token("popover"), foreground: token("popover-foreground") },
        muted: { DEFAULT: token("muted"), foreground: token("muted-foreground") },
        accent: { DEFAULT: token("accent"), foreground: token("accent-foreground") },
        destructive: {
          DEFAULT: token("destructive"),
          foreground: token("destructive-foreground"),
        },
        border: token("border"),
        input: token("input"),
        ring: token("ring"),
      },

      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        card: "1rem", // 16px
        "card-lg": "1.125rem", // 18px
        field: "0.75rem", // inputs, 12px
        "field-lg": "0.875rem", // 14px
        cover: "0.75rem", // story covers
        tile: "0.875rem", // community avatars
        pill: "999px", // buttons and chips
      },

      boxShadow: {
        raised: "0 8px 24px -18px rgb(var(--shadow) / 0.22)",
        lifted: "0 10px 30px -12px rgb(var(--shadow) / 0.18)",
        pressed: "0 1px 2px rgb(var(--shadow) / 0.06)",
        pop: "0 16px 40px -18px rgb(var(--shadow) / 0.35)",
        write: "0 8px 20px -10px rgb(180 71 58 / 0.6)",
      },

      spacing: {
        gutter: "1.125rem", // phone screen padding (16–22px)
        stack: "0.8125rem", // space between cards (12–14px)
        tap: "2.75rem", // minimum touch target, 44px
      },
      minHeight: { tap: "2.75rem" },
      minWidth: { tap: "2.75rem" },

      maxWidth: {
        column: "40rem", // desktop reading column, ~640px
      },

      transitionDuration: {
        160: "160ms",
        240: "240ms",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.22, 0.61, 0.36, 1)",
      },
      animation: {
        "fade-in": "ost-fade-in 200ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
        "fade-out": "ost-fade-out 160ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
        "sheet-in": "ost-sheet-in 240ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
        "sheet-out": "ost-sheet-out 200ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
        "drawer-in": "ost-drawer-in 240ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
        "drawer-out": "ost-drawer-out 200ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
        "pop-in": "ost-pop-in 180ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
        "pop-out": "ost-pop-out 160ms cubic-bezier(0.22, 0.61, 0.36, 1) both",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
};
export default config;
