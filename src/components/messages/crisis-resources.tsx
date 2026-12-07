"use client";

import { IconHeartHandshake, IconX } from "@tabler/icons-react";
import { CRISIS_RESOURCES } from "@/lib/messages/dm-safety-terms";

/**
 * Shown to the sender after a message with self-harm language. The text and
 * links live in src/lib/messages/dm-safety-terms.ts.
 */
export default function CrisisResources({
  onDismiss,
  sent = true,
}: {
  onDismiss: () => void;
  /** False when the message itself was blocked for another reason. */
  sent?: boolean;
}) {
  return (
    <div
      role="status"
      className="mx-2 mb-2 p-4 rounded-xl border border-sky-500/30 bg-sky-500/5 text-sm"
    >
      <div className="flex items-start gap-3">
        <IconHeartHandshake
          size={22}
          className="flex-shrink-0 text-sky-600 dark:text-sky-400"
        />
        <div className="flex-1 min-w-0">
          <p className="font-semibold">{CRISIS_RESOURCES.heading}</p>
          {sent && <p className="mt-1 opacity-80">{CRISIS_RESOURCES.intro}</p>}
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
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="p-1 rounded-full hover:bg-sky-500/10"
        >
          <IconX size={16} />
        </button>
      </div>
    </div>
  );
}
