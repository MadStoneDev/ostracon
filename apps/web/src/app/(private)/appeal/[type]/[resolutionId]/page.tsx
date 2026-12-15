import { createClient } from "@/utils/supabase/server";
import { redirect, notFound } from "next/navigation";
import AppealForm from "@/components/appeal-form";
import { appealDetail } from "@/lib/server/appeals";
import { APPEAL_TEXT, appealStatusLabel, isAppealType } from "@ostracon/shared/appeals";

interface AppealPageProps {
  params: Promise<{
    type: string;
    resolutionId: string;
  }>;
}

/** One decision and its appeal (the app's appeal screen shows the same: GET /api/appeals/:type/:id). */
export default async function AppealPage({ params }: AppealPageProps) {
  const { type, resolutionId } = await params;
  if (!isAppealType(type)) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const detail = await appealDetail({ userId: user.id, supabase }, type, resolutionId);
  if (!detail) notFound();

  return (
    <div className="max-w-2xl mx-auto p-4 text-ink">
      <h1 className="font-reading text-2xl font-semibold mb-6">{APPEAL_TEXT.submitTitle}</h1>

      <div className="border border-rule bg-sheet rounded-card p-4 mb-6">
        <h2 className="font-semibold text-ui-lg mb-2">{APPEAL_TEXT.decisionHeading}</h2>
        <p className="text-ui text-pencil mb-1">{detail.context}</p>
        <p className="text-ui">
          <strong>Decision:</strong> {detail.decision}
        </p>
        {detail.resolvedAt && (
          <p className="text-ui text-pencil">Resolved: {new Date(detail.resolvedAt).toLocaleDateString()}</p>
        )}
      </div>

      {detail.appeal ? (
        <div className="border border-rule bg-sheet rounded-card p-4">
          <p className="font-semibold">{APPEAL_TEXT.already}</p>
          <p className="text-ui text-pencil mt-1">
            Status:{" "}
            <span
              className={`inline-flex rounded-pill px-2 py-0.5 font-medium ${
                detail.appeal.status === "approved"
                  ? "border border-rule-strong text-ink"
                  : detail.appeal.status === "rejected"
                    ? "bg-destructive/10 text-destructive"
                    : "bg-amber-tint text-amber-ink"
              }`}
            >
              {appealStatusLabel(detail.appeal.status)}
            </span>
          </p>
        </div>
      ) : (
        <AppealForm type={type} resolutionId={detail.id} />
      )}
    </div>
  );
}
