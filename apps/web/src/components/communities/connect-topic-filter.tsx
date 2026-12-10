"use client";

import Link from "next/link";
import { useState } from "react";
import { IconCheck, IconChevronDown } from "@tabler/icons-react";

import {
  ALL_TOPICS_LABEL,
  COMMUNITY_CATEGORIES,
  COMMUNITY_CATEGORY_LABELS,
  connectHref,
  topicLabel,
  type ConnectTopic,
} from "@ostracon/shared/community-rules";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * Discover's one filter: a button saying the topic ("All topics") that opens
 * a sheet of the categories. Each choice is a link, so it's in the URL.
 */
export default function ConnectTopicFilter({ topic, query }: { topic: ConnectTopic; query: string }) {
  const [open, setOpen] = useState(false);
  const choices: { value: ConnectTopic; label: string }[] = [
    { value: null, label: ALL_TOPICS_LABEL },
    ...COMMUNITY_CATEGORIES.map((c) => ({ value: c, label: COMMUNITY_CATEGORY_LABELS[c] })),
  ];
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        className={cn(
          "press inline-flex h-9 items-center gap-1.5 self-start rounded-pill border px-3.5 text-ui font-medium transition-colors duration-160 ease-out",
          topic ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink hover:bg-sand",
        )}
        aria-label={`Topic: ${topicLabel(topic)}. Change topic`}
      >
        {topicLabel(topic)}
        <IconChevronDown size={16} aria-hidden="true" />
      </SheetTrigger>
      <SheetContent title="Topics">
        <ul className="flex flex-col px-gutter pb-3 sm:px-6 sm:pb-6">
          {choices.map((c) => {
            const on = c.value === topic;
            return (
              <li key={c.label}>
                <Link
                  href={connectHref("discover", c.value, query)}
                  onClick={() => setOpen(false)}
                  aria-current={on ? "true" : undefined}
                  className={cn(
                    "flex min-h-tap items-center justify-between gap-3 rounded-field px-3 text-ui-lg hover:bg-sand",
                    on && "font-semibold",
                  )}
                >
                  {c.label}
                  {on && <IconCheck size={18} className="text-coral-ink" aria-hidden="true" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
