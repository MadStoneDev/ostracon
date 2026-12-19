import { APPEAL_TEXT } from "@ostracon/shared/appeals";
import { AppealsList } from "@/components/AppealsList";
import { TopBar } from "@/components/TopBar";
import { webOnly } from "@/components/WebOnly";

/** Settings › Appeals: the same list as src/app/appeal, with the app's bars (F.37). */
export default webOnly("appeals", APPEAL_TEXT.title, function Appeals() {
  return <AppealsList base="/appeals" header={<TopBar back title={APPEAL_TEXT.title} search={false} />} />;
});
