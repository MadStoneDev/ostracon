import { APPEAL_TEXT } from "@ostracon/shared/appeals";
import { AppealsList } from "@/components/AppealsList";
import { PlainHeader } from "@/components/PlainHeader";

export default function Appeals() {
  return <AppealsList base="/appeal" header={<PlainHeader title={APPEAL_TEXT.title} fallback="/" />} />;
}
