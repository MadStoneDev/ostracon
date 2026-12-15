"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconTrash, IconPlus, IconCheck } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { COMMUNITY_RULE_DESCRIPTION_MAX, COMMUNITY_RULE_TITLE_MAX } from "@ostracon/shared/community-admin";

interface Rule {
  title: string;
  description: string;
}

interface CommunityRulesEditorProps {
  communityName: string;
  initialRules: Rule[];
}

export function CommunityRulesEditor({
  communityName,
  initialRules,
}: CommunityRulesEditorProps) {
  const router = useRouter();
  const [rules, setRules] = useState<Rule[]>(initialRules);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    // Filter out empty rules
    const validRules = rules.filter(
      (rule) => rule.title.trim() && rule.description.trim(),
    );

    try {
      const response = await fetch(`/api/communities/${communityName}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rules: validRules,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to update rules");
      }

      setSuccess(true);
      router.refresh();

      setTimeout(() => setSuccess(false), 3000);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Failed to update rules",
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

      {success && (
        <div className="flex items-center gap-2 p-3 text-ui text-ink bg-sheet rounded-field border border-rule-strong">
          <IconCheck className="h-4 w-4 shrink-0" stroke={1.5} aria-hidden="true" />
          Community rules updated successfully!
        </div>
      )}

      <RulesFields rules={rules} onChange={setRules} disabled={isSubmitting} />

      <div className="flex justify-end">
        <Button type="submit" variant="accent" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save Rules"}
        </Button>
      </div>
    </form>
  );
}

/**
 * The rule list itself (title and description each, add and remove), for
 * the settings editor below and the "Start a community" form. Rules with
 * both parts are saved (packages/shared/src/community-admin.ts).
 */
export function RulesFields({
  rules,
  onChange,
  disabled,
}: {
  rules: Rule[];
  onChange: (rules: Rule[]) => void;
  disabled?: boolean;
}) {
  const addRule = () => onChange([...rules, { title: "", description: "" }]);
  const removeRule = (index: number) => onChange(rules.filter((_, i) => i !== index));
  const updateRule = (index: number, field: keyof Rule, value: string) =>
    onChange(rules.map((r, i) => (i === index ? { ...r, [field]: value } : r)));

  return (
    <>
      <div className="space-y-4">
        {rules.map((rule, index) => (
          <div key={index} className="border border-rule bg-sheet rounded-card p-4 relative">
            <button
              type="button"
              onClick={() => removeRule(index)}
              className="press absolute top-1 right-1 inline-flex items-center justify-center size-11 text-destructive hover:bg-destructive/10 rounded-pill disabled:opacity-50"
              disabled={disabled}
              aria-label={`Remove rule ${index + 1}`}
            >
              <IconTrash className="h-5 w-5" stroke={1.5} aria-hidden="true" />
            </button>

            <div className="space-y-3 pr-11">
              <div>
                <label className="block text-ui-sm font-medium text-ink mb-1.5">
                  Rule {index + 1} Title
                </label>
                <Input
                  type="text"
                  value={rule.title}
                  onChange={(e) => updateRule(index, "title", e.target.value)}
                  placeholder="Be respectful"
                  maxLength={COMMUNITY_RULE_TITLE_MAX}
                  disabled={disabled}
                />
              </div>

              <div>
                <label className="block text-ui-sm font-medium text-ink mb-1.5">
                  Description
                </label>
                <Textarea
                  value={rule.description}
                  onChange={(e) =>
                    updateRule(index, "description", e.target.value)
                  }
                  placeholder="Treat all members with respect and kindness"
                  className="resize-none min-h-0"
                  rows={2}
                  maxLength={COMMUNITY_RULE_DESCRIPTION_MAX}
                  disabled={disabled}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addRule}
        className="press flex items-center justify-center gap-2 min-h-tap px-4 text-ui font-medium text-ink border border-dashed border-rule-strong rounded-card hover:bg-sand disabled:opacity-50"
        disabled={disabled}
      >
        <IconPlus className="h-4 w-4" stroke={1.5} aria-hidden="true" />
        Add Rule
      </button>

    </>
  );
}
