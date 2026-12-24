import type { AppealDecision, AppealDetail, AppealType } from "@ostracon/shared/appeals";
import type { SeriesThread, ThreadSummary } from "@ostracon/shared/series";
import type { Api } from "./http";

/** Appeals (docs/api.md › Appeals, F.28): open to suspended and banned accounts. */
export const appealsApi = {
  list: (api: Api) => api.get<{ accountStatus: string | null; decisions: AppealDecision[] }>("/api/appeals"),
  get: (api: Api, type: AppealType, id: string) => api.get<AppealDetail>(`/api/appeals/${type}/${id}`),
  submit: (api: Api, type: AppealType, id: string, reason: string) => api.post<{ appealed: true }>(`/api/appeals/${type}/${id}`, { reason }),
};

/** A profile's quick thread (docs/api.md › Threads, F.28). */
export const threadsApi = {
  /** Your threads for Write's "Add to a thread", newest first (F.39). */
  mine: (api: Api) => api.get<{ threads: ThreadSummary[] }>("/api/me/threads"),
  get: (api: Api, authorId: string, slug: string) => api.get<SeriesThread>(`/api/users/${authorId}/series/${encodeURIComponent(slug)}`),
  follow: (api: Api, authorId: string, slug: string, on: boolean) =>
    on
      ? api.put<{ following: boolean }>(`/api/users/${authorId}/series/${encodeURIComponent(slug)}/follow`)
      : api.del<{ following: boolean }>(`/api/users/${authorId}/series/${encodeURIComponent(slug)}/follow`),
};
