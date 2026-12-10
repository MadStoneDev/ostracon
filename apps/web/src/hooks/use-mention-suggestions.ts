"use client";

import { useEffect, useState } from "react";
import { isMentionQuery } from "@ostracon/shared/mentions";

/**
 * People to suggest for an @-query (GET /api/mentions?q=), a moment after
 * typing stops. null: no query, no suggestions. Answers are remembered for
 * the page's life, so backspacing doesn't ask again.
 */

export type MentionPerson = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

const answers = new Map<string, MentionPerson[]>();

export function useMentionSuggestions(query: string | null): MentionPerson[] {
  const key = query !== null && isMentionQuery(query) ? query.toLowerCase() : null;
  const [fetched, setFetched] = useState<{ key: string; people: MentionPerson[] } | null>(null);

  useEffect(() => {
    if (key === null || answers.has(key)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/mentions?q=${encodeURIComponent(key)}`, { signal: controller.signal, credentials: "same-origin" })
        .then((res) => (res.ok ? res.json() : { people: [] }))
        .then((body: { people?: MentionPerson[] }) => {
          const people = Array.isArray(body.people) ? body.people : [];
          answers.set(key, people);
          setFetched({ key, people });
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  if (key === null) return [];
  return answers.get(key) ?? (fetched?.key === key ? fetched.people : []);
}
