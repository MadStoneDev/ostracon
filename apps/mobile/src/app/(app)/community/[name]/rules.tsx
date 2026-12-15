import { router } from "expo-router";
import { useState } from "react";
import { communityAdmin } from "@/api/community-admin";
import type { Community } from "@/api/communities";
import { friendlyError } from "@/api/http";
import { RulesFields } from "@/components/CommunityFields";
import { KeyboardScroll } from "@/components/Keyboard";
import { ManagedScreen, forgetCommunity, useManagedCommunity } from "@/components/ManagedCommunity";
import { useToast } from "@/components/toast";
import { Button, ErrorNote, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { cleanCommunityRules, type EditableRule } from "@ostracon/shared/community-admin";
import { parseCommunityRules } from "@ostracon/shared/community-rules";

/** A community's rules (PATCH /api/communities/:name `rules`), as the website's rules editor. */
export default function CommunityRules() {
  const { name, head } = useManagedCommunity();
  return (
    <ManagedScreen title="Rules" head={head}>
      {({ community }) => <RulesForm key={community.id} community={community} name={name} onSaved={() => head.refresh()} />}
    </ManagedScreen>
  );
}

function RulesForm({ community, name, onSaved }: { community: Community; name: string; onSaved: () => void }) {
  const { api, userId } = useSession();
  const toast = useToast();
  const [rules, setRules] = useState<EditableRule[]>(() =>
    parseCommunityRules(community.rules).map((r) => ({ title: r.title, description: r.description ?? "" })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const cleaned = cleanCommunityRules(rules);
    if (!cleaned.ok) return setError(cleaned.problem);
    setBusy(true);
    try {
      await communityAdmin.update(api, name, { rules: cleaned.rules });
      haptics.success();
      forgetCommunity(userId, name);
      onSaved();
      toast("Rules saved");
      router.back();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 16, paddingBottom: 48 }}>
      <Txt variant="ui" tone="pencil">
        Shown on the community's Rules tab. Each rule needs a title and what it means.
      </Txt>
      <RulesFields rules={rules} onChange={setRules} />
      {error ? <ErrorNote message={error} /> : null}
      <Button label="Save rules" size="lg" full loading={busy} onPress={save} />
    </KeyboardScroll>
  );
}
