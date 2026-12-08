"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import { IconTrash, IconX } from "@tabler/icons-react";
import type { Database } from "../../../database.types";

type Community = Database["public"]["Tables"]["communities"]["Row"];

interface CommunitySelectorProps {
  selectedCommunity: Community | null | "public" | "draft";
  onChange: (community: Community | null | "public" | "draft") => void;
  communities: Community[];
}

export default function CommunitySelector({
  selectedCommunity,
  onChange,
  communities,
}: CommunitySelectorProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchMode, setIsSearchMode] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Memoize filtering to prevent unnecessary re-renders
  const filteredCommunities = useMemo(() => {
    if (searchQuery.length < 2) return [];

    return communities.filter((community) => {
      const displayName = (
        community.display_name || community.name
      ).toLowerCase();
      return displayName.includes(searchQuery.toLowerCase());
    });
  }, [searchQuery, communities]);

  // Handle clicks outside the container
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        exitSearchMode();
      }
    };

    if (isSearchMode) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [isSearchMode]);

  const exitSearchMode = () => {
    setIsSearchMode(false);
    setSearchQuery("");
  };

  const handleCommunitySelect = (community: Community) => {
    onChange(community);
    setSearchQuery("");
    setIsSearchMode(false);
  };

  const handleSpecialSelect = (type: "public" | "draft") => {
    onChange(type);
    setSearchQuery("");
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setHighlightedIndex((prev) =>
          Math.min(prev + 1, filteredCommunities.length - 1),
        );
        break;

      case "ArrowUp":
        e.preventDefault();
        setHighlightedIndex((prev) => Math.max(prev - 1, 0));
        break;

      case "Enter":
        e.preventDefault();
        if (filteredCommunities.length > 0) {
          const selectedCommunity = filteredCommunities[highlightedIndex];
          handleCommunitySelect(selectedCommunity);
        }
        break;

      case "Escape":
        e.preventDefault();
        exitSearchMode();
        break;
    }
  };

  // Determine the display name for a selected community
  const getSelectedCommunityName = () => {
    if (typeof selectedCommunity === "string") {
      return selectedCommunity === "draft" ? "Save as Draft" : "Public";
    }
    return (
      selectedCommunity?.display_name || selectedCommunity?.name || "Community"
    );
  };

  return (
    <div
      ref={containerRef}
      className={`relative flex gap-2 items-center text-ui`}
    >
      {/* Default and Selected States */}
      <div
        className={`flex-shrink-0 flex gap-2 ${
          isSearchMode ? "max-w-0" : "max-w-[999px] p-1 -m-1"
        } overflow-hidden transition-[max-width] duration-200 ease-out motion-reduce:transition-none`}
      >
        {/* Public Pill */}
        <button
          onClick={() => handleSpecialSelect("public")}
          className={`
            press min-h-tap px-4 rounded-pill border font-medium
            ${
              selectedCommunity === "public"
                ? "bg-coral text-on-coral border-coral"
                : "bg-sand text-ink border-rule hover:bg-coral-tint"
            }
          `}
        >
          Public
        </button>

        {/* Draft Pill */}
        <button
          onClick={() => handleSpecialSelect("draft")}
          className={`
            press min-h-tap px-4 rounded-pill border font-medium
            ${
              selectedCommunity === "draft"
                ? "bg-coral text-on-coral border-coral"
                : "bg-sand text-ink border-rule hover:bg-coral-tint"
            }
          `}
        >
          Save as Draft
        </button>

        {/* Specific Community Pill */}
        {selectedCommunity && typeof selectedCommunity !== "string" && (
          <div
            className="group flex-grow lg:flex-none flex justify-between items-center min-h-tap pl-4 pr-1 bg-coral-tint text-ink font-medium rounded-pill"
            title={getSelectedCommunityName()}
          >
            {getSelectedCommunityName()}
            <div
              className={`ml-2 lg:ml-0 group-hover:ml-2 group-focus-within:ml-2 flex items-center justify-center lg:max-w-0 group-hover:max-w-96 group-focus-within:max-w-96 overflow-hidden transition-[max-width,margin] duration-200 ease-out motion-reduce:transition-none`}
            >
              |
              <button
                onClick={() => onChange("public")}
                aria-label="Remove community"
                className="press ml-1 grid size-9 place-items-center rounded-full hover:bg-ink/10 focus-visible:outline-offset-[-2px]"
              >
                <IconTrash size={16} stroke={1.5} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Select Community Button */}
        {communities.length > 0 &&
          (selectedCommunity === "public" || selectedCommunity === "draft") &&
          !isSearchMode && (
            <button
              onClick={() => setIsSearchMode(true)}
              className="press min-h-tap px-4 rounded-pill border border-rule bg-sand text-ink font-medium hover:bg-coral-tint"
            >
              Select a Community
            </button>
          )}
      </div>

      {/* Community Search Input (when in search mode) */}
      {isSearchMode && (
        <div className="flex items-center gap-2">
          <div className="flex-grow relative">
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Search communities..."
              autoFocus
              className="w-[150px] h-11 border border-rule-strong bg-sheet text-ink placeholder:text-pencil focus-visible:outline-none focus-visible:border-coral-ink focus-visible:ring-2 focus-visible:ring-coral/50 rounded-pill px-4 transition-[border-color,box-shadow] duration-160 ease-out"
            />

            {/* Autocomplete Dropdown */}
            {filteredCommunities.length > 0 && (
              <ul className="absolute z-10 bg-sheet text-ink border border-rule rounded-field shadow-pop w-full mt-1">
                {filteredCommunities.map((community, index) => (
                  <li
                    key={community.id}
                    onClick={() => handleCommunitySelect(community)}
                    className={`
                      flex min-h-tap items-center px-3 py-2 cursor-pointer
                      ${
                        index === highlightedIndex
                          ? "bg-coral-tint text-ink font-semibold"
                          : "hover:bg-sand"
                      }
                    `}
                  >
                    {community.display_name || community.name}
                    {index === highlightedIndex && (
                      <span className="text-ui-xs font-normal text-pencil ml-2">
                        (Press Enter ↵)
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
