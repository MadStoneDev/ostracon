"use client";

import React, { useId, useState } from "react";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconBookmark,
  IconDots,
  IconFlag,
  IconLink,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import {
  applyViewerReaction,
  emptyReactionSummary,
  reactionAfterTap,
  type ReactionSummary,
} from "@ostracon/shared/reactions";
import { PROFILE_COLOUR_IDS, PROFILE_COLOURS } from "@ostracon/shared/profile-colours";
import { USERNAME_HINT } from "@ostracon/shared/usernames";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field, Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tabs, tabPanelId, tabId } from "@/components/ui/tabs";
import { Chip, CwChip, NsfwChip } from "@/components/ui/chip";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { SupporterBadge, VerifiedBadge } from "@/components/ui/badges";
import { ReactionBar } from "@/components/ui/reaction-bar";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import BottomNav from "@/components/ui/bottom-nav";
import TopBar from "@/components/ui/top-bar";
import { Logo } from "@/components/ui/logo";
import { AdminHeader, Pill, type Tone } from "@/components/admin/admin-ui";
import SlaTimer from "@/components/admin/sla-timer";

/**
 * /admin/design: every ui component, each shown in a day and a night panel
 * side by side. The panels force their theme with the .light / .dark class,
 * which works because the components only use the token colours. Menus,
 * sheets and toasts open in a portal, so they show in the app's current
 * theme (switch it in Settings → Appearance).
 */
export default function DesignShowcase() {
  return (
    <div className="flex flex-col gap-6 pb-10 font-sans">
      <AdminHeader
        title="Design system"
        description={
          <span className="block max-w-prose">
            Each component in day (paper) and night (lamplight). The source of truth is
            docs/design/DESIGN.md; tokens live in src/app/globals.css and components in
            src/components/ui. Menus, sheets and toasts open in the app&apos;s current theme.
          </span>
        }
      />

      <Row title="Colour tokens" render={() => <Swatches />} />
      <Row title="Type" render={() => <Type />} />
      <Row title="Buttons" render={() => <Buttons />} />
      <Row title="Inputs, textarea and labels" render={() => <Inputs />} />
      <Row title="Switch and segmented control" render={() => <Toggles />} />
      <Row title="Tabs" render={() => <TabsDemo />} />
      <Row title="Chips and tags" render={() => <Chips />} />
      <Row title="Avatars and badges" render={() => <People />} />
      <Row title="Reactions (three sets)" render={() => <Reactions />} />
      <Row title="Cards: press and pointer light" render={() => <Cards />} />
      <Row title="Menu, sheet and toast" render={() => <Overlays />} />
      <Row title="Top bar and bottom nav" render={() => <Shell />} />
      <Row title="Admin: pills and response timer" render={() => <AdminPieces />} />
    </div>
  );
}

/** One section: the same content in a day panel and a night panel. */
function Row({ title, render }: { title: string; render: () => React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-label uppercase text-pencil">{title}</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {(["light", "dark"] as const).map((theme) => (
          <div
            key={theme}
            className={cn(theme, "min-w-0 rounded-card-lg border border-rule bg-paper p-4 text-ink")}
          >
            <div className="mb-3 text-label uppercase text-pencil">
              {theme === "light" ? "Day · paper" : "Night · lamplight"}
            </div>
            {render()}
          </div>
        ))}
      </div>
    </section>
  );
}

const TOKENS: [string, string][] = [
  ["paper", "bg-paper"],
  ["sheet", "bg-sheet"],
  ["sand", "bg-sand"],
  ["rule", "bg-rule"],
  ["rule-strong", "bg-rule-strong"],
  ["ink", "bg-ink"],
  ["pencil", "bg-pencil"],
  ["coral", "bg-coral"],
  ["coral-tint", "bg-coral-tint"],
  ["coral-ink", "bg-coral-ink"],
  ["amber-tint", "bg-amber-tint"],
  ["amber-ink", "bg-amber-ink"],
];

function Swatches() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {TOKENS.map(([name, bg]) => (
        <div key={name} className="flex items-center gap-2">
          <span className={cn("size-9 shrink-0 rounded-field border border-rule", bg)} />
          <span className="text-ui-sm">{name}</span>
        </div>
      ))}
      <p className="col-span-full mt-1 text-ui-sm text-pencil">
        Text: ink and pencil on paper, sheet, sand, coral-tint; <span className="text-coral-ink">coral-ink</span> on
        paper and sheet only.
      </p>
    </div>
  );
}

function Type() {
  return (
    <div className="flex flex-col gap-3">
      <p className="font-reading text-display">Say the thing.</p>
      <p className="font-reading text-h1 font-medium">Heading one, Newsreader</p>
      <p className="font-reading text-title font-medium">Card title</p>
      <p className="font-reading text-body">
        Posts are set like pages: a reading serif at 19px with room to breathe.
      </p>
      <p className="font-reading text-body italic text-pencil">Italic, for asides.</p>
      <p className="text-ui-lg">Interface: Geist 15px for buttons and rows.</p>
      <p className="text-ui text-pencil">Secondary: pencil 14px for meta and counts.</p>
      <p className="text-label uppercase text-pencil">Label · 12px · tracked</p>
      <a href="#" className="text-ui text-coral-ink underline underline-offset-2">
        A coral-ink link
      </a>
    </div>
  );
}

function Buttons() {
  const [loading, setLoading] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button>Post</Button>
        <Button variant="accent">Join Ostracon</Button>
        <Button variant="secondary">Save draft</Button>
        <Button variant="ghost">Cancel</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm">Small</Button>
        <Button size="lg" variant="accent">
          Large <IconArrowRight aria-hidden="true" />
        </Button>
        <Button size="icon" variant="secondary" aria-label="Add">
          <IconPlus aria-hidden="true" />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="More">
          <IconDots aria-hidden="true" />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          loading={loading}
          onClick={() => {
            setLoading(true);
            setTimeout(() => setLoading(false), 1500);
          }}
        >
          {loading ? "Posting" : "Tap to load"}
        </Button>
        <Button disabled variant="secondary">
          Disabled
        </Button>
        <Button variant="danger">Delete</Button>
      </div>
      <Button block variant="primary">
        Block button
      </Button>
    </div>
  );
}

function Inputs() {
  const id = useId();
  return (
    <div className="flex flex-col gap-4">
      <Field label="Username" hint={USERNAME_HINT} htmlFor={`${id}-u`}>
        <Input id={`${id}-u`} placeholder="quietharbour" />
      </Field>
      <Field label="Email" htmlFor={`${id}-e`} error="That doesn't look like an email address.">
        <Input id={`${id}-e`} type="email" defaultValue="not-an-email" invalid aria-describedby={`${id}-e-error`} />
      </Field>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-t`} caps>
          Write
        </Label>
        <Textarea id={`${id}-t`} reading placeholder="Say the thing you couldn't say out loud." />
      </div>
      <Input disabled placeholder="Disabled" aria-label="Disabled example" />
    </div>
  );
}

function Toggles() {
  const id = useId();
  const [anon, setAnon] = useState(true);
  const [comments, setComments] = useState(false);
  const [mode, setMode] = useState<"vent" | "thread" | "story">("vent");
  const [when, setWhen] = useState<"now" | "later">("now");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-a`} hint="Your name won't show on this post.">
          Post anonymously
        </Label>
        <Switch id={`${id}-a`} checked={anon} onCheckedChange={setAnon} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-c`}>Comments</Label>
        <Switch id={`${id}-c`} checked={comments} onCheckedChange={setComments} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-ui-sm font-medium text-pencil">Disabled</span>
        <Switch checked disabled aria-label="Disabled switch" />
      </div>
      <SegmentedControl
        ariaLabel="Write mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: "vent", label: "Post" },
          { value: "thread", label: "Thread" },
          { value: "story", label: "Story" },
        ]}
      />
      <SegmentedControl
        ariaLabel="When"
        size="sm"
        block
        value={when}
        onChange={setWhen}
        options={[
          { value: "now", label: "Post now" },
          { value: "later", label: "Schedule" },
        ]}
      />
    </div>
  );
}

function TabsDemo() {
  const idBase = useId();
  const [tab, setTab] = useState<"following" | "discover">("following");
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        ariaLabel="Feed"
        idBase={idBase}
        value={tab}
        onChange={setTab}
        items={[
          { value: "following", label: "Following" },
          { value: "discover", label: "Discover" },
        ]}
      />
      <div
        role="tabpanel"
        id={tabPanelId(idBase, tab)}
        aria-labelledby={tabId(idBase, tab)}
        className="text-ui text-pencil"
      >
        {tab === "following" ? "Posts from people you follow." : "Posts from everyone else."}
      </div>
      <Tabs
        ariaLabel="Profile sections (links)"
        value="posts"
        items={[
          { value: "posts", label: "Posts", count: 128, href: "#posts" },
          { value: "stories", label: "Stories", count: 4, href: "#stories" },
          { value: "reacted", label: "Reacted", href: "#reacted" },
        ]}
      />
    </div>
  );
}

function Chips() {
  const [picked, setPicked] = useState<string[]>(["grief"]);
  const [tags, setTags] = useState(["night shift", "family"]);
  const toggle = (t: string) =>
    setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <CwChip label="grief" />
        <NsfwChip />
        <Chip>#tag</Chip>
        <Chip variant="outline">Outline</Chip>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Filters">
        {["grief", "work", "comfort"].map((t) => (
          <Chip key={t} selected={picked.includes(t)} onClick={() => toggle(t)}>
            {t}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => (
          <Chip key={t} onRemove={() => setTags((x) => x.filter((y) => y !== t))}>
            {t}
          </Chip>
        ))}
        {tags.length === 0 && (
          <Button size="sm" variant="ghost" onClick={() => setTags(["night shift", "family"])}>
            Reset tags
          </Button>
        )}
      </div>
    </div>
  );
}

function People() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {(["xs", "sm", "md", "lg", "xl"] as const).map((s) => (
          <Avatar key={s} name="quietharbour" size={s} />
        ))}
        <Avatar name="Night shift" size="lg" shape="community" />
        <Avatar name="salt" size="lg" ring={PROFILE_COLOURS.dusk.main} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="flex items-center gap-1.5 text-ui-lg font-medium">
          @saltandsignal <SupporterBadge />
        </span>
        <span className="flex items-center gap-1.5 text-ui-lg font-medium">
          @ostracon <VerifiedBadge />
        </span>
        <div className="flex flex-wrap gap-3">
          {PROFILE_COLOUR_IDS.map((id) => (
            <span key={id} className="flex items-center gap-1 text-ui-sm text-pencil">
              <SupporterBadge colour={id} size={18} /> {PROFILE_COLOURS[id].name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * "new": nobody has reacted (the starters); "few": fewer than three kinds
 * (used, then starters); "busy": the top three; "yours": your reaction
 * outside the top three (a fifth pill only you see); "big": counts of
 * 1,000 and more (1.2k).
 */
type SampleId = "new" | "few" | "busy" | "yours" | "big";

const BUSY_TOP = [
  { key: "hug", count: 31 },
  { key: "pensive", count: 12 },
  { key: "hundred", count: 8 },
  { key: "red_heart", count: 5 },
];

const SAMPLES: Record<SampleId, { label: string; summary: ReactionSummary }> = {
  new: { label: "New", summary: emptyReactionSummary() },
  few: { label: "Few", summary: { total: 3, top: [{ key: "joy", count: 3 }], viewerReaction: null } },
  busy: { label: "Busy", summary: { total: 58, top: BUSY_TOP, viewerReaction: null } },
  yours: { label: "Yours", summary: { total: 60, top: BUSY_TOP, viewerReaction: "fire", viewerCount: 2 } },
  big: {
    label: "1.2k",
    summary: {
      total: 4210,
      top: [
        { key: "hug", count: 1240 },
        { key: "red_heart", count: 1032 },
        { key: "pensive", count: 999 },
        { key: "cry", count: 940 },
      ],
      viewerReaction: "cry",
    },
  },
};

function sampleSummary(set: SampleId): ReactionSummary {
  return SAMPLES[set].summary;
}

function useSampleReactions(set: SampleId) {
  const [summary, setSummary] = useState(() => sampleSummary(set));
  const react = (key: string) =>
    setSummary((s) => applyViewerReaction(s, reactionAfterTap(s.viewerReaction, key)));
  return [summary, react] as const;
}

function Reactions() {
  const [set, setSet] = useState<SampleId>("busy");
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        ariaLabel="Sample post"
        size="sm"
        value={set}
        onChange={setSet}
        options={(Object.keys(SAMPLES) as SampleId[]).map((id) => ({ value: id, label: SAMPLES[id].label }))}
      />
      <ReactionSetDemo key={set} set={set} />
      <div className="flex flex-col gap-1">
        <span className="text-ui-sm text-pencil">Sensitive (the picker shows Support and Relate only)</span>
        <SensitiveDemo />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-ui-sm text-pencil">Reactions off (display only)</span>
        <ReactionBar summary={sampleSummary("busy")} allowed={false} onReact={() => {}} />
      </div>
    </div>
  );
}

function SensitiveDemo() {
  const [summary, react] = useSampleReactions("few");
  return <ReactionBar summary={summary} onReact={react} isSensitive authorName="Priya" />;
}

function ReactionSetDemo({ set }: { set: SampleId }) {
  const [summary, react] = useSampleReactions(set);
  return (
    <>
      <ReactionBar summary={summary} onReact={react} onPeople={() => {}} />
    </>
  );
}

function Cards() {
  const [summary, react] = useSampleReactions("busy");
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="flex flex-col gap-stack">
      <Card as="article" light interactive className="flex flex-col gap-2.5 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-ui-sm font-medium">Anonymous</span>
          <span className="text-ui-xs text-pencil">12m</span>
        </div>
        <p className="font-reading text-body-sm">
          Group chat went quiet the second I mentioned I was struggling. Not angry. Just
          noting it here so it exists somewhere.
        </p>
        <div className="flex flex-col gap-1 border-t border-rule pt-1.5">
          <ReactionBar summary={summary} onReact={react} />
          <span className="text-ui-xs text-pencil">9 comments</span>
        </div>
      </Card>
      <Card as="article" light className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-ui-sm font-medium">
            @nightshiftnora <SupporterBadge colour="sea_glass" size={14} />
          </span>
          <CwChip label="grief" />
        </div>
        {revealed ? (
          <p className="font-reading text-body-sm">
            It has been a year today. I made her soup recipe and got it wrong in exactly the
            way she always did.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="press flex flex-col items-start gap-1 rounded-field border border-dashed border-rule-strong bg-paper p-3.5 text-left"
          >
            <span className="text-ui font-semibold">Content warning: grief</span>
            <span className="text-ui-sm text-pencil">Tap to read</span>
          </button>
        )}
      </Card>
      <Card flat padding="sm" className="text-ui text-pencil">
        A flat card (no shadow), for groups inside a page.
      </Card>
    </div>
  );
}

function Overlays() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState<"tonight" | "tomorrow">("tonight");
  return (
    <div className="flex flex-wrap gap-2">
      <Menu>
        <MenuTrigger asChild>
          <Button variant="secondary" size="icon" aria-label="Post options">
            <IconDots aria-hidden="true" />
          </Button>
        </MenuTrigger>
        <MenuContent align="start">
          <MenuLabel>Post</MenuLabel>
          <MenuItem icon={<IconBookmark />}>Save</MenuItem>
          <MenuItem icon={<IconLink />}>Copy link</MenuItem>
          <MenuItem icon={<IconPencil />}>Edit</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<IconFlag />}>Report</MenuItem>
          <MenuItem icon={<IconTrash />} danger>
            Delete
          </MenuItem>
        </MenuContent>
      </Menu>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="secondary">Open sheet</Button>
        </SheetTrigger>
        <SheetContent
          title="Schedule this post"
          description="It will post on its own; you can change it until then."
          footer={
            <>
              <SheetClose asChild>
                <Button variant="ghost">Cancel</Button>
              </SheetClose>
              <Button onClick={() => setOpen(false)}>Schedule</Button>
            </>
          }
        >
          <SegmentedControl
            ariaLabel="When"
            block
            value={when}
            onChange={setWhen}
            options={[
              { value: "tonight", label: "Tonight, 9pm" },
              { value: "tomorrow", label: "Tomorrow, 8am" },
            ]}
          />
        </SheetContent>
      </Sheet>

      <Button variant="secondary" onClick={() => toast({ title: "Posted", description: "Your post is up." })}>
        Toast
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          toast({
            variant: "destructive",
            title: "Couldn't post",
            description: "Check your connection and try again.",
          })
        }
      >
        Error toast
      </Button>
    </div>
  );
}

function Shell() {
  return (
    <div className="flex flex-col gap-3">
      <Logo />
      {/* transform makes these fixed/sticky bars position inside the frame. */}
      <div className="relative h-[220px] overflow-hidden rounded-card border border-rule bg-paper [transform:translateZ(0)]">
        <TopBar signedIn version="Ostracon preview" />
        <BottomNav />
      </div>
    </div>
  );
}

const PILL_TONES: [Tone, string][] = [
  ["neutral", "Neutral"],
  ["due", "Due"],
  ["urgent", "Urgent"],
  ["good", "Good"],
  ["accent", "Accent"],
];

/** SlaTimer ages: under 12 hours (calm), 12+ (amber, due), 20+ (coral-ink, urgent), past 24. */
const SLA_SAMPLE_HOURS: [number, string][] = [
  [2, "Under 12 hours"],
  [13, "12 hours (due)"],
  [21, "20 hours (urgent)"],
  [30, "Past the 24-hour target"],
];

function AdminPieces() {
  // Fixed once per mount; the timer itself ticks every minute.
  const [now] = useState(() => Date.now());
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {PILL_TONES.map(([tone, label]) => (
          <Pill key={tone} tone={tone}>
            {label}
          </Pill>
        ))}
        <Pill tone="due" icon={<IconAlertTriangle stroke={1.5} aria-hidden="true" />}>
          With icon
        </Pill>
      </div>
      <div className="flex flex-col gap-2">
        {SLA_SAMPLE_HOURS.map(([hours, label]) => (
          <div key={hours} className="flex items-center justify-between gap-3">
            <span className="text-ui-sm text-pencil">{label}</span>
            <SlaTimer createdAt={new Date(now - hours * 3_600_000).toISOString()} />
          </div>
        ))}
      </div>
    </div>
  );
}
