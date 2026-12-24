import type { StoryStats } from "@ostracon/shared/story-stats";
import type { Api } from "./http";

/** Stories (api.md › Stories). */

export type Story = {
  id: string;
  authorId: string;
  title: string;
  blurb: string | null;
  coverUrl: string | null;
  /** The cover's alt text (F.23). */
  coverAlt?: string | null;
  status: "ongoing" | "complete" | "hiatus" | string;
  isNsfw: boolean;
  contentWarning: string | null;
  communityId: string | null;
  /** Null: fewer than 5 (publicCount in @ostracon/shared/story-stats). */
  reads: number | null;
  createdAt: string;
  updatedAt: string;
};

export type StoryListItem = Story & {
  chapterCount: number;
  /** The last chapter's "Allow reposts" (null: no chapters yet); a new chapter starts there (F.31). */
  lastChapterAllowsReposts?: boolean | null;
};

export type Chapter = {
  id: string;
  title: string | null;
  position: number;
  number: number | null;
  isDraft: boolean;
  publishedAt: string | null;
  /** When a scheduled chapter is due (yours only; publishedAt says the same). */
  scheduledFor?: string | null;
  isRemoved: boolean;
  /** Its community was deleted: only you, its writer, get it (G.2). */
  isArchived?: boolean;
  read: boolean;
  wordCount: number | null;
  minutesToRead: number | null;
};

export type Progress = { chapterId: string | null; position: number; readChapterIds: string[] };

export type StoryDetail = {
  story: Story;
  author: {
    id: string;
    username: string;
    displayName?: string | null;
    avatarUrl: string | null;
    /** Badges after the name (older servers leave them out). */
    verified?: boolean;
    supporter?: boolean;
    /** Their profile colour, while they're a supporter. */
    profileColour?: string | null;
  };
  community: { id: string; name: string; displayName?: string | null } | null;
  isOwner: boolean;
  following: boolean;
  /** Null: fewer than 5. */
  followerCount: number | null;
  chapters: Chapter[];
  progress: Progress;
  resume: { chapterId: string; number: number; position: number; started: boolean } | null;
};

export const storiesApi = {
  mine: (api: Api) => api.get<{ stories: StoryListItem[] }>("/api/stories"),
  byUser: (api: Api, userId: string) => api.get<{ stories: StoryListItem[] }>(`/api/stories?userId=${encodeURIComponent(userId)}`),
  get: (api: Api, id: string) => api.get<StoryDetail>(`/api/stories/${id}`),
  create: (api: Api, body: Record<string, unknown>) => api.post<{ id: string }>("/api/stories", body),
  /** PATCH /api/stories/:id: e.g. { coverUrl, coverAlt } (null clears). */
  update: (api: Api, id: string, body: Record<string, unknown>) => api.patch<Record<string, unknown>>(`/api/stories/${id}`, body),
  /** DELETE /api/stories/:id: the story and every chapter (F.27). */
  remove: (api: Api, id: string) => api.del<{ deleted: boolean }>(`/api/stories/${id}`),
  /** PUT /api/stories/:id/chapters/order: every chapter, drafts included, in the new order. */
  reorder: (api: Api, id: string, chapterIds: string[]) =>
    api.put<{ chapterIds: string[] }>(`/api/stories/${id}/chapters/order`, { chapterIds }),
  follow: (api: Api, id: string) => api.put<{ following: boolean }>(`/api/stories/${id}/follow`),
  unfollow: (api: Api, id: string) => api.del<{ following: boolean }>(`/api/stories/${id}/follow`),
  /** GET /api/stories/:id/stats: your own story's (Ostracon+). */
  stats: (api: Api, id: string) => api.get<StoryStats>(`/api/stories/${id}/stats`),
  progress: (api: Api, id: string) => api.get<Progress>(`/api/stories/${id}/progress`),
  saveProgress: (api: Api, id: string, chapterId: string, position: number, read = false) =>
    api.put<{ read: boolean }>(`/api/stories/${id}/progress`, { chapterId, position: Math.max(0, Math.min(1, position)), read }),
};
