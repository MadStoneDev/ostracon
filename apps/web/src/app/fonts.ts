import localFont from "next/font/local";
import { Literata, Newsreader } from "next/font/google";

/**
 * Ostracon's typefaces (docs/design/DESIGN.md "Type"), self-hosted by
 * next/font: no request leaves for Google at runtime.
 *
 * - Geist: all interface text. The variable font ships in this folder.
 * - Newsreader: headings, post bodies, story text and display numbers.
 *   Variable weight plus the optical-size axis (6–72), roman and italic.
 * - Literata: only the chapter reader's extra font (Ostracon+), so it isn't
 *   preloaded: a browser fetches it when something uses it.
 */
export const geist = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist",
  weight: "100 900",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

export const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-newsreader",
  display: "swap",
  fallback: ["Georgia", "serif"],
});

export const literata = Literata({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-literata",
  display: "swap",
  preload: false,
  fallback: ["Georgia", "serif"],
});

/** Class names for <html>: exposes --font-geist, --font-newsreader and --font-literata. */
export const fontVariables = `${geist.variable} ${newsreader.variable} ${literata.variable}`;
