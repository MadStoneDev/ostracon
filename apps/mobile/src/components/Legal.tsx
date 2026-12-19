import { useCallback, useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { createApi } from "@/api/http";
import { Button, Sheet, Txt } from "@/components/ui";
import { SPACE } from "@/theme/tokens";
import { LEGAL_DOCS, parseLegalDoc, type LegalBlock, type LegalDoc, type LegalDocKey } from "@ostracon/shared/legal-docs";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";

const api = createApi(async () => null);
/** The server's copy, once it has answered in this run of the app. */
const current = new Map<LegalDocKey, LegalDoc>();

/**
 * The Terms or the Privacy Policy (packages/shared/src/legal-docs.ts), in
 * the app (F.37). Starts with the copy in this build and replaces it with
 * the server's (GET /api/legal/:doc), which is newer when the Terms changed
 * since; if that can't be checked, it says so.
 */
export function LegalText({ doc, onSitePath }: { doc: LegalDocKey; onSitePath: (path: string) => void }) {
  const [text, setText] = useState<LegalDoc>(() => current.get(doc) ?? LEGAL_DOCS[doc]);
  const [failed, setFailed] = useState(false);

  const check = useCallback(async () => {
    try {
      const fresh = parseLegalDoc(await api.get<unknown>(`/api/legal/${doc}`), doc);
      if (!fresh) return setFailed(true);
      current.set(doc, fresh);
      setText(fresh);
      setFailed(false);
    } catch {
      setFailed(!current.has(doc));
    }
  }, [doc]);
  useEffect(() => {
    setText(current.get(doc) ?? LEGAL_DOCS[doc]);
    void check();
  }, [doc, check]);

  const open = (href: string) => (href.startsWith("/") ? onSitePath(href) : void Linking.openURL(href).catch(() => {}));
  return (
    <View style={{ gap: 24 }}>
      <View style={{ gap: 6 }}>
        <Txt variant="title" accessibilityRole="header">
          {text.title}
        </Txt>
        <Txt variant="meta">Last updated {text.lastUpdated}</Txt>
        {failed ? (
          <View style={{ gap: 8, alignItems: "flex-start" }}>
            <Txt variant="small" tone="pencil">
              Couldn't check for a newer version. This is the copy that came with the app.
            </Txt>
            <Button label="Check again" kind="secondary" size="sm" onPress={() => void check()} />
          </View>
        ) : null}
      </View>
      {text.sections.map((s) => (
        <View key={s.title} style={{ gap: 10 }}>
          <Txt variant="heading" accessibilityRole="header">
            {s.title}
          </Txt>
          {s.blocks.map((b, i) => (
            <Block key={i} block={b} open={open} />
          ))}
        </View>
      ))}
    </View>
  );
}

function Block({ block, open }: { block: LegalBlock; open: (href: string) => void }) {
  switch (block.type) {
    case "heading":
      return (
        <Txt variant="uiStrong" accessibilityRole="header">
          {block.text}
        </Txt>
      );
    case "text":
      return (
        <Txt variant="ui">
          {block.parts.map((p, i) =>
            typeof p === "string" ? (
              p
            ) : (
              <Txt key={i} variant="ui" tone="coral" accessibilityRole="link" onPress={() => open(p.href)}>
                {p.text}
              </Txt>
            ),
          )}
        </Txt>
      );
    case "list":
      return (
        <View style={{ gap: 6 }}>
          {block.items.map((item) => (
            <View key={item} style={{ flexDirection: "row", gap: 8 }}>
              <Txt variant="ui" tone="pencil" accessible={false}>
                •
              </Txt>
              <Txt variant="ui" style={{ flex: 1 }}>
                {item}
              </Txt>
            </View>
          ))}
        </View>
      );
  }
}

/**
 * The same text as a sheet, for screens outside the app's stack (sign-in,
 * setup, accepting new Terms) and inside other modals. Its link to the
 * support page writes to us instead: there's no screen to open from here.
 */
export function LegalSheet({ doc, onClose }: { doc: LegalDocKey | null; onClose: () => void }) {
  return (
    <Sheet open={doc !== null} onClose={onClose}>
      {doc ? (
        <View style={{ paddingHorizontal: SPACE.screen, paddingBottom: 24 }}>
          <LegalText doc={doc} onSitePath={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})} />
        </View>
      ) : null}
    </Sheet>
  );
}
