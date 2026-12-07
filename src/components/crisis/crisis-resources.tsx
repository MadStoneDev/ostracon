"use client";

import { IconHeartHandshake, IconX } from "@tabler/icons-react";
import { CRISIS_RESOURCES } from "@/lib/messages/dm-safety-terms";

export type CrisisContext = keyof typeof CRISIS_RESOURCES.intros;

/**
 * Crisis resources (Lifeline 13 11 14, findahelpline.com, 000). Shown after a
 * message, post or comment with self-harm language, and from "Need help
 * now?" in the menu and settings. The text and links live in
 * src/lib/messages/dm-safety-terms.ts.
 */
export default function CrisisResources({
  onDismiss,
  sent = true,
  context = "message",
  className = "mx-2 mb-2",
}: {
  /** Omit for no close button (e.g. inside a dialog with its own). */
  onDismiss?: () => void;
  /** Messages only: false when the message itself was blocked. */
  sent?: boolean;
  context?: CrisisContext;
  className?: string;
}) {
  const intro =
    context === "message" && !sent ? null : CRISIS_RESOURCES.intros[context];

  return (
    <div
      role="status"
      className={`p-4 rounded-xl border border-sky-500/30 bg-sky-500/5 text-sm ${className}`}
    >
      <div className="flex items-start gap-3">
        <IconHeartHandshake
          size={22}
          className="flex-shrink-0 text-sky-600 dark:text-sky-400"
        />
        <div className="flex-1 min-w-0">
          <p className="font-semibold">{CRISIS_RESOURCES.heading}</p>
          {intro && <p className="mt-1 opacity-80">{intro}</p>}
          <ul className="mt-3 grid gap-2">
            {CRISIS_RESOURCES.links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  target={link.href.startsWith("http") ? "_blank" : undefined}
                  rel={link.href.startsWith("http") ? "noopener noreferrer" : undefined}
                  className="font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                >
                  {link.label}
                </a>
                <span className="block text-xs opacity-70">{link.detail}</span>
              </li>
            ))}
          </ul>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss"
            className="p-1 rounded-full hover:bg-sky-500/10"
          >
            <IconX size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
