"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { COMMUNITY_CATEGORIES, COMMUNITY_CATEGORY_LABELS } from "@ostracon/shared/community-rules";
import type { Tables } from "../../../database.types";
import { IconCheck } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { CommunityImagesField } from "@/components/communities/community-images-field";

type Community = Tables<"communities">;

interface CommunitySettingsFormProps {
  community: Community;
}

export function CommunitySettingsForm({
  community,
}: CommunitySettingsFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [displayName, setDisplayName] = useState(community.display_name);
  const [description, setDescription] = useState(community.description || "");
  const [isNsfw, setIsNsfw] = useState(community.is_nsfw || false);
  const [joinType, setJoinType] = useState(community.join_type || "open");
  const [category, setCategory] = useState(
    (community as { category?: string | null }).category || "",
  );
  const [images, setImages] = useState({
    avatarUrl: community.avatar_url || "",
    coverUrl: community.cover_url || "",
  });
  const [uploading, setUploading] = useState(false);
  const [postPermission, setPostPermission] = useState(
    (community as { post_permission?: string }).post_permission || "members",
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch(`/api/communities/${community.name}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayName,
          description,
          is_nsfw: isNsfw,
          join_type: joinType,
          post_permission: postPermission,
          category: category || null,
          avatar_url: images.avatarUrl || null,
          cover_url: images.coverUrl || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to update community");
      }

      setSuccess(true);
      router.refresh();

      setTimeout(() => setSuccess(false), 3000);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Failed to update community",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {error && (
        <div className="p-3 text-ui text-destructive bg-destructive/10 rounded-field border border-destructive/30">
          {error}
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 p-3 text-ui text-ink bg-sheet rounded-field border border-rule-strong">
          <IconCheck className="h-4 w-4 shrink-0" stroke={1.5} aria-hidden="true" />
          Community settings updated successfully!
        </div>
      )}

      <div className="border border-rule bg-sheet rounded-card p-4">
        <h2 className="text-ui-lg font-semibold text-ink mb-4">Basic Information</h2>

        <div className="mb-4">
          <CommunityImagesField
            name={displayName || community.name}
            avatarUrl={images.avatarUrl}
            coverUrl={images.coverUrl}
            onChange={setImages}
            onBusy={setUploading}
            disabled={isSubmitting}
          />
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="displayName"
              className="block text-ui-sm font-medium text-ink mb-1.5"
            >
              Display Name
            </label>
            <Input
              type="text"
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              maxLength={50}
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-ui-sm font-medium text-ink mb-1.5">URL Name</label>
            <div className="flex items-center gap-2 h-[46px] px-3.5 bg-sand rounded-field">
              <span className="text-ui text-pencil">/connect/</span>
              <span className="text-ui text-ink">{community.name}</span>
            </div>
            <p className="text-ui-sm text-pencil mt-1">
              URL names cannot be changed after creation
            </p>
          </div>

          <div>
            <label
              htmlFor="description"
              className="block text-ui-sm font-medium text-ink mb-1.5"
            >
              Description
            </label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="resize-none min-h-0"
              rows={4}
              maxLength={500}
              disabled={isSubmitting}
            />
            <p className="text-ui-sm text-pencil mt-1">
              {description.length}/500 characters
            </p>
          </div>

          <div>
            <label htmlFor="category" className="block text-ui-sm font-medium text-ink mb-1.5">
              Category
            </label>
            <select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-[46px] px-3.5 rounded-field border border-rule-strong bg-sheet text-ui-lg text-ink transition-colors duration-160 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50"
              disabled={isSubmitting}
            >
              <option value="">None</option>
              {COMMUNITY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {COMMUNITY_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <p className="text-ui-sm text-pencil mt-1">
              Where it shows on Connect (Venting, Stories or Small wins).
            </p>
          </div>

          <div>
            <label
              htmlFor="joinType"
              className="block text-ui-sm font-medium text-ink mb-1.5"
            >
              Join Type
            </label>
            <select
              id="joinType"
              value={joinType}
              onChange={(e) => setJoinType(e.target.value)}
              className="w-full h-[46px] px-3.5 rounded-field border border-rule-strong bg-sheet text-ui-lg text-ink transition-colors duration-160 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50"
              disabled={isSubmitting}
            >
              <option value="open">Open - Anyone can join</option>
              <option value="approval_required">
                Approval Required - Admins must approve requests
              </option>
              <option value="paid" disabled>
                Paid - Requires payment (Coming Soon)
              </option>
            </select>
            <p className="text-ui-sm text-pencil mt-1">
              {joinType === "open" &&
                "Members can join freely without approval"}
              {joinType === "approval_required" &&
                "Admins must approve join requests"}
              {joinType === "paid" &&
                "Members must pay a fee to join (Not yet available)"}
            </p>
          </div>

          <div>
            <label htmlFor="postPermission" className="block text-ui-sm font-medium text-ink mb-1.5">
              Who can post
            </label>
            <select
              id="postPermission"
              value={postPermission}
              onChange={(e) => setPostPermission(e.target.value)}
              className="w-full h-[46px] px-3.5 rounded-field border border-rule-strong bg-sheet text-ui-lg text-ink transition-colors duration-160 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50"
              disabled={isSubmitting}
            >
              <option value="members">Any member</option>
              <option value="mods">Moderators and admins only</option>
            </select>
            <p className="text-ui-sm text-pencil mt-1">
              {postPermission === "members" && "Any community member can create posts."}
              {postPermission === "mods" && "Announcement mode — only mods can post; others can still comment and react."}
            </p>
          </div>

          <div className="flex items-center gap-3 min-h-tap">
            <input
              type="checkbox"
              id="isNsfw"
              checked={isNsfw}
              onChange={(e) => setIsNsfw(e.target.checked)}
              className="size-5 shrink-0 accent-ink cursor-pointer"
              disabled={isSubmitting}
            />
            <label
              htmlFor="isNsfw"
              className="text-ui font-medium text-ink cursor-pointer py-2.5"
            >
              Mark as NSFW (Not Safe For Work)
            </label>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" variant="accent" disabled={isSubmitting || uploading}>
          {isSubmitting ? "Saving..." : "Save Changes"}
        </Button>
      </div>
    </form>
  );
}
