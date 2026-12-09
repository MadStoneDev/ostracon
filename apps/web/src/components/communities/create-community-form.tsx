"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  sanitizeCommunityName,
  getCommunityNameError,
  isReservedCommunityName,
} from "@/utils/validation";
import { COMMUNITY_CATEGORIES, COMMUNITY_CATEGORY_LABELS } from "@ostracon/shared/community-rules";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";

interface CreateCommunityFormProps {
  onSuccess?: () => void;
}

export function CreateCommunityForm({ onSuccess }: CreateCommunityFormProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleNameChange = (value: string) => {
    const sanitized = sanitizeCommunityName(value);
    setName(sanitized);

    // Real-time validation
    if (sanitized) {
      const error = getCommunityNameError(sanitized);
      if (error) {
        setNameError(error);
      } else if (isReservedCommunityName(sanitized)) {
        setNameError("This community name is reserved");
      } else {
        setNameError(null);
      }
    } else {
      setNameError(null);
    }
  };

  // Auto-generate URL name from display name
  const handleDisplayNameChange = (value: string) => {
    setDisplayName(value);
    if (!name) {
      handleNameChange(value);
    }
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
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create community");
      }

      router.push(`/connect/${data.name}`);
      router.refresh();
      onSuccess?.();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Failed to create community",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <div className="p-3 text-ui text-destructive bg-destructive/10 rounded-field border border-destructive/30">
          {error}
        </div>
      )}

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
          maxLength={50}
          disabled={isSubmitting}
        />
        <p className="text-ui-sm text-pencil mt-1">
          The display name shown to users
        </p>
      </div>

      <div>
        <label htmlFor="name" className="block text-ui-sm font-medium text-ink mb-1.5">
          URL Name <span className="text-destructive">*</span>
        </label>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-ui text-pencil whitespace-nowrap">
            ostracon.app/connect/
          </span>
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
            maxLength={50}
            disabled={isSubmitting}
          />
        </div>
        {nameError ? (
          <p className="text-ui-sm text-destructive mt-1">{nameError}</p>
        ) : (
          <p className="text-ui-sm text-pencil mt-1">
            Lowercase letters, numbers, and hyphens only (3-50 characters)
          </p>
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

      <div className="flex gap-2 justify-end mt-2">
        <Button
          type="submit"
          variant="accent"
          disabled={isSubmitting || !!nameError || !name || !displayName}
        >
          {isSubmitting ? "Creating..." : "Create Community"}
        </Button>
      </div>
    </form>
  );
}
