import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { ApiError, friendlyError, type Api } from "@/api/http";
import { WEBSITE_URL } from "@/config";
import { termsAcceptBody } from "@/lib/refusal";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";
import { IconExternalLink } from "./icons";
import { TermsCheck } from "./TermsCheck";
import { Button, Card, Row, Txt } from "./ui";
import { TERMS_UPDATE } from "@ostracon/shared/account-copy";

type TermsState = {
  termsVersion: string | null;
  privacyVersion: string | null;
  termsUrl: string;
  privacyUrl: string;
};

const DEFAULTS: TermsState = { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, termsUrl: "/terms-of-service", privacyUrl: "/privacy-policy" };

/** A same-site path from the server, as a website URL (anything else: the default page). */
function pageUrl(path: unknown, fallback: string): string {
  const p = typeof path === "string" && path.startsWith("/") && !path.startsWith("//") ? path : fallback;
  return `${WEBSITE_URL}${p}`;
}

/**
 * The current Terms of Service and Privacy Policy: GET /api/account/terms
 * for the versions the server wants, links to read both, and
 * POST /api/account/terms to accept exactly those versions (a 409 means
 * they changed meanwhile: show the new ones). Used by the gate and when a
 * request is refused with `terms_required`.
 */
export function TermsForm({
  api,
  versions,
  onDone,
  onSignOut,
  onCancel,
}: {
  api: Api;
  /** Versions from a `terms_required` refusal, if there was one. */
  versions?: { termsVersion: string | null; privacyVersion: string | null };
  onDone: () => void | Promise<void>;
  onSignOut: () => void;
  onCancel?: () => void;
}) {
  const [terms, setTerms] = useState<TermsState>({
    ...DEFAULTS,
    ...(versions?.termsVersion && versions.privacyVersion ? { termsVersion: versions.termsVersion, privacyVersion: versions.privacyVersion } : {}),
  });
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .get<Partial<TermsState> & { accepted?: boolean }>("/api/account/terms")
      .then((r) => {
        if (!live) return;
        setTerms((t) => ({
          termsVersion: r.termsVersion ?? t.termsVersion,
          privacyVersion: r.privacyVersion ?? t.privacyVersion,
          termsUrl: r.termsUrl ?? t.termsUrl,
          privacyUrl: r.privacyUrl ?? t.privacyUrl,
        }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);

  async function accept() {
    if (!accepted) {
      setError("Please tick the box to accept the Terms and Privacy Policy.");
      return;
    }
    const body = termsAcceptBody(terms);
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/account/terms", body);
      await onDone();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setTerms((t) => ({
          ...t,
          termsVersion: typeof e.body.termsVersion === "string" ? e.body.termsVersion : t.termsVersion,
          privacyVersion: typeof e.body.privacyVersion === "string" ? e.body.privacyVersion : t.privacyVersion,
        }));
        setAccepted(false);
        setError("The Terms were just updated again. Please take another look, then accept.");
      } else setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 18 }}>
      <Txt variant="title" accessibilityRole="header">
        {TERMS_UPDATE.title}
      </Txt>
      <Txt variant="ui" tone="pencil">
        The Terms of Service and Privacy Policy have changed. Please read them and accept to keep using Ostracon.
      </Txt>
      <Card style={{ padding: 0 }}>
        <Row
          icon={IconExternalLink}
          label="Terms of Service"
          detail={terms.termsVersion ? `Version ${terms.termsVersion}` : undefined}
          onPress={() => WebBrowser.openBrowserAsync(pageUrl(terms.termsUrl, DEFAULTS.termsUrl))}
        />
        <Row
          icon={IconExternalLink}
          label="Privacy Policy"
          detail={terms.privacyVersion ? `Version ${terms.privacyVersion}` : undefined}
          onPress={() => WebBrowser.openBrowserAsync(pageUrl(terms.privacyUrl, DEFAULTS.privacyUrl))}
        />
      </Card>
      <TermsCheck checked={accepted} onChange={setAccepted} />
      {error ? (
        <Txt variant="small" tone="danger" accessibilityRole="alert">
          {error}
        </Txt>
      ) : null}
      <Button label={TERMS_UPDATE.accept} size="lg" full loading={busy} disabled={!accepted} onPress={accept} />
      {onCancel ? <Button label="Not now" kind="ghost" onPress={onCancel} style={{ alignSelf: "center" }} /> : null}
      <Button label={TERMS_UPDATE.signOut} kind="ghost" onPress={onSignOut} style={{ alignSelf: "center" }} />
    </View>
  );
}
