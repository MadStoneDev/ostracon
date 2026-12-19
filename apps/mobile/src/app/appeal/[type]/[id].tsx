import { APPEAL_TEXT } from "@ostracon/shared/appeals";
import { AppealForm } from "@/components/AppealForm";
import { PlainHeader } from "@/components/PlainHeader";

export default function AppealDecision() {
  return <AppealForm edges={["top", "bottom"]} header={<PlainHeader title={APPEAL_TEXT.submitTitle} fallback="/appeal" />} />;
}
