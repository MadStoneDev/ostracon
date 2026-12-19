import { webOnly } from "@/components/WebOnly";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { unblock, unmute } from "@/api/people";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Avatar, Button, Loading, Screen, Section, Txt } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";
import { PEOPLE_LISTS, peopleSectionTitle } from "@ostracon/shared/account-copy";

type P = { id: string; username: string; display_name: string | null; avatar_url: string | null };

/** Blocked and muted people, with Unblock / Unmute. */
function People() {
  const { supabase, api, userId } = useSession();
  const toast = useToast();
  const [blocked, setBlocked] = useState<P[] | null>(null);
  const [muted, setMuted] = useState<P[]>([]);

  useEffect(() => {
    Promise.all([
      supabase.from("blocked_users").select("blocked_id").eq("blocker_id", userId),
      supabase.from("muted_users").select("muted_id").eq("muter_id", userId),
    ]).then(async ([b, m]) => {
      const bIds = ((b.data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id);
      const mIds = ((m.data ?? []) as { muted_id: string }[]).map((r) => r.muted_id);
      const ids = [...new Set([...bIds, ...mIds])];
      const { data } = ids.length ? await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ids) : { data: [] };
      const by = new Map(((data ?? []) as P[]).map((p) => [p.id, p]));
      setBlocked(bIds.map((i) => by.get(i)).filter((p): p is P => !!p));
      setMuted(mIds.map((i) => by.get(i)).filter((p): p is P => !!p));
    });
  }, [supabase, userId]);

  function row(p: P, list: typeof PEOPLE_LISTS.blocked | typeof PEOPLE_LISTS.muted, run: () => Promise<unknown>, after: () => void) {
    const action = list.action;
    return (
      <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12 }}>
        <Avatar uri={p.avatar_url} name={p.username} size={36} />
        <View style={{ flex: 1 }}>
          <Txt variant="uiStrong">{personName(p.display_name, p.username)}</Txt>
        </View>
        <Button
          label={action}
          size="sm"
          kind="secondary"
          accessibilityLabel={`${action} ${personName(p.display_name, p.username)}`}
          onPress={() =>
            run()
              .then(() => {
                after();
                toast(list.done(personName(p.display_name, p.username)));
              })
              .catch(() => toast(PEOPLE_LISTS.failed))
          }
        />
      </View>
    );
  }

  return (
    <Screen>
      <TopBar back title="Blocked & muted people" search={false} />
      {blocked === null ? (
        <Loading />
      ) : (
        <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 20 }}>
          <Section title={peopleSectionTitle(PEOPLE_LISTS.blocked.title, blocked.length)} footer={PEOPLE_LISTS.blocked.footer}>
            {blocked.length ? (
              blocked.map((p) => row(p, PEOPLE_LISTS.blocked, () => unblock(api, p.id), () => setBlocked((l) => l?.filter((x) => x.id !== p.id) ?? null)))
            ) : (
              <Txt variant="ui" tone="pencil" style={{ padding: 16 }}>
                {PEOPLE_LISTS.blocked.empty}
              </Txt>
            )}
          </Section>
          <Section title={peopleSectionTitle(PEOPLE_LISTS.muted.title, muted.length)} footer={PEOPLE_LISTS.muted.footer}>
            {muted.length ? (
              muted.map((p) => row(p, PEOPLE_LISTS.muted, () => unmute(api, p.id), () => setMuted((l) => l.filter((x) => x.id !== p.id))))
            ) : (
              <Txt variant="ui" tone="pencil" style={{ padding: 16 }}>
                {PEOPLE_LISTS.muted.empty}
              </Txt>
            )}
          </Section>
        </ScrollView>
      )}
    </Screen>
  );
}

export default webOnly("people", "Blocked & muted people", People);
