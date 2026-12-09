"use client";

import { useState } from "react";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import type { Database } from "../../../database.types";
import { blockedTagMessage, checkCustomTag, isBlockedTag } from "@ostracon/shared/blocked-tags";

type Tag = Database["public"]["Tables"]["tags"]["Row"];

/**
 * Pick tags from the list, or (when onCustomTagsChange is given) add your
 * own. Custom tags are checked against packages/shared/src/blocked-tags.ts as you
 * type; the server checks again.
 */
const TagSelector = ({
  availableTags,
  selectedTags,
  onTagAdd,
  onTagRemove,
  customTags = [],
  onCustomTagsChange,
  maxTags = 5, // Optional max tags
}: {
  availableTags: Tag[];
  selectedTags: Tag[];
  onTagAdd: (tag: Tag) => void;
  onTagRemove: (tagId: string) => void;
  customTags?: string[];
  onCustomTagsChange?: (tags: string[]) => void;
  maxTags?: number;
}) => {
  const [inputValue, setInputValue] = useState("");
  const [suggestedTags, setSuggestedTags] = useState<Tag[]>([]);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [tagError, setTagError] = useState<string | null>(null);

  const total = selectedTags.length + customTags.length;
  const canCreate = !!onCustomTagsChange;

  const typed = inputValue.trim().replace(/^#+/, "").trim();
  const exactMatch = availableTags.find((t) => t.tag.toLowerCase() === typed.toLowerCase());
  const alreadyCustom = customTags.some((t) => t.toLowerCase() === typed.toLowerCase());
  const offerCreate = canCreate && typed.length >= 2 && !exactMatch && !alreadyCustom;
  const createCheck = offerCreate ? checkCustomTag(typed) : null;

  const reset = () => {
    setInputValue("");
    setSuggestedTags([]);
    setHighlightedIndex(0);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInputValue(value);
    setTagError(null);

    if (value.trim().length >= 1) {
      const needle = value.trim().replace(/^#+/, "").toLowerCase();
      const suggestions = availableTags.filter(
        (tag) =>
          tag.tag.toLowerCase().includes(needle) &&
          !isBlockedTag(tag.tag) &&
          !selectedTags.some((selectedTag) => selectedTag.id === tag.id),
      );
      setSuggestedTags(suggestions);
      setHighlightedIndex(0); // Reset highlighted index when suggestions change
    } else {
      setSuggestedTags([]);
      setHighlightedIndex(0);
    }
  };

  const addCustom = () => {
    if (!onCustomTagsChange) return;
    const checked = checkCustomTag(typed);
    if (!checked.ok) {
      setTagError(checked.error);
      return;
    }
    onCustomTagsChange([...customTags, checked.tag]);
    setTagError(null);
    reset();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (total >= maxTags) {
      e.preventDefault();
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setHighlightedIndex((prev) =>
          Math.min(prev + 1, suggestedTags.length - 1),
        );
        break;

      case "ArrowUp":
        e.preventDefault();
        setHighlightedIndex((prev) => Math.max(prev - 1, 0));
        break;

      case "Enter":
      case ",":
        e.preventDefault();
        if (exactMatch && !selectedTags.some((t) => t.id === exactMatch.id)) {
          if (isBlockedTag(exactMatch.tag)) {
            setTagError(blockedTagMessage(exactMatch.tag));
            return;
          }
          onTagAdd(exactMatch);
          reset();
        } else if (suggestedTags.length > 0 && !offerCreate) {
          onTagAdd(suggestedTags[highlightedIndex]);
          reset();
        } else if (offerCreate) {
          addCustom();
        } else if (suggestedTags.length > 0) {
          onTagAdd(suggestedTags[highlightedIndex]);
          reset();
        }
        break;
    }
  };

  const chip = (key: string, label: string, colour: string | null, onRemove: () => void) => (
    <div
      key={key}
      className="group flex-grow lg:flex-none flex justify-between items-center min-h-9 pl-3 pr-1 py-1 rounded-pill text-ui"
      style={{
        backgroundColor: (colour || "#000") + "20",
        color: colour || undefined,
      }}
      title={label} // Show full tag name on hover
    >
      {label}
      <div
        className={`ml-2 lg:ml-0 group-hover:ml-2 group-focus-within:ml-2 flex items-center justify-center lg:max-w-0 group-hover:max-w-96 group-focus-within:max-w-96 overflow-hidden transition-[max-width,margin] duration-200 ease-out motion-reduce:transition-none`}
      >
        |
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove tag ${label}`}
          className="press tap-extend ml-1 grid size-9 place-items-center rounded-full hover:bg-ink/10 focus-visible:outline-offset-[-2px]"
        >
          <IconTrash size={16} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap gap-2 items-center text-ui">
        {selectedTags.map((tag) =>
          chip(tag.id, tag.tag, tag.colour, () => onTagRemove(tag.id)),
        )}
        {customTags.map((tag) =>
          chip(`custom-${tag}`, tag, null, () =>
            onCustomTagsChange?.(customTags.filter((t) => t !== tag)),
          ),
        )}

        {total < maxTags && (
          <div className="flex-grow relative">
            <input
              value={inputValue}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder={`${canCreate ? "Add or create tags" : "Add tags"} (${total}/${maxTags})`}
              aria-label="Tags"
              aria-invalid={!!tagError || (createCheck ? !createCheck.ok : false)}
              className="w-full h-11 border border-rule-strong bg-sheet text-ink placeholder:text-pencil focus-visible:outline-none focus-visible:border-coral-ink focus-visible:ring-2 focus-visible:ring-coral/50 rounded-pill px-4 transition-[border-color,box-shadow] duration-160 ease-out"
            />

            {(suggestedTags.length > 0 || offerCreate) && (
              <ul className="absolute z-10 w-max max-w-[80vw] bg-sheet text-ink border border-rule rounded-field shadow-pop">
                {suggestedTags.map((tag, index) => (
                  <li
                    key={tag.id}
                    onClick={() => {
                      onTagAdd(tag);
                      reset();
                    }}
                    className={`min-h-tap px-3 py-2 cursor-pointer flex items-center justify-between ${
                      index === highlightedIndex && !offerCreate
                        ? "bg-coral-tint text-ink font-semibold"
                        : "hover:bg-sand"
                    }`}
                  >
                    <span>{tag.tag}</span>
                    {index === highlightedIndex && !offerCreate && (
                      <span className="min text-ui-xs font-normal text-pencil ml-2">
                        (Press Enter ↵)
                      </span>
                    )}
                  </li>
                ))}
                {offerCreate && createCheck && (
                  <li
                    onClick={addCustom}
                    className={`min-h-tap px-3 py-2 flex items-center gap-1 ${
                      createCheck.ok
                        ? "cursor-pointer bg-coral-tint text-ink font-semibold"
                        : "cursor-not-allowed text-destructive"
                    }`}
                  >
                    {createCheck.ok ? (
                      <>
                        <IconPlus size={14} stroke={1.5} aria-hidden="true" /> Create &ldquo;{typed}&rdquo;
                        <span className="text-ui-xs font-normal text-pencil ml-2">(Press Enter ↵)</span>
                      </>
                    ) : (
                      <span className="whitespace-normal max-w-xs">{createCheck.error}</span>
                    )}
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>
      {tagError && (
        <p role="alert" className="text-ui-xs text-destructive">
          {tagError}
        </p>
      )}
    </div>
  );
};

export default TagSelector;
