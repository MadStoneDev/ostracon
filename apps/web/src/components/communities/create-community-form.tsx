"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { COMMUNITY_CATEGORIES, COMMUNITY_CATEGORY_LABELS } from "@ostracon/shared/community-rules";
import {
  COMMUNITY_DESCRIPTION_MAX,
  COMMUNITY_DISPLAY_NAME_MAX,
  COMMUNITY_NAME_MAX,
  JOIN_TYPES,
  JOIN_TYPE_OPTIONS,
  communityNameProblem,
  sanitizeCommunityName,
  type JoinType,
} from "@ostracon/shared/community-admin";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { CommunityImagesField } from "@/components/communities/community-images-field";
import { RulesFields } from "@/components/communities/community-rules-editor";

interface CreateCommunityFormProps {
  onSuccess?: () => void;
}

const selectClass =
  "w-full h-[46px] px-3.5 rounded-field border border-rule-strong bg-sheet text-ui-lg text-ink transition-colors duration-160 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50";

/**
 * Start a community (F.28): name and URL name, description, category, open
 * or approval needed, avatar and banner (checked when uploaded) and rules.
 * POST /api/communities, as the app's form.
 */
export function CreateCommunityForm({ onSuccess }: CreateCommunityFormProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [joinType, setJoinType] = useState<JoinType>("open");
  const [images, setImages] = useState({ avatarUrl: "", coverUrl: "" });
  const [rules, setRules] = useState<{ title: string; description: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleNameChange = (value: string) => {
    const sanitized = sanitizeCommunityName(value);
    setName(sanitized);
    setNameError(sanitized ? communityNameProblem(sanitized) : null);
  };

  // The URL name follows the display name until it's edited.
  const handleDisplayNameChange = (value: string) => {
    setDisplayName(value);
    if (!name || name === sanitizeCommunityName(displayName)) handleNameChange(value);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/communities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          displayName,
          description,
          category: category || null,
          joinType,
          rules,
          avatarUrl: images.avatarUrl || null,
          coverUrl: images.coverUrl || null,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to create community");

      router.push(`/connect/${data.name}`);
      router.refresh();
      onSuccess?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Failed to create community");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <div role="alert" className="p-3 text-ui text-destructive bg-destructive/10 rounded-field border border-destructive/30">
          {error}
        </div>
      )}

      <CommunityImagesField
        name={displayName || name}
        avatarUrl={images.avatarUrl}
        coverUrl={images.coverUrl}
        onChange={setImages}
        onBusy={setUploading}
        disabled={isSubmitting}
      />

      <div>
        <label htmlFor="displayName" className="block text-ui-sm font-medium text-ink mb-1.5">
          Community Name <span className="text-destructive">*</span>
        </label>
        <Input
          type="text"
          id="displayName"
          value={displayName}
          onChange={(e) => handleDisplayNameChange(e.target.value)}
          placeholder="Community Name"
          required
          maxLength={COMMUNITY_DISPLAY_NAME_MAX}
          disabled={isSubmitting}
        />
        <p className="text-ui-sm text-pencil mt-1">The display name shown to users</p>
      </div>

      <div>
        <label htmlFor="name" className="block text-ui-sm font-medium text-ink mb-1.5">
          URL Name <span className="text-destructive">*</span>
        </label>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-ui text-pencil whitespace-nowrap">ostracon.app/connect/</span>
          <Input
            type="text"
            id="name"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="community-slug"
            invalid={!!nameError}
            className="flex-1 w-auto min-w-0"
            required
            pattern="[a-z0-9-]+"
            minLength={3}
            maxLength={COMMUNITY_NAME_MAX}
            disabled={isSubmitting}
          />
        </div>
        {nameError ? (
          <p className="text-ui-sm text-destructive mt-1">{nameError}</p>
        ) : (
          <p className="text-ui-sm text-pencil mt-1">Lowercase letters, numbers, and hyphens only (3-50 characters)</p>
        )}
      </div>

      <div>
        <label htmlFor="description" className="block text-ui-sm font-medium text-ink mb-1.5">
          Description
        </label>
        <Textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="A community for photography enthusiasts to share tips, photos, and discussions"
          className="resize-none min-h-0"
          rows={3}
          maxLength={COMMUNITY_DESCRIPTION_MAX}
          disabled={isSubmitting}
        />
        <p className="text-ui-sm text-pencil mt-1">
          {description.length}/{COMMUNITY_DESCRIPTION_MAX} characters
        </p>
      </div>

      <div>
        <label htmlFor="category" className="block text-ui-sm font-medium text-ink mb-1.5">
          Category
        </label>
        <select id="category" value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass} disabled={isSubmitting}>
          <option value="">None</option>
          {COMMUNITY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {COMMUNITY_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <p className="text-ui-sm text-pencil mt-1">Where it shows on Connect (Venting, Stories or Small wins).</p>
      </div>

      <div>
        <label htmlFor="joinType" className="block text-ui-sm font-medium text-ink mb-1.5">
          Who can join
        </label>
        <select id="joinType" value={joinType} onChange={(e) => setJoinType(e.target.value as JoinType)} className={selectClass} disabled={isSubmitting}>
          {JOIN_TYPES.map((t) => (
            <option key={t} value={t}>
              {JOIN_TYPE_OPTIONS[t].label}
            </option>
          ))}
        </select>
        <p className="text-ui-sm text-pencil mt-1">{JOIN_TYPE_OPTIONS[joinType].hint}</p>
      </div>

      <div className="grid gap-3">
        <div>
          <p className="block text-ui-sm font-medium text-ink">Rules</p>
          <p className="text-ui-sm text-pencil mt-1">Optional. You can change them later in the community&apos;s settings.</p>
        </div>
        <RulesFields rules={rules} onChange={setRules} disabled={isSubmitting} />
      </div>

      <div className="flex gap-2 justify-end mt-2">
        <Button type="submit" variant="accent" disabled={isSubmitting || uploading || !!nameError || !name || !displayName.trim()}>
          {isSubmitting ? "Creating..." : "Create Community"}
        </Button>
      </div>
    </form>
  );
}
