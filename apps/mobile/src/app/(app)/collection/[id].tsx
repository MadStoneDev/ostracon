import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, FlatList, RefreshControl, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { collectionsApi, type CollectionPage } from "@/api/plus";
import { IconBookmark, IconX } from "@/components/icons";
import { CollectionNameForm } from "@/components/NewCollection";
import { SavedCard } from "@/components/SavedCard";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Button, EmptyState, ErrorNote, IconButton, Loading, Screen, Sheet, Txt } from "@/components/ui";
import { closeScreen } from "@/lib/nav";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { COLLECTIONS_COPY, collectionCountLabel } from "@ostracon/shared/collections";
import { SAVED_COPY, savedCardText, savedEmptyText } from "@ostracon/shared/saved";

/** Pages of only hidden or deleted posts to skip before showing what's left. */
const MAX_EMPTY_PAGES = 4;

/**
 * One of your collections (Ostracon+, the web's /profile/saved/:id): its
 * posts, rename, delete, and an X on each to take it out (it stays saved).
 * Nobody else can open it. Read-only once Ostracon+ has ended.
 */
export default function CollectionScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const toast = useToast();
  const [page, setPage] = useState<CollectionPage | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const busy = useRef(false);

  const fetchPage = useCallback(
    async (from: string | null) => {
      let r = await collectionsApi.get(api, id, from);
      for (let i = 0; i < MAX_EMPTY_PAGES && r.items.length === 0 && r.nextCursor; i++) r = await collectionsApi.get(api, id, r.nextCursor);
      return r;
    },
    [api, id],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      setPage(await fetchPage(null));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setMissing(true);
      else setError(friendlyError(e));
    }
  }, [fetchPage]);

  // Again each time it comes into view (a post added or unsaved meanwhile).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function more() {
    if (!page?.nextCursor || busy.current) return;
    busy.current = true;
    try {
      const r = await fetchPage(page.nextCursor);
      setPage((p) => p && { ...r, items: [...p.items, ...r.items.filter((x) => !p.items.some((y) => y.postId === x.postId))] });
    } catch {
      // Try again on the next scroll.
    } finally {
      busy.current = false;
    }
  }

  async function take(postId: string) {
    try {
      await collectionsApi.take(api, id, postId);
      setPage((p) => p && { ...p, total: Math.max(0, p.total - 1), items: p.items.filter((x) => x.postId !== postId) });
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  function confirmDelete() {
    const text = COLLECTIONS_COPY.deleteConfirm;
    Alert.alert(text.title, text.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: text.confirm,
        style: "destructive",
        onPress: () =>
          collectionsApi
            .remove(api, id)
            .then(() => closeScreen("/saved"))
            .catch((e) => toast(friendlyError(e))),
      },
    ]);
  }

  if (!page) {
    return (
      <Screen>
        <TopBar back title={COLLECTIONS_COPY.title} search={false} />
        {missing ? (
          <EmptyState title="This collection isn't available" action={<Button label={SAVED_COPY.link} kind="secondary" onPress={() => router.replace("/saved")} />} />
        ) : error ? (
          <ErrorNote message={error} onRetry={() => void load()} />
        ) : (
          <Loading />
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar back title={SAVED_COPY.link} search={false} />
      <FlatList
        data={page.items}
        keyExtractor={(i) => i.postId}
        contentContainerStyle={{ paddingBottom: 48 }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 16, paddingBottom: 14, gap: 10 }}>
            <View style={{ gap: 2 }}>
              <Txt variant="title" accessibilityRole="header">
                {page.name}
              </Txt>
              <Txt variant="meta">{collectionCountLabel(page.total)}</Txt>
            </View>
            {page.readOnly ? (
              <Txt variant="meta">{COLLECTIONS_COPY.readOnly}</Txt>
            ) : (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Button label={COLLECTIONS_COPY.rename} kind="secondary" size="sm" onPress={() => setRenaming(true)} />
                <Button label={COLLECTIONS_COPY.deleteConfirm.confirm} kind="secondary" size="sm" onPress={confirmDelete} />
              </View>
            )}
            {error ? <ErrorNote message={error} onRetry={() => void load()} /> : null}
          </View>
        }
        ListEmptyComponent={
          <View style={{ marginHorizontal: SPACE.screen, borderRadius: RADII.card, backgroundColor: c.sand, paddingVertical: 32 }}>
            <EmptyState
              icon={IconBookmark}
              title={page.total === 0 && !page.nextCursor ? COLLECTIONS_COPY.empty : savedEmptyText({ total: page.total, hasMore: !!page.nextCursor })}
            />
          </View>
        }
        renderItem={({ item }) => (
          <SavedCard
            item={item}
            action={
              page.readOnly ? undefined : (
                <IconButton
                  icon={IconX}
                  size={18}
                  tone="pencil"
                  label={`${COLLECTIONS_COPY.remove}: ${savedCardText(item).heading}`}
                  onPress={() => void take(item.postId)}
                />
              )
            }
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={c.pencil}
          />
        }
      />
      <Sheet open={renaming} onClose={() => setRenaming(false)} title={COLLECTIONS_COPY.rename}>
        <View style={{ paddingHorizontal: SPACE.screen, paddingBottom: 8 }}>
          {renaming ? (
            <CollectionNameForm
              initial={page.name}
              submit="Save"
              onSave={async (as, name) => {
                await collectionsApi.rename(as, id, name);
                setRenaming(false);
                await load();
              }}
            />
          ) : null}
        </View>
      </Sheet>
    </Screen>
  );
}
