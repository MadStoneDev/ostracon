import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { friendlyError } from "@/api/http";
import { collectionsApi } from "@/api/plus";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";
import { COLLECTIONS_COPY, collectionCountLabel, type Collection } from "@ostracon/shared/collections";
import { IconCheck } from "./icons";
import { NewCollection } from "./NewCollection";
import { useToast } from "./toast";
import { ErrorNote, Icon, Loading, Sheet, Txt } from "./ui";

/**
 * Add to collection (Ostracon+), from a post's menu: tap a collection to put
 * the post in or take it out. Adding a post saves it.
 */
export function CollectionSheet({
  postId,
  open,
  onClose,
  onSaved,
}: {
  postId: string;
  open: boolean;
  onClose: () => void;
  /** The post is now in Saved. */
  onSaved?: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={COLLECTIONS_COPY.add}>
      {/* Mounted only while open, so it always starts from what's saved. */}
      {open ? <Picker postId={postId} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function Picker({ postId, onSaved }: { postId: string; onSaved?: () => void }) {
  const c = useColors();
  const { api } = useSession();
  const toast = useToast();
  const [collections, setCollections] = useState<Collection[] | null>(null);
  const [inside, setInside] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    collectionsApi
      .forPost(api, postId)
      .then((r) => {
        if (!live) return;
        setCollections(r.collections);
        setInside(new Set(r.containing));
      })
      .catch((e) => live && setError(friendlyError(e)));
    return () => {
      live = false;
    };
  }, [api, postId, attempt]);

  async function toggle(id: string, on: boolean) {
    setBusy(true);
    haptics.selection();
    try {
      await (on ? collectionsApi.add(api, id, postId) : collectionsApi.take(api, id, postId));
      setInside((prev) => {
        const next = new Set(prev);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      });
      setCollections((prev) => prev && prev.map((x) => (x.id === id ? { ...x, count: Math.max(0, x.count + (on ? 1 : -1)) } : x)));
      if (on) onSaved?.();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <ErrorNote
        message={error}
        onRetry={() => {
          setError(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (!collections) return <Loading />;

  return (
    <View style={{ paddingHorizontal: SPACE.screen, paddingBottom: 8, gap: 12 }}>
      <Txt variant="meta">{COLLECTIONS_COPY.private}</Txt>
      {collections.length ? (
        <View>
          {collections.map((x) => {
            const on = inside.has(x.id);
            return (
              <Pressable
                key={x.id}
                disabled={busy}
                onPress={() => void toggle(x.id, !on)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: busy }}
                accessibilityLabel={`${x.name}, ${collectionCountLabel(x.count)}`}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, opacity: pressed ? 0.7 : 1 })}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: on ? c.ink : c.ruleStrong,
                    backgroundColor: on ? c.ink : "transparent",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {on ? <Icon icon={IconCheck} size={16} color={c.paper} /> : null}
                </View>
                <Txt style={{ flex: 1 }} numberOfLines={1}>
                  {x.name}
                </Txt>
                <Txt variant="meta">{collectionCountLabel(x.count)}</Txt>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <NewCollection
        onCreated={(made) => {
          setCollections((prev) => [...(prev ?? []), made]);
          void toggle(made.id, true);
        }}
      />
    </View>
  );
}
