import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { friendlyError } from "@/api/http";
import { scheduledApi } from "@/api/plus";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, SPACE } from "@/theme/tokens";
import { draftContext } from "@ostracon/shared/profile-tabs";
import { SCHEDULED_COPY, scheduledTimeLabel, type ScheduledPage, type ScheduledPost } from "@ostracon/shared/scheduled";
import { IconCalendarClock, IconDots, IconPencil, IconX } from "./icons";
import { ScheduleSheet } from "./ScheduleSheet";
import { useToast } from "./toast";
import { ActionMenu, Button, Card, Divider, ErrorNote, Icon, IconButton, Txt } from "./ui";

/**
 * Scheduled, at the top of Drafts (PlusSchedule.dc.html, as the web's):
 * every post, thread and chapter waiting to go up, soonest first, to edit,
 * move to another time or cancel. Not there when nothing is waiting. Someone
 * whose Ostracon+ has ended can still edit and cancel; the server refuses a
 * new time.
 */
export function ScheduledList({
  reloadKey,
  onCount,
  onCancelled,
}: {
  /** Changes when the list should be read again (Drafts back in view, or pulled). */
  reloadKey: string;
  onCount: (n: number) => void;
  /** One is a draft now. */
  onCancelled: () => void;
}) {
  const c = useColors();
  const { api } = useSession();
  const toast = useToast();
  const [page, setPage] = useState<ScheduledPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<ScheduledPost | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  // From the list, so trying again after a refusal sends the post as it is now.
  const moving = page?.scheduled.find((p) => p.id === movingId) ?? null;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /** Only the latest read counts (a change made while one was running). */
  const reads = useRef(0);

  const load = useCallback(async () => {
    const mine = ++reads.current;
    try {
      const fresh = await scheduledApi.list(api, null);
      if (reads.current !== mine) return;
      setPage(fresh);
      setError(null);
    } catch (e) {
      if (reads.current === mine) setError(friendlyError(e));
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const count = page?.scheduled.length ?? 0;
  useEffect(() => onCount(count), [count, onCount]);

  async function more() {
    if (!page?.nextCursor || busy) return;
    setBusy(true);
    try {
      const r = await scheduledApi.list(api, page.nextCursor);
      setPage((p) => p && { ...r, scheduled: [...p.scheduled, ...r.scheduled.filter((x) => !p.scheduled.some((y) => y.id === x.id))] });
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmCancel(post: ScheduledPost) {
    const text = SCHEDULED_COPY.cancelConfirm;
    Alert.alert(text.title, text.body, [
      { text: "Keep it", style: "cancel" },
      {
        text: text.confirm,
        onPress: () =>
          scheduledApi
            .cancel(api, post.id, post.revision)
            .then(() => {
              toast(SCHEDULED_COPY.cancelled);
              onCancelled();
            })
            .catch((e) => toast(friendlyError(e)))
            // Either way, show what's there now (it may have gone up meanwhile).
            .finally(() => void load()),
      },
    ]);
  }

  async function move(at: Date) {
    if (!moving) return;
    setBusy(true);
    setFailed(null);
    try {
      await scheduledApi.move(api, moving.id, at.toISOString(), moving.revision);
      setMovingId(null);
      toast(SCHEDULED_COPY.rescheduled);
      await load();
    } catch (e) {
      setFailed(friendlyError(e));
      void load();
    } finally {
      setBusy(false);
    }
  }

  if (!page) return error ? <ErrorNote message={error} onRetry={() => void load()} /> : null;
  if (!page.scheduled.length) return null;
  const nameOf = (p: ScheduledPost) => p.title || p.excerpt || "Untitled";
  // A scheduled post opens in Write as itself: saving keeps its time.
  const edit = (p: ScheduledPost) => router.push({ pathname: "/write", params: { edit: p.id } });

  return (
    <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 14, paddingBottom: 6, gap: 8 }}>
      <Txt variant="label" accessibilityRole="header">
        {SCHEDULED_COPY.heading(page.total)}
      </Txt>
      <Txt variant="meta">{SCHEDULED_COPY.note}</Txt>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {page.scheduled.map((p, i) => {
          const context = [draftContext(p), p.communityName].filter(Boolean).join(" · ");
          return (
            <View key={p.id}>
              {i > 0 ? <Divider /> : null}
              <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 4 }}>
                <Pressable
                  onPress={() => edit(p)}
                  accessibilityRole="button"
                  accessibilityLabel={`${nameOf(p)}, ${scheduledTimeLabel(p.scheduledFor)}, ${context}. Opens it in Write`}
                  style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 2, paddingLeft: 16, paddingRight: 8, paddingVertical: 12, backgroundColor: pressed ? c.sand : "transparent" })}
                >
                  <Txt style={{ fontFamily: FONTS.serifMedium, fontSize: 18 }} numberOfLines={1}>
                    {nameOf(p)}
                  </Txt>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Icon icon={IconCalendarClock} size={15} tone="pencil" />
                    <Txt variant="small">{scheduledTimeLabel(p.scheduledFor)}</Txt>
                  </View>
                  <Txt variant="meta" numberOfLines={1}>
                    {context}
                  </Txt>
                </Pressable>
                <IconButton icon={IconDots} label={`Options for ${nameOf(p)}`} tone="pencil" size={20} onPress={() => setMenuFor(p)} />
              </View>
            </View>
          );
        })}
      </Card>
      {page.nextCursor ? <Button label="Load more" kind="secondary" size="sm" loading={busy} onPress={() => void more()} /> : null}
      <ActionMenu
        open={!!menuFor}
        onClose={() => setMenuFor(null)}
        items={
          menuFor
            ? [
                { label: SCHEDULED_COPY.edit, icon: IconPencil, onPress: () => edit(menuFor) },
                {
                  label: SCHEDULED_COPY.reschedule,
                  icon: IconCalendarClock,
                  onPress: () => {
                    setFailed(null);
                    setMovingId(menuFor.id);
                  },
                },
                { label: SCHEDULED_COPY.cancel, icon: IconX, onPress: () => confirmCancel(menuFor) },
              ]
            : []
        }
      />
      <ScheduleSheet
        open={!!moving}
        title={SCHEDULED_COPY.reschedule}
        submit="Save"
        value={moving ? new Date(moving.scheduledFor) : null}
        busy={busy}
        failed={failed}
        onClose={() => setMovingId(null)}
        onPick={(at) => void move(at)}
      />
    </View>
  );
}
