"use client";

import { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import { IconSearch, IconX } from "@tabler/icons-react";

type GifResult = {
  id: string;
  url: string;
  preview: string;
};

type GiphyImage = { url?: string } | undefined;
type GiphyItem = {
  id: string;
  images?: {
    original?: GiphyImage;
    downsized?: GiphyImage;
    fixed_width_small?: GiphyImage;
    preview_gif?: GiphyImage;
  };
};

type GifPickerProps = {
  onSelect: (gifUrl: string) => void;
  onClose: () => void;
};

export default function GifPicker({ onSelect, onClose }: GifPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GifResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const searchGifs = useCallback(async (searchQuery: string) => {
    setIsLoading(true);
    try {
      const apiKey = process.env.NEXT_PUBLIC_GIPHY_API_KEY;
      if (!apiKey) {
        console.warn("NEXT_PUBLIC_GIPHY_API_KEY not set");
        setResults([]);
        return;
      }

      const endpoint = searchQuery
        ? `https://api.giphy.com/v1/gifs/search?api_key=${apiKey}&q=${encodeURIComponent(searchQuery)}&limit=20&rating=pg-13`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${apiKey}&limit=20&rating=pg-13`;

      const response = await fetch(endpoint);
      const data = await response.json();

      const gifs: GifResult[] = ((data.data || []) as GiphyItem[]).map((item) => ({
        id: item.id,
        url: item.images?.original?.url || item.images?.downsized?.url || "",
        preview:
          item.images?.fixed_width_small?.url ||
          item.images?.preview_gif?.url ||
          item.images?.downsized?.url ||
          "",
      }));

      setResults(gifs);
    } catch (error) {
      console.error("Error searching GIFs:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Trending at once, then searches after a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      void searchGifs(query);
    }, query ? 400 : 0);
    return () => clearTimeout(timer);
  }, [query, searchGifs]);

  return (
    <div className="overflow-hidden rounded-card border border-rule bg-paper">
      <div className="flex items-center gap-2 border-b border-rule py-1 pl-3 pr-1">
        <IconSearch size={18} className="shrink-0 text-pencil" aria-hidden="true" />
        <label className="flex flex-grow">
          <span className="sr-only">Search GIFs</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search GIFs"
            className="h-11 flex-grow bg-transparent text-ui-lg text-ink placeholder:text-pencil focus:outline-none"
            autoFocus
          />
        </label>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close GIFs"
          className="press grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink"
        >
          <IconX size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="grid max-h-[250px] grid-cols-3 gap-1 overflow-y-auto p-1">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="aspect-square animate-pulse rounded-[10px] bg-sand" />
          ))
        ) : results.length === 0 ? (
          <p className="col-span-3 py-4 text-center text-ui text-pencil">
            {process.env.NEXT_PUBLIC_GIPHY_API_KEY ? "No GIFs found" : "GIF search isn't set up yet."}
          </p>
        ) : (
          results.map((gif) => (
            <button
              key={gif.id}
              type="button"
              onClick={() => onSelect(gif.url)}
              aria-label="Choose this GIF"
              className="press relative aspect-square overflow-hidden rounded-[10px] hover:ring-2 hover:ring-coral"
            >
              <Image src={gif.preview} alt="" fill className="object-cover" unoptimized />
            </button>
          ))
        )}
      </div>

      <p className="p-1 text-center text-[10px] text-pencil">Powered by GIPHY</p>
    </div>
  );
}
