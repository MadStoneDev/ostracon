import type { Api } from "./http";
import type { MuteDuration, MutedWord } from "@ostracon/shared/muted-words";

/**
 * Muted words through the server (api.md › Muted words): the same list as
 * the website's Settings › Muted words. The server and database do the
 * hiding (feeds, Hot, search, notifications).
 */
export const mutedWordsApi = {
  list: (api: Api) => api.get<{ words: MutedWord[] }>("/api/muted-words").then((r) => r.words),
  add: (api: Api, phrase: string, duration: MuteDuration) =>
    api.post<{ word: MutedWord }>("/api/muted-words", { phrase, duration }).then((r) => r.word),
  remove: (api: Api, id: string) => api.del<Record<string, never>>(`/api/muted-words/${encodeURIComponent(id)}`),
};
