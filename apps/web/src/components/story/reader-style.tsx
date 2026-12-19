"use client";

import { createContext, useContext, useState } from "react";
import { IconCheck, IconPalette } from "@tabler/icons-react";

import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { sendJson } from "@/lib/send-json";
import {
  READER_FONTS,
  READER_FONT_LABELS,
  READER_STYLE_COPY,
  READER_THEMES,
  READER_THEME_LABELS,
  type ReaderFont,
  type ReaderStyle,
} from "@ostracon/shared/reader-style";

type Value = { style: ReaderStyle; allowed: boolean; change: (next: Partial<ReaderStyle>) => void };
const ReaderStyleContext = createContext<Value | null>(null);

/**
 * The chapter page on its reader theme and font (Ostracon+, G.1): the
 * data attributes swap the colour tokens and the reading font for everything
 * inside (globals.css). The server says what to start with, and gives anyone
 * without Ostracon+ the default.
 */
export function ReaderSurface({
  initial,
  allowed,
  children,
}: {
  initial: ReaderStyle;
  allowed: boolean;
  children: React.ReactNode;
}) {
  const [style, setStyle] = useState(initial);

  const change = async (next: Partial<ReaderStyle>) => {
    const before = style;
    setStyle({ ...style, ...next });
    const res = await sendJson("PUT", "/api/me/reader-style", next);
    if (res.ok) return;
    setStyle(before);
    toast({ title: res.code === "plus_required" ? res.error : READER_STYLE_COPY.failed, variant: "destructive" });
  };

  const themed = style.theme !== "paper";
  return (
    <ReaderStyleContext.Provider value={{ style, allowed, change }}>
      <div
        data-reader-theme={style.theme}
        data-reader-font={style.font}
        className={cn(
          "text-ink",
          // The theme's own page, out to the edges of the column.
          themed && "-mx-gutter min-h-[80dvh] bg-paper px-gutter md:-mx-6 md:px-6 lg:rounded-card-lg",
        )}
      >
        {children}
      </div>
    </ReaderStyleContext.Provider>
  );
}

const FONT_FAMILY: Record<ReaderFont, string> = {
  newsreader: "var(--font-newsreader)",
  literata: "var(--font-literata)",
  geist: "var(--font-geist)",
};

/** The palette button in the reader's header, for supporters only. */
export function ReaderStyleButton() {
  const ctx = useContext(ReaderStyleContext);
  if (!ctx?.allowed) return null;
  const { style, change } = ctx;
  const optionClass = (on: boolean) =>
    cn(
      "press flex min-h-14 items-center justify-between gap-2 rounded-field border px-3.5 text-left text-ui-lg text-ink",
      on ? "border-ink" : "border-rule-strong",
    );
  return (
    <Sheet>
      <SheetTrigger
        aria-label={READER_STYLE_COPY.title}
        className="press grid size-11 place-items-center rounded-full text-ink hover:bg-sand"
      >
        <IconPalette size={20} aria-hidden="true" />
      </SheetTrigger>
      <SheetContent title={READER_STYLE_COPY.title}>
        <div className="flex flex-col gap-5">
          <div role="group" aria-label={READER_STYLE_COPY.theme} className="flex flex-col gap-2">
            <span className="text-label uppercase text-pencil">{READER_STYLE_COPY.theme}</span>
            <div className="grid grid-cols-2 gap-2">
              {READER_THEMES.map((theme) => (
                <button
                  key={theme}
                  type="button"
                  aria-pressed={style.theme === theme}
                  data-reader-theme={theme}
                  onClick={() => change({ theme })}
                  className={cn(optionClass(style.theme === theme), "bg-paper")}
                >
                  {READER_THEME_LABELS[theme]}
                  {style.theme === theme && <IconCheck size={18} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-label={READER_STYLE_COPY.font} className="flex flex-col gap-2">
            <span className="text-label uppercase text-pencil">{READER_STYLE_COPY.font}</span>
            {READER_FONTS.map((font) => (
              <button
                key={font}
                type="button"
                aria-pressed={style.font === font}
                onClick={() => change({ font })}
                className={optionClass(style.font === font)}
                style={{ fontFamily: FONT_FAMILY[font] }}
              >
                {READER_FONT_LABELS[font]}
                {style.font === font && <IconCheck size={18} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
