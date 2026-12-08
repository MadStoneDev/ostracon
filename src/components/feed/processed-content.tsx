import React from "react";
import Link from "next/link";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { ContentSegment } from "@/types/fragments";

interface ProcessedContentProps {
  postId: string;
  content: ContentSegment[];
  truncate?: boolean;
  isExpanded?: boolean;
  wordLimit?: number;
  showExpandButton?: boolean;
}

export default function ProcessedContent({
  postId,
  content,
  truncate = false,
  isExpanded = false,
  showExpandButton = true,
  wordLimit = 50,
}: ProcessedContentProps) {
  const processSegmentsWithTruncation = (segments: ContentSegment[]) => {
    if (!truncate || isExpanded) return { segments, wasTruncated: false };

    let wordCount = 0;
    const truncatedSegments: ContentSegment[] = [];
    let wasTruncated = false;

    for (const segment of segments) {
      const words = segment.content.split(/\s+/);
      const remainingWords = wordLimit - wordCount;

      if (wordCount >= wordLimit) {
        wasTruncated = true;
        break;
      }

      if (words.length + wordCount <= wordLimit) {
        // Add entire segment
        truncatedSegments.push(segment);
        wordCount += words.length;
      } else {
        // Add partial segment
        const truncatedContent = words.slice(0, remainingWords).join(" ");
        truncatedSegments.push({
          ...segment,
          content: truncatedContent + "...",
        });
        wasTruncated = true;
        break;
      }
    }

    return { segments: truncatedSegments, wasTruncated };
  };

  const { segments: processedSegments, wasTruncated } =
    processSegmentsWithTruncation(content);

  // Function to render different segment types
  const renderSegment = (segment: ContentSegment, index: number) => {
    if (segment.type === "text") {
      return (
        <ReactMarkdown
          key={index}
          remarkPlugins={[remarkGfm]}
          components={{
            // Make sure links don't override our styles
            a: ({ node, ...props }) => (
              <a
                {...props}
                className="text-coral-ink underline-offset-2 hover:underline font-bold"
              />
            ),
          }}
        >
          {segment.content}
        </ReactMarkdown>
      );
    } else if (segment.type === "mention") {
      return (
        <Link
          key={index}
          href={segment.url || ""}
          className="py-0.5 px-1 bg-coral rounded-md text-on-coral hover:bg-coral/90 font-bold transition-colors duration-200 ease-out"
        >
          {segment.content}
        </Link>
      );
    } else if (segment.type === "hashtag") {
      return (
        <Link
          key={index}
          href={segment.url || ""}
          className="text-coral-ink underline-offset-2 hover:underline font-bold"
        >
          {segment.content}
        </Link>
      );
    }

    // Default case for URLs or other types
    return (
      <a
        key={index}
        href={segment.url}
        className="text-coral-ink underline-offset-2 hover:underline font-bold"
      >
        {segment.content}
      </a>
    );
  };

  return (
    <div
      className={`${
        truncate && !isExpanded
          ? "max-h-[300px] overflow-y-hidden relative"
          : ""
      }`}
    >
      <div>{processedSegments.map(renderSegment)}</div>

      {truncate && wasTruncated && !isExpanded && (
        <div
          className={`absolute bottom-0 left-0 right-0 pt-16 pb-2 bg-gradient-to-t from-sheet to-transparent flex justify-center items-end`}
        >
          {showExpandButton && (
            <Link
              href={`/post/${postId}`}
              className="press tap-extend inline-flex items-center h-9 px-4 bg-sheet border border-rule-strong text-ink rounded-pill text-ui-xs font-bold hover:bg-coral hover:text-on-coral hover:border-coral"
            >
              Read more
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
