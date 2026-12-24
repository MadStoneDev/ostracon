import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { ScrollView } from "react-native";
import { TopBar } from "@/components/TopBar";
import { EmptyState, Loading, Row, Screen, Section } from "@/components/ui";
import { refreshEntitlements, useEntitlements } from "@/hooks/useEntitlements";
import { openPath } from "@/lib/open";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { PLUS_PERKS } from "@ostracon/shared/plus-perks";

/**
 * Settings › Ostracon+ (G.2): a supporter's perks and where each one is,
 * with a way there. Everyone else sees only "Coming soon": no prices, no
 * perks list, nothing to buy and no link to anywhere that sells it
 * (docs/mobile/STORE.md › Selling Ostracon+).
 */
export default function Plus() {
  const { api, userId } = useSession();
  const { plus, loaded } = useEntitlements();
  // Asked again on each visit: it may have started or ended since.
  useFocusEffect(
    useCallback(() => {
      void refreshEntitlements(api, userId);
    }, [api, userId]),
  );
  return (
    <Screen>
      <TopBar back title="Ostracon+" search={false} />
      {!loaded ? (
        <Loading />
      ) : !plus ? (
        <EmptyState title="Coming soon" />
      ) : (
        <ScrollView contentContainerStyle={{ padding: SPACE.screen, paddingBottom: 48 }}>
          <Section title="Your perks">
            {PLUS_PERKS.map((perk) => (
              <Row key={perk.title} link label={perk.title} detail={perk.where} onPress={perk.href ? () => openPath(perk.href) : undefined} />
            ))}
          </Section>
        </ScrollView>
      )}
    </Screen>
  );
}
