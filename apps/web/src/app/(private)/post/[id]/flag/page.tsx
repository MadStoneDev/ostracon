import React from "react";
import FlagForm from "@/components/ui/flag-form";

/**
 * Report a post: the one post report on the website (the post menu's
 * "Report post" opens it), with the shared reasons
 * (packages/shared/src/reports.ts) and POST /api/reports' rules, as the
 * app's report screen. Kept at /post/:id/flag for old links.
 */
export default async function FlagPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Variables
  const postId = (await params).id;

  return (
    <div className={`grid z-0 text-ink`}>
      <section className={`pb-4 border-b border-rule`}>
        <h1 className={`font-reading text-xl font-semibold`}>Report post</h1>
      </section>

      <section
        className={`pt-4 pb-[70px] border-t border-rule`}
      >
        <h2 className={`text-ui-lg font-semibold`}>Why are you reporting this post?</h2>
        <FlagForm postId={postId} />
      </section>
    </div>
  );
}
