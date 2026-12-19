import React from "react";
import Link from "next/link";
import { LEGAL_PATHS, type LegalBlock, type LegalDoc, type LegalPart } from "@ostracon/shared/legal-docs";

const linkClass = "font-semibold text-coral-ink underline underline-offset-2";
const footerLinkClass =
  "inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline";

function Part({ part }: { part: LegalPart }) {
  if (typeof part === "string") return <>{part}</>;
  return part.href.startsWith("/") ? (
    <Link href={part.href} className={linkClass}>
      {part.text}
    </Link>
  ) : (
    <a href={part.href} className={linkClass}>
      {part.text}
    </a>
  );
}

function Block({ block }: { block: LegalBlock }) {
  switch (block.type) {
    case "heading":
      return <h3 className="text-lg font-reading font-medium mb-3">{block.text}</h3>;
    case "text":
      return (
        <p className="mb-4">
          {block.parts.map((part, i) => (
            <Part key={i} part={part} />
          ))}
        </p>
      );
    case "list":
      return (
        <ul className="list-disc ml-6 mb-4">
          {block.items.map((item) => (
            <li key={item} className="mb-2">
              {item}
            </li>
          ))}
        </ul>
      );
  }
}

/** The Terms or the Privacy Policy as a page (packages/shared/src/legal-docs.ts). */
export function LegalDocument({ doc }: { doc: LegalDoc }) {
  return (
    <main className="relative flex-grow flex flex-col h-full text-ink">
      <div className="mt-4 flex-grow px-[25px] grid grid-cols-1 items-center max-w-md lg:max-w-xl">
        <h1 className="text-4xl font-reading font-semibold mb-4">{doc.title}</h1>
        <p className="mb-8">
          <strong>Last Updated: {doc.lastUpdated}</strong>
        </p>
        {doc.sections.map((section) => (
          <section key={section.title} className="mb-8">
            <h2 className="text-xl font-reading font-semibold mb-4">{section.title}</h2>
            {section.blocks.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </section>
        ))}
      </div>

      <footer className="px-[25px] py-3 flex flex-col justify-center items-start h-fit">
        <p className="text-ui-xs text-pencil">Copyright © 2026 Ostracon. All rights reserved.</p>
        <div className="flex gap-4 text-ui-xs">
          <Link href={LEGAL_PATHS.privacy} className={footerLinkClass}>
            Privacy Policy
          </Link>
          <Link href={LEGAL_PATHS.terms} className={footerLinkClass}>
            Terms of Service
          </Link>
        </div>
      </footer>
    </main>
  );
}
