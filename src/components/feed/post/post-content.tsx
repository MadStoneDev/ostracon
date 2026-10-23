import React from "react";
import HtmlContent from "@/components/feed/html-content-renderer";
import { useRouter } from "next/navigation";
import { IconBook2 } from "@tabler/icons-react";
import { readingTimeMinutes, wordCount } from "@/utils/reading";

type PostContentProps = {
  nsfw: boolean;
  blurred: boolean;
  isExpanded?: boolean;
  router: ReturnType<typeof useRouter>;
  postId: string;
  title?: string;
  content: string;
  truncate?: boolean;
};

const LONGFORM_WORD_THRESHOLD = 120;

export const PostContent = React.memo(
  ({
    nsfw,
    blurred,
    isExpanded,
    router,
    postId,
    title = "",
    content,
    truncate,
  }: PostContentProps) => {
    const words = wordCount(content);
    const isLongform = words >= LONGFORM_WORD_THRESHOLD;
    const minutes = isLongform ? readingTimeMinutes(content) : 0;

    return (
    <section
      className={`relative mt-2 mb-3 py-5 ${
        blurred ? "px-2" : ""
      } flex flex-col transition-all duration-300 ease-in-out overflow-x-hidden`}
    >
      <article
        className={`${!isExpanded ? "cursor-pointer" : ""} pr-3 ${
          blurred ? "overflow-hidden" : "overflow-y-auto"
        }`}
        onClick={() => {
          if (!isExpanded) {
            router.push(`/post/${postId}`);
          }
        }}
      >
        {title && (
          <h3
            className={`mb-2 pb-2 ${
              isExpanded ? "text-2xl md:text-3xl" : "text-lg"
            } font-bold leading-tight border-b border-neutral-400/60`}
          >
            {title}
          </h3>
        )}

        {isLongform && (
          <div className="mb-3 flex items-center gap-3 text-xs opacity-60">
            <span className="flex items-center gap-1">
              <IconBook2 size={12} />
              {minutes} min read
            </span>
            <span>·</span>
            <span>{words.toLocaleString()} words</span>
          </div>
        )}

        <HtmlContent
          postId={postId}
          content={content}
          truncate={truncate}
          isExpanded={isExpanded}
          maxLines={4}
        />
      </article>

      {nsfw && blurred && (
        <div
          className="absolute top-0 bottom-0 left-0 right-0 grid place-content-center"
          style={{ backdropFilter: "blur(2.5px)" }}
        ></div>
      )}
    </section>
    );
  },
);
