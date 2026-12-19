import { APPEAL_TEXT } from "@ostracon/shared/appeals";
import { AppealForm } from "@/components/AppealForm";
import { TopBar } from "@/components/TopBar";
import { webOnly } from "@/components/WebOnly";

export default webOnly("appeals", APPEAL_TEXT.submitTitle, function AppealDecision() {
  return <AppealForm header={<TopBar back title={APPEAL_TEXT.submitTitle} search={false} />} />;
});
