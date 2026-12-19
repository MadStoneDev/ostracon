import { useState } from "react";
import { Linking, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { IconCheck, IconChevronRight } from "@/components/icons";
import { Button, Field, Icon, Row, Section, Sheet, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { FONTS } from "@/theme/tokens";
import { HELP_COPY } from "@ostracon/shared/help";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { SUPPORT_LIMITS, SUPPORT_REASONS, validateSupportMessage, type SupportFieldErrors } from "@ostracon/shared/support";

/** "Contact us": the website's form, sent as you (no Turnstile: you're signed in). Help in the app, and the Contact screen outside it. */
export function ContactForm({ initialReason }: { initialReason?: string }) {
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
