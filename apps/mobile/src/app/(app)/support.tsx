import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { CrisisPanel } from "@/components/CrisisPanel";
import { IconChevronDown, IconChevronRight } from "@/components/icons";
import { ContactForm } from "@/components/ContactForm";
import { KeyboardScroll } from "@/components/Keyboard";
import { TopBar } from "@/components/TopBar";
import { Card, Divider, Icon, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { openPath } from "@/lib/open";
import { useColors } from "@/theme/theme";
import { FONTS, SPACE } from "@/theme/tokens";
import { HELP_COPY, HELP_FAQS, HELP_LINKS, helpAnswerText, type HelpPart } from "@ostracon/shared/help";

/** A link in Help: the policies on their own screens, mail and phone in their apps. */
function openHelpLink(href: string) {
  if (href.startsWith("/")) openPath(href);
  else Linking.openURL(href);
}

/**
 * Help (the website's /support, F.27), in the app: crisis lines first
 * (someone looking for help shouldn't scroll), the common questions, and
 * a contact form that emails the team (POST /api/support). The words are
 * the website's (packages/shared/src/help.ts). "Need help now?" (/help)
 * stays one tap away from the drawer and Settings too.
 * `?reason=age` picks the form's reason.
 */
export default function Support() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const c = useColors();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Screen>
      <TopBar back title="Help" search={false} notifications={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 22, paddingBottom: 56 }}>
        <View style={{ gap: 4 }}>
          <Txt variant="title" accessibilityRole="header">
            {HELP_COPY.title}
          </Txt>
          <Txt variant="small" tone="pencil">
            {HELP_COPY.intro}
          </Txt>
        </View>

        {/* Crisis resources first. */}
        <View style={{ gap: 8 }}>
          <Txt variant="heading" accessibilityRole="header">
            {HELP_COPY.crisisTitle}
          </Txt>
          <Txt variant="small" tone="pencil">
            {HELP_COPY.crisisBody}
          </Txt>
          <CrisisPanel context="help" />
        </View>

        <View style={{ gap: 8 }}>
          <Txt variant="heading" accessibilityRole="header">
            {HELP_COPY.faqTitle}
          </Txt>
          <Card style={{ padding: 0, overflow: "hidden" }}>
            {HELP_FAQS.map((f, i) => {
              const expanded = open === f.q;
              return (
                <View key={f.q}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setOpen(expanded ? null : f.q);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    accessibilityHint={expanded ? undefined : helpAnswerText(f.a)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      minHeight: 52,
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      backgroundColor: pressed ? c.sand : "transparent",
                    })}
                  >
                    <Txt variant="uiStrong" style={{ flex: 1 }}>
                      {f.q}
                    </Txt>
                    <Icon icon={expanded ? IconChevronDown : IconChevronRight} size={18} tone="pencil" />
                  </Pressable>
                  {expanded ? (
                    <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
                      <Answer parts={f.a} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </View>

        <ContactForm initialReason={reason} />

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
          {HELP_LINKS.map((l) => (
            <Txt
              key={l.href}
              variant="small"
              tone="coral"
              accessibilityRole="link"
              onPress={() => openHelpLink(l.href)}
              style={{ fontFamily: FONTS.sansSemibold, paddingVertical: 10 }}
            >
              {l.text}
            </Txt>
          ))}
        </View>
      </KeyboardScroll>
    </Screen>
  );
}

function Answer({ parts }: { parts: readonly HelpPart[] }) {
  return (
    <Txt variant="small" tone="pencil">
      {parts.map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <Txt
            key={i}
            variant="small"
            tone="coral"
            accessibilityRole="link"
            onPress={() => openHelpLink(p.href)}
            style={{ fontFamily: FONTS.sansSemibold }}
          >
            {p.text}
          </Txt>
        ),
      )}
    </Txt>
  );
}
