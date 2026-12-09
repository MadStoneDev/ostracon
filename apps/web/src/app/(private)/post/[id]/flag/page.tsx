import React from "react";
import FlagForm from "@/components/ui/flag-form";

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
        <h1 className={`font-reading text-xl font-semibold`}>Flag</h1>
      </section>

      <section
        className={`pt-4 pb-[70px] border-t border-rule`}
      >
        <h2 className={`text-ui-lg font-semibold`}>Why are you flagging this post?</h2>
        <FlagForm postId={postId} />
      </section>
    </div>
  );
}
