import * as React from "react";
import { BIO_LINK_REL, parseBio, type BioInline } from "@ostracon/shared/bio";
import { cn } from "@/lib/utils";

/**
 * A profile bio (packages/shared/src/bio.ts): bold, italic, strikethrough,
 * links, line breaks and empty lines. Built from the parsed tree as React
 * elements, so nothing in a bio is ever treated as HTML. Links open in a new
 * tab with rel="nofollow ugc noopener".
 */
export default function BioText({ bio, className }: { bio: string | null | undefined; className?: string }) {
  const lines = parseBio(bio);
  if (!lines.length) return null;
  return (
    <div className={cn("break-words text-ui-lg leading-normal", className)}>
      {lines.map((line, i) =>
        line.length === 0 ? (
          <div key={i} aria-hidden="true" className="h-[1.5em]" />
        ) : (
          <p key={i} className="m-0">
            {renderInline(line)}
          </p>
        ),
      )}
    </div>
  );
}

function renderInline(nodes: BioInline[]): React.ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.type) {
      case "text":
        return <React.Fragment key={i}>{node.text}</React.Fragment>;
      case "bold":
        return (
          <strong key={i} className="font-semibold">
            {renderInline(node.children)}
          </strong>
        );
      case "italic":
        return <em key={i}>{renderInline(node.children)}</em>;
      case "strike":
        return <s key={i}>{renderInline(node.children)}</s>;
      case "link":
        return (
          <a
            key={i}
            href={node.href}
            target="_blank"
            rel={BIO_LINK_REL}
            className="text-coral-ink underline decoration-coral/50 underline-offset-2 hover:decoration-coral-ink"
          >
            {renderInline(node.children)}
          </a>
        );
      default:
        return null;
    }
  });
}
