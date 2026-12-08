"use client";

import { IconHeart, IconX } from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { CRISIS_RESOURCES } from "@/lib/messages/dm-safety-terms";

export type CrisisContext = keyof typeof CRISIS_RESOURCES.intros;

/**
 * Crisis resources (Lifeline 13 11 14, findahelpline.com, 000). Shown after a
 * message, post or comment with self-harm language, and from "Need help
 * now?" in the menu and settings. Styled like the Settings help card: a
 * coral-tint card, ink text (coral-ink doesn't hold contrast on the tint).
 * The text and links live in src/lib/messages/dm-safety-terms.ts.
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
  const intro = context === "message" && !sent ? null : CRISIS_RESOURCES.intros[context];

  return (
    <div role="status" className={cn("rounded-card-lg border border-coral/60 bg-coral-tint p-4 text-ui text-ink", className)}>
      <div className="flex items-start gap-3">
        <IconHeart size={22} className="mt-px shrink-0 text-ink" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-ui-lg font-semibold">{CRISIS_RESOURCES.heading}</p>
          {intro && <p className="mt-1 leading-relaxed">{intro}</p>}
          <ul className="mt-3 grid gap-2.5">
            {CRISIS_RESOURCES.links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  target={link.href.startsWith("http") ? "_blank" : undefined}
                  rel={link.href.startsWith("http") ? "noopener noreferrer" : undefined}
                  className="font-semibold text-ink underline decoration-ink/40 underline-offset-2 hover:decoration-ink"
                >
                  {link.label}
                </a>
                <span className="block text-ui-sm">{link.detail}</span>
              </li>
            ))}
          </ul>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss"
            className="press -m-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-ink/5"
          >
            <IconX size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
