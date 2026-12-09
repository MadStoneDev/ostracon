"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { IconBook, IconHash, IconSearch } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { FilterChips } from "@/components/ui/filter-chips";
import { CwChip, NsfwChip } from "@/components/ui/chip";
import { STORY_STATUS_LABELS, isStoryStatus } from "@ostracon/shared/story-rules";
import { formatCount } from "@ostracon/shared/format-count";
import { SEARCH_TABS, highlightParts, type SearchTab } from "@ostracon/shared/search";
import type {
  CommunityResult,
  PersonResult,
  PostResult,
  SearchResults as Results,
  StoryResult,
  TagResult,
} from "@/lib/server/search";

const href = (q: string, tab: SearchTab) => {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (tab !== "all") params.set("tab", tab);
  const s = params.toString();
  return s ? `/search?${s}` : "/search";
};

/** The matched words, marked in coral-tint. */
function Highlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((p, i) =>
        p.match ? (
          <mark key={i} className="rounded-[3px] bg-coral-tint px-0.5 text-inherit">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Search (Search.dc.html): one box, chips for All, People, Posts, Stories,
 * Communities and Tags. All shows the top few of each kind; matched words
 * are highlighted. The query and tab live in the URL.
 */
export default function SearchResults({ query, tab, results }: { query: string; tab: SearchTab; results: Results }) {
  const router = useRouter();
  const pathname = usePathname();
  const [input, setInput] = useState(query);
  const typed = useRef(false);

  useEffect(() => {
    if (!typed.current) setInput(query);
  }, [query]);

  // Search as you type, after a short pause.
  useEffect(() => {
    if (!typed.current) return;
    const timer = window.setTimeout(() => {
      typed.current = false;
      router.replace(href(input.trim(), tab), { scroll: false });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [input, tab, router, pathname]);

  const nothing =
    query &&
    !results.people.length &&
    !results.posts.length &&
    !results.stories.length &&
    !results.communities.length &&
    !results.tags.length;

  return (
    <div className="flex flex-col gap-3 pt-2">
      <h1 className="sr-only">Search</h1>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          typed.current = false;
          router.replace(href(input.trim(), tab), { scroll: false });
        }}
      >
        <label className="flex h-12 items-center gap-2 rounded-field-lg border border-rule-strong bg-sheet px-3.5 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-coral-ink">
          <IconSearch size={18} className="shrink-0 text-pencil" aria-hidden="true" />
          <span className="sr-only">Search Ostracon</span>
          <input
            type="search"
            name="q"
            value={input}
            autoFocus={!query}
            onChange={(e) => {
              typed.current = true;
              setInput(e.target.value);
            }}
            placeholder="Search people, posts, stories, tags"
            enterKeyHint="search"
            className="h-full min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-pencil focus:outline-none"
          />
        </label>
      </form>

      <FilterChips<SearchTab>
        ariaLabel="Search in"
        value={tab}
        items={SEARCH_TABS.map((t) => ({ ...t, href: href(query, t.value) }))}
      />

      <div className="flex flex-col gap-2.5 pt-1.5" aria-live="polite">
        {!query ? (
          <p className="py-10 text-center text-ui text-pencil">Search for people, posts, stories, communities and tags.</p>
        ) : nothing ? (
          <p className="py-10 text-center text-ui text-pencil">
            Nothing found for &ldquo;{query}&rdquo;{tab !== "all" ? ` in ${SEARCH_TABS.find((t) => t.value === tab)?.label}` : ""}.
          </p>
        ) : tab === "all" ? (
          <>
            <Section title="Stories" more={results.more.stories && href(query, "stories")} show={results.stories.length > 0}>
              {results.stories.map((s) => (
                <StoryRow key={s.id} story={s} query={query} />
              ))}
            </Section>
            <Section title="Posts" more={results.more.posts && href(query, "posts")} show={results.posts.length > 0}>
              {results.posts.map((p) => (
                <PostRow key={p.id} post={p} query={query} />
              ))}
            </Section>
            <Section title="People" more={results.more.people && href(query, "people")} show={results.people.length > 0}>
              {results.people.map((p) => (
                <PersonRow key={p.id} person={p} query={query} />
              ))}
            </Section>
            <Section
              title="Communities"
              more={results.more.communities && href(query, "communities")}
              show={results.communities.length > 0}
            >
              {results.communities.map((c) => (
                <CommunityRow key={c.id} community={c} query={query} />
              ))}
            </Section>
            <Section title="Tags" more={results.more.tags && href(query, "tags")} show={results.tags.length > 0}>
              <TagList tags={results.tags} query={query} />
            </Section>
          </>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {tab === "people" && results.people.map((p) => <PersonRow key={p.id} person={p} query={query} />)}
            {tab === "posts" && results.posts.map((p) => <PostRow key={p.id} post={p} query={query} />)}
            {tab === "stories" && results.stories.map((s) => <StoryRow key={s.id} story={s} query={query} />)}
            {tab === "communities" &&
              results.communities.map((c) => <CommunityRow key={c.id} community={c} query={query} />)}
            {tab === "tags" && (
              <li>
                <TagList tags={results.tags} query={query} />
              </li>
            )}
          </ul>
        )}

        <p className="mt-2 text-ui-xs leading-relaxed text-pencil">
          Search hides people you&apos;ve muted or blocked, your blocked tags, and NSFW unless you&apos;ve opted in.
        </p>
      </div>
    </div>
  );
}

function Section({
  title,
  more,
  show,
  children,
}: {
  title: string;
  more: string | false | undefined;
  show: boolean;
  children: React.ReactNode;
}) {
  if (!show) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between pt-1.5">
        <h2 className="text-label uppercase text-pencil">{title}</h2>
        {more && (
          <Link href={more} className="tap-extend text-ui-sm text-coral-ink underline-offset-2 hover:underline">
            See all
          </Link>
        )}
      </div>
      <ul className="flex flex-col gap-2.5">{children}</ul>
    </section>
  );
}

const rowCard =
  "press-card flex rounded-card border border-rule bg-sheet text-ink transition-colors hover:border-rule-strong";

function StoryRow({ story, query }: { story: StoryResult; query: string }) {
  const status = isStoryStatus(story.status) ? STORY_STATUS_LABELS[story.status].toLowerCase() : story.status;
  const by = story.author ? story.author.displayName?.trim() || `@${story.author.username}` : null;
  return (
    <li>
      <Link href={`/story/${story.id}`} className={cn(rowCard, "gap-3 p-3")}>
        {story.coverUrl ? (
          <Image
            src={story.coverUrl}
            alt=""
            width={52}
            height={70}
            className="h-[70px] w-[52px] shrink-0 rounded-[8px] object-cover"
            unoptimized
          />
        ) : (
          <span className="grid h-[70px] w-[52px] shrink-0 place-items-center rounded-[8px] bg-sand text-pencil">
            <IconBook size={22} aria-hidden="true" />
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-[3px]">
          <span className="font-reading text-[17px] leading-tight">
            <Highlight text={story.title} query={query} />
          </span>
          <span className="text-ui-xs text-pencil">
            {[by, `${story.chapters} ${story.chapters === 1 ? "chapter" : "chapters"}`, status].filter(Boolean).join(" · ")}
          </span>
          {story.blurb && (
            <span className="line-clamp-2 text-ui-sm text-pencil">
              <Highlight text={story.blurb} query={query} />
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

function PostRow({ post, query }: { post: PostResult; query: string }) {
  const by = post.author ? `@${post.author.username}` : "Anonymous";
  const when = post.publishedAt
    ? new Date(post.publishedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })
    : null;
  return (
    <li>
      <Link href={`/post/${post.id}`} className={cn(rowCard, "flex-col gap-1.5 p-3.5")}>
        <span className="flex flex-wrap items-center gap-1.5 text-ui-xs text-pencil">
          <span>{[by, when].filter(Boolean).join(" · ")}</span>
          {post.contentWarning && <CwChip label={post.contentWarning} />}
          {post.isNsfw && <NsfwChip />}
        </span>
        {post.title && (
          <span className="font-reading text-title font-medium leading-snug">
            <Highlight text={post.title} query={query} />
          </span>
        )}
        {/* A post behind a content warning doesn't show its words here. */}
        {post.contentWarning ? (
          <span className="text-ui text-pencil">Open the post to read it.</span>
        ) : (
          <span className="line-clamp-4 font-reading text-[17px] leading-normal">
            <Highlight text={post.excerpt} query={query} />
          </span>
        )}
      </Link>
    </li>
  );
}

function PersonRow({ person, query }: { person: PersonResult; query: string }) {
  return (
    <li>
      <Link
        href={`/profile/${person.username}`}
        className="press flex items-center gap-3 rounded-card px-1 py-2.5 hover:bg-sand/60"
      >
        <Avatar src={person.avatarUrl} name={person.username} className="size-11" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-ui-lg font-medium">
            <Highlight text={person.displayName?.trim() || `@${person.username}`} query={query} />
          </span>
          <span className="truncate text-ui-sm text-pencil">
            {person.displayName?.trim() ? (
              <>
                <Highlight text={`@${person.username}`} query={query} />
                {person.bio ? ` · ${person.bio}` : ""}
              </>
            ) : (
              person.bio || ""
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

function CommunityRow({ community, query }: { community: CommunityResult; query: string }) {
  return (
    <li>
      <Link
        href={`/connect/${community.name}`}
        className="press flex items-center gap-3 rounded-card px-1 py-2.5 hover:bg-sand/60"
      >
        <Avatar src={community.avatarUrl} name={community.displayName} shape="community" className="size-11" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-ui-lg font-medium">
            <Highlight text={community.displayName} query={query} />
          </span>
          <span className="line-clamp-1 text-ui-sm text-pencil">
            {formatCount(community.memberCount)} {community.memberCount === 1 ? "member" : "members"}
            {community.description ? (
              <>
                {" · "}
                <Highlight text={community.description} query={query} />
              </>
            ) : null}
          </span>
        </span>
      </Link>
    </li>
  );
}

function TagList({ tags, query }: { tags: TagResult[]; query: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map((t) => (
        <Link
          key={t.id}
          href={href(t.tag, "posts")}
          className="press tap-extend inline-flex h-9 items-center gap-1 rounded-pill bg-sand px-3.5 text-ui-sm font-medium text-ink hover:bg-ink/10"
        >
          <IconHash size={14} className="text-pencil" aria-hidden="true" />
          <Highlight text={t.tag} query={query} />
          <span className="ml-1 text-ui-xs font-normal tabular-nums text-pencil">{formatCount(t.usageCount)}</span>
        </Link>
      ))}
    </div>
  );
}
