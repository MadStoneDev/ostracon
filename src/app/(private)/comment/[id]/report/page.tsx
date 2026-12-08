import { notFound } from "next/navigation";
import FlagForm from "@/components/ui/flag-form";
import { createClient } from "@/utils/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ReportCommentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const commentId = (await params).id;
  if (!UUID_RE.test(commentId)) notFound();

  const supabase = await createClient();
  const { data: comment } = await supabase
    .from("fragment_comments")
    .select("id, fragment_id")
    .eq("id", commentId)
    .maybeSingle();
  if (!comment) notFound();

  return (
    <div className={`grid z-0`}>
      <section className={`pb-4 border-b border-dark/20 dark:border-light/20`}>
        <h1 className={`text-xl font-bold`}>Report comment</h1>
      </section>

      <section
        className={`pt-4 pb-[70px] border-t border-dark/20 dark:border-light/20 transition-all duration-300 ease-in-out`}
      >
        <h2 className={`font-bold`}>Why are you reporting this comment?</h2>
        <FlagForm postId={comment.fragment_id} commentId={comment.id} />
      </section>
    </div>
  );
}
