import type { Collection, CollectionsList } from "@ostracon/shared/collections";
import type { ReaderStyle } from "@ostracon/shared/reader-style";
import type { SavedPage } from "@ostracon/shared/saved";
import type { ScheduledPage } from "@ostracon/shared/scheduled";
import type { Api } from "./http";

/**
 * Ostracon+ perks (api.md › Ostracon+). The server checks each one
 * (`403 plus_required`); the app only hides what an account can't use.
 */

const id = encodeURIComponent;

export const pinsApi = {
  /** The posts pinned to someone's profile, last pinned first; none unless they're a supporter. */
  of: (api: Api, userId: string) => api.get<{ postIds: string[] }>(`/api/users/${id(userId)}/pinned`).then((r) => r.postIds),
  pin: (api: Api, postId: string) => api.put<{ pinned: boolean }>(`/api/posts/${id(postId)}/pin`),
  unpin: (api: Api, postId: string) => api.del<{ pinned: boolean }>(`/api/posts/${id(postId)}/pin`),
};

export type CollectionPage = SavedPage & { id: string; name: string; readOnly: boolean };

export const collectionsApi = {
  list: (api: Api) => api.get<CollectionsList>("/api/me/collections"),
  /** The same, with which of them this post is in. */
  forPost: (api: Api, postId: string) => api.get<CollectionsList & { containing: string[] }>(`/api/me/collections?post=${id(postId)}`),
  get: (api: Api, collectionId: string, cursor: string | null) =>
    api.get<CollectionPage>(`/api/me/collections/${id(collectionId)}?limit=20${cursor ? `&cursor=${id(cursor)}` : ""}`),
  create: (api: Api, name: string) =>
    api
      .post<{ id: string; name: string }>("/api/me/collections", { name })
      .then((r): Collection => ({ id: r.id, name: r.name, count: 0, createdAt: new Date().toISOString() })),
  rename: (api: Api, collectionId: string, name: string) => api.patch<{ name: string }>(`/api/me/collections/${id(collectionId)}`, { name }),
  remove: (api: Api, collectionId: string) => api.del<unknown>(`/api/me/collections/${id(collectionId)}`),
  /** Adding a post saves it too. */
  add: (api: Api, collectionId: string, postId: string) => api.put<unknown>(`/api/me/collections/${id(collectionId)}/posts/${id(postId)}`),
  take: (api: Api, collectionId: string, postId: string) => api.del<unknown>(`/api/me/collections/${id(collectionId)}/posts/${id(postId)}`),
};

export type ReaderStyleAnswer = ReaderStyle & { allowed: boolean };

export const readerStyleApi = {
  get: (api: Api) => api.get<ReaderStyleAnswer>("/api/me/reader-style"),
  save: (api: Api, next: Partial<ReaderStyle>) => api.put<unknown>("/api/me/reader-style", next),
};

export const scheduledApi = {
  list: (api: Api, cursor: string | null) =>
    api.get<ScheduledPage>(`/api/me/scheduled?limit=20${cursor ? `&cursor=${id(cursor)}` : ""}`),
  /** `revision`: what you were looking at; the server refuses if it changed since. */
  move: (api: Api, postId: string, scheduledFor: string, revision: number) =>
    api.patch<{ revision: number }>(`/api/posts/${id(postId)}`, { isDraft: false, scheduledFor, revision }),
  /** Back to your drafts. */
  cancel: (api: Api, postId: string, revision: number) =>
    api.patch<unknown>(`/api/posts/${id(postId)}`, { isDraft: true, scheduledFor: null, revision }),
};
