"use server";

import { cookieWriteContext } from "@/lib/server/write-auth";
import {
  createStory as createStoryService,
  deleteStory as deleteStoryService,
  listUserStories,
  reorderChapters,
  saveReadingProgress,
  setStoryFollow,
  updateStory as updateStoryService,
  type StoryListItem,
} from "@/lib/server/stories";
import type { StoryFieldsInput } from "@ostracon/shared/story-rules";

/**
 * Story writes for the web app. The work happens in src/lib/server/stories.ts
 * (shared with the JSON API in src/app/api/stories); these only find the
 * caller. Chapters are saved with createFragment/updateFragment.
 */

type ActionResult<T = null> = { success: boolean; error?: string; data?: T };

export async function createStory(input: StoryFieldsInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const r = await createStoryService(ctx, input);
  return r.success ? { success: true, data: r.data } : { success: false, error: r.error };
}

export async function updateStory(
  storyId: string,
  input: StoryFieldsInput,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const r = await updateStoryService(ctx, storyId, input);
  return r.success ? { success: true, data: r.data } : { success: false, error: r.error };
}

export async function deleteStory(storyId: string): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const r = await deleteStoryService(ctx, storyId);
  return r.success ? { success: true } : { success: false, error: r.error };
}

export async function reorderStoryChapters(
  storyId: string,
  chapterIds: string[],
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const r = await reorderChapters(ctx, storyId, chapterIds);
  return r.success ? { success: true } : { success: false, error: r.error };
}

export async function followStory(
  storyId: string,
  follow: boolean,
): Promise<ActionResult & { following?: boolean }> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const r = await setStoryFollow(ctx, storyId, follow);
  return r.success ? { success: true, following: r.following } : { success: false, error: r.error };
}

export async function saveStoryProgress(
  storyId: string,
  chapterId: string,
  position: number,
  read?: boolean,
): Promise<ActionResult<{ read: boolean }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const r = await saveReadingProgress(ctx, storyId, { chapterId, position, read });
  return r.success ? { success: true, data: { read: r.read } } : { success: false, error: r.error };
}

/** The signed-in user's stories (for the Write screen's story picker). */
export async function listMyStories(): Promise<StoryListItem[]> {
  const ctx = await cookieWriteContext();
  if (!ctx) return [];
  return listUserStories(ctx.supabase, ctx.userId);
}
