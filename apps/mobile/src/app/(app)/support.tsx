import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { CrisisPanel } from "@/components/CrisisPanel";
import { IconCheck, IconChevronDown, IconChevronRight } from "@/components/icons";
import { KeyboardScroll } from "@/components/Keyboard";
import { TopBar } from "@/components/TopBar";
import { Button, Card, Divider, Field, Icon, Row, Screen, Section, Sheet, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { openWebsite } from "@/lib/open";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, SPACE } from "@/theme/tokens";
import { HELP_COPY, HELP_FAQS, HELP_LINKS, helpAnswerText, type HelpPart } from "@ostracon/shared/help";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import {
  SUPPORT_LIMITS,
  SUPPORT_REASONS,
  validateSupportMessage,
  type SupportFieldErrors,
} from "@ostracon/shared/support";

/** A link in Help: site pages open on the website (the policies), mail and phone in their apps. */
function openHelpLink(href: string) {
  if (href.startsWith("/")) openWebsite(href);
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

/** "Contact us": the website's form, sent as you (no Turnstile: you're signed in). */
function ContactForm({ initialReason }: { initialReason?: string }) {
  const { api, account, profile } = useSession();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [username, setUsername] = useState(account.username ?? "");
  const [email, setEmail] = useState(account.email ?? "");
  const [reason, setReason] = useState(SUPPORT_REASONS.some((r) => r.value === initialReason) ? initialReason! : "");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<SupportFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [picking, setPicking] = useState(false);
  const reasonLabel = SUPPORT_REASONS.find((r) => r.value === reason)?.label;

  async function send() {
    const input = { name, username, email, reason, message };
    const checked = validateSupportMessage(input);
    if (!checked.ok) {
      setErrors(checked.errors);
      setError("Please check the highlighted fields.");
      return;
    }
    setErrors({});
    setError(null);
    setBusy(true);
    try {
      await api.post("/api/support", input);
      haptics.light();
      setSent(true);
      setMessage("");
    } catch (e) {
      const fields = e instanceof ApiError ? (e.body as { fieldErrors?: SupportFieldErrors } | undefined)?.fieldErrors : undefined;
      if (fields) setErrors(fields);
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Txt variant="heading" accessibilityRole="header">
          {HELP_COPY.contactTitle}
        </Txt>
        <Txt variant="small" tone="pencil">
          {HELP_COPY.contactIntro}{" "}
          <Txt
            variant="small"
            tone="coral"
            accessibilityRole="link"
            onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            style={{ fontFamily: FONTS.sansSemibold }}
          >
            {SUPPORT_EMAIL}
          </Txt>
          .
        </Txt>
      </View>

      {sent ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }} accessibilityLiveRegion="polite">
          <Icon icon={IconCheck} size={18} tone="coral" />
          <Txt variant="small" style={{ flex: 1 }}>
            {HELP_COPY.contactSent}
          </Txt>
        </View>
      ) : null}

      <Field label="Name" value={name} onChangeText={setName} maxLength={SUPPORT_LIMITS.name} error={errors.name} autoComplete="name" />
      <Field
        label="Username (optional)"
        value={username}
        onChangeText={setUsername}
        maxLength={SUPPORT_LIMITS.username + 1}
        autoCapitalize="none"
        error={errors.username}
      />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        maxLength={SUPPORT_LIMITS.email}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        error={errors.email}
      />
      <Section title="Reason">
        <Row
          label={reasonLabel ?? "Choose a reason"}
          tone={reasonLabel ? "ink" : "coral"}
          right={<Icon icon={IconChevronRight} tone="pencil" />}
          onPress={() => setPicking(true)}
        />
      </Section>
      {errors.reason ? (
        <Txt variant="small" tone="danger" accessibilityRole="alert">
          {errors.reason}
        </Txt>
      ) : null}
      <Field
        label="Message"
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={SUPPORT_LIMITS.message}
        error={errors.message}
        style={{ minHeight: 140, textAlignVertical: "top" }}
      />
      {error ? (
        <Txt variant="small" tone="danger" accessibilityRole="alert">
          {error}
        </Txt>
      ) : null}
      <Button label="Send message" kind="coral" size="lg" loading={busy} onPress={send} />

      <Sheet open={picking} onClose={() => setPicking(false)} title="Reason">
        {SUPPORT_REASONS.map((r) => (
          <Row
            key={r.value}
            label={r.label}
            tone={reason === r.value ? "coral" : "ink"}
            right={reason === r.value ? <Icon icon={IconCheck} size={20} tone="coral" /> : undefined}
            onPress={() => {
              haptics.selection();
              setReason(r.value);
              setPicking(false);
            }}
          />
        ))}
      </Sheet>
    </View>
  );
}
