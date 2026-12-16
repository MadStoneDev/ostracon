# Ostracon feature review · v0.8.0

**Launch judgment** — Hold launch until writers can predict who will see a post, whose name appears and how far it can travel. Then give the first few people something worth reading. With zero users, another discovery feature would mostly rearrange empty screens.

**Scope** — I reviewed the source for 71 web pages, 100 route handlers and 49 Expo screens, including redirects, account states, shared controls and the web Admin area. I compared them with `docs/api.md`, `docs/design/DESIGN.md` and both files in `docs/mobile/`. This was a static walkthrough. I didn’t exercise live accounts, devices, billing, push delivery or moderation operations. With no user research yet, the usability judgments are hypotheses.

## The five changes I’d make first, in order

All five belong **before v0.8.0**, free on web, iOS and Android. S means a focused change, M spans several screens or rules, L needs a substantial new workflow across clients.

| Order | Change and launch check | Why it matters | Effort and risk |
|---|---|---|---|
| 1 | **Require a choice when identity or audience changes.** From Followers or Mutuals, tapping Anonymous should offer Public, Link only or Cancel. Switching an anonymous post to Thread or Story should ask before restoring the name. Keep identity and audience beside Send. | Both composers can widen the audience or restore the name without confirmation. Switching back can leave a named public post. | M. Accidental disclosure is hard to undo. Prompt only on a consequential change. |
| 2 | **Preserve sharing choices through publication.** Save a named public draft with reposts off, reopen on the other client and publish. Repeat with a new chapter. Verify a second account can neither repost nor quote. Show the quoted original again when resuming a quote draft. | Mobile can restore reposts to on, and its chapter flow drops the choice. A writer can also lose sight of an attached quote. | M. Unwanted redistribution or association with another post. Recheck the original’s availability before publishing. |
| 3 | **Make the privacy promise precise.** Replace “Private by default” with “Only signed-in members can read posts. Public posts can reach any member.” Use Link only everywhere and explain forwarding. Spell out which profile fields are hidden. Make Reacted opt-in. | People may assume a private journal or a private account. A visible history of “Same” reactions can reveal as much as a post. | M. Verify each claim from a second account. Hiding Reacted still leaves individual reactions visible on posts. |
| 4 | **Make reactions safe for painful posts.** Remove automatic After dark reactions, use the supportive set for threads and teach the labels before the first tap. | An NSFW flag or a second instalment can turn a disclosure into an invitation for applause or sexual attention. | M. Keep old reactions under their original meanings. Never translate “Hot” into “Hug.” |
| 5 | **Open with a small, real readership.** Seed three staffed, open communities for everyday talk, venting and serial writing. Publish clearly attributed examples, including a second chapter. Count only accepted joins and follows on Welcome. | A pending request currently counts as a filled feed. With no posts, Welcome, Following and Hot can all lead to an empty Discover. | M. Name the hosts, set reply expectations and cover reports. No fictional members or manufactured distress. |

**Evidence for the first two checks** — See `apps/web/src/components/feed/post/post-form.tsx`, `apps/mobile/src/app/(app)/write.tsx` and `apps/mobile/src/lib/compose.ts`. The server draft detail in `apps/web/src/lib/server/profile-tabs.ts` omits the repost choice and quote reference. Mobile starts resumed drafts with reposts enabled. Its chapter request and `apps/web/src/app/api/stories/[id]/chapters/route.ts` omit the switch, and creation defaults to enabled. Web hides the quote preview when editing. These are source findings to reproduce on devices.

## What people can do today

Unless flagged, I found the feature on both clients. A separate screen on one and a sheet on the other counts as parity if the person can finish the same task.

| Area | Available now | Gaps and first-use friction |
|---|---|---|
| Entry and accounts | Email code, 21+ date-of-birth check, username and terms, Welcome suggestions, up to five accounts, switching, PIN lock, restrictions and appeals. | Welcome suggests up to three communities and three active people. Activity alone rewards volume. Web landing, /info and the store draft give three different introductions to writing. |
| Posting | Text-only posts, formatting, spoilers, mentions, tags, content warnings, editing, deletion, synced drafts and independent comments, reactions and repost switches. Public, Followers, Mutuals and Link only. Anonymous works on single public or link-only posts. The author’s replies there stay anonymous to readers. | A normal update starts under Vent. Web calls Link only “Unlisted.” Neither is an only-me publishing option. Drafts are private. Staff can identify anonymous writers. See 1–3. |
| Threads and stories | Same-title posts form a followable thread. Stories have a blurb, cover, status, ordered chapters, contents, follows, progress and reader controls. Chapters enter feeds. | Reusing a title can join an old thread. Following a story, saving a chapter and resuming reading are separate actions. I found no single shelf of followed stories. |
| Feed and search | Following runs newest first with followed writers, joined communities, your posts and reposts. Following a writer doesn’t surface their anonymous posts by association. Hot ranks recent activity and excludes pending review. Discover ranks a week of public posts. Search covers people, posts, stories, communities and tags. Saved is private. | Hot and Discover both reward replies and reactions. A public anonymous post can qualify for Hot even though nobody can repost it. Disabling reposts doesn’t stop discovery. |
| Reactions and conversation | One replaceable, removable reaction per post. Long-press or right-click opens people and counts. Comments have replies, editing, deletion and a single like. Reposts and quotes require a named public original with permission. | A hidden gesture is the main way to learn what icons mean. A heart means different things across sets. Turning off comments still leaves reactions and distribution as separate decisions. |
| Profiles | Avatar, banner, bio, follows and lists, six moderated photos with ordering, alt text, viewer and reporting. Posts, Stories, Communities, owner-only Drafts and Reacted tabs. | Reacted defaults to visible. I could verify “Make my profile private” limits photos and Reacted for non-followers in migration 024. I couldn’t establish equivalent protection for the whole profile or public posts. |
| Communities | Connect has Joined, Discover, topics, creation, open or approval-based membership, rules, posting permissions, roles, requests, bans, reports, ownership transfer and analytics. Community moderation is on mobile too. | Approval to join can sound like a promise of reader privacy. The posting audience needs to be explicit inside a community. |
| Messages | One-to-one and group chats, requests and invitations, accept, decline, block, add people, leave, mute, text, photos, GIFs, voice and reactions. | People you follow can bypass the request step. The store draft implies everyone must be accepted first. Following a writer has an unexpected inbox consequence. |
| Notifications | All, Replies & mentions, Stories, grouped reactions, unread state, mark all read, category pushes and optional daily or weekly email. | I found conversation mute and category switches, but no way to quiet one busy post while keeping other replies. |
| Safety and moderation | Blocks, people and tag mutes, blocked tags, timed or permanent muted words, warning covers, image checks, message screening, crisis resources, reports, warnings, appeals and support. Web Admin covers queues, users, communities, age cases, subscribers, audit history and a design showcase. | Most post and comment reports need 15 words, even for obvious spam. Concern and self-harm reports are exempt and prioritised. I couldn’t verify staffing or response times. |
| Settings | Appearance, messaging permissions, sensitive-content display, filters, account management, sign-out everywhere, export and deletion. | **Parity gap.** Mobile verifies authenticator codes but sends setup and removal to the website. Some filtered tags also require the web. NSFW opt-in is intentionally web-only. App display depends on server configuration. |
| Ostracon+ | Web subscription management and Stripe routes exist. Supporter badges and scheduling have support across clients. The entitlement list names scheduling. | **Partial.** Landing says “Coming soon,” web Settings shows a price and Your stats already opens without a Plus check. I found no mobile equivalent for personal stats or billing. Both story editors already offer covers. I found no offline library or bookmark collections and couldn’t verify live sales. |

## What to add next

| When and tier | Addition and reason | Effort and safety cost |
|---|---|---|
| Before v0.8.0 · Free | Complete authenticator setup and removal in the app. Allow removal of existing hidden tag filters without enabling adult content. Both are account controls people may need away from a browser. | M. Confirm identity for authenticator changes and avoid displaying hidden terms unexpectedly. |
| Before v0.8.0 · Free | Add optional “Just venting” and “Advice welcome” cues above replies. A person venting can welcome company without inviting solutions. Leave ordinary posts unmarked. | S. A cue can be ignored. Keep comments off and reporting easy to find. |
| Soon after launch · Free | Add “Mute this post” across activity, push and digest, with undo. One argument shouldn’t silence replies everywhere. | M. Keep moderation decisions and account notices visible. |
| Soon after launch · Free | Add a Reading tab in Saved for followed stories, next unread chapters and resume. Readers shouldn’t need a notification to find a serial again. | M. Keep reading history private and remove inaccessible entries. |
| Soon after launch · Free | Let authors keep a public post out of Hot. Someone may welcome strangers reading a vent without wanting it promoted as a popular discussion. | M. Explain that Discover, search and direct links still work. |
| Soon after launch · Ostracon+ | Provide membership purchase, status and management on both clients before selling perks. A member who changes devices needs to know where to cancel. | L. Prevent duplicate purchases and show which account receives the perks. |
| Soon after launch · Ostracon+ | Offer private story statistics and colours alongside scheduling. Show aggregate chapter readership, withhold small counts and skip best-time advice on vents. | M. Small audiences make individual readers identifiable. Avoid public rankings. |
| Later · Ostracon+ | Add explicit offline story downloads on both clients, with storage controls. Start after the online shelf works. | L. Shared devices and withdrawn chapters create privacy risks. Clear copies on sign-out and recheck access on reconnect. |

## What to cut or simplify

| When and tier | Cut and reason | Effort and risk |
|---|---|---|
| Before v0.8.0 · Free | Rename Vent to Post, with “Share an update or vent” underneath. Retire “fragments” from /info. Show one everyday example alongside a vent and a serial. | S. Keep the explicit invitation to vent so the audience still recognises the product. |
| Before v0.8.0 · Free | Drop the 15-word minimum for obvious spam and personal information reports. Let the reporter point to the content without repeating it. | S. Expect more low-context reports. Monitor duplicates and queue volume. |
| Before v0.8.0 · Free | Align the landing page and store copy with actual audiences, message requests and profile photos. Hide purchase prompts and the web-only stats entry until Phase G. | S. Avoid advertising unavailable perks or implying a sale is live. |
| Soon after launch · Free | Keep three tabs. Give Discover a clear job by surfacing recent posts from more distinct writers, including those with no replies. | M. Spam can exploit freshness. Limit repeat appearances and respect review exclusions. |

## Competitor comparison

These are feature comparisons. Without users I can’t compare community quality, retention or response speed.

| Product | What it does well that Ostracon lacks | Where Ostracon has the stronger fit |
|---|---|---|
| [X / Twitter](https://help.x.com/en/using-x/x-conversations) | Writers can narrow who replies during a conversation. Ostracon’s switch is binary. | A writer can post anonymously, reply as the anonymous author and still receive quiet acknowledgements. |
| [Bluesky](https://bsky.social/about/blog/06-26-2024-starter-packs) | Shareable starter packs bring people into a curated network of accounts and feeds. | Joining a community puts its posts straight into chronological Following alongside individual writers. |
| [Threads](https://about.fb.com/news/2025/03/new-threads-features-more-personalized-experience-you-control/) | Reply approvals and finer quote controls help manage an expanding conversation. | A continuing narrative gets contents, progress and chapter follows instead of depending on rediscovery in a feed. |
| [Tumblr](https://help.tumblr.com/knowledge-base/queued-posts/) | A queue spaces writing out automatically. Ostracon schedules individual items. | Readers can follow one serial and resume a chapter without tracking the writer’s entire output. |
| [Reddit](https://support.reddithelp.com/hc/en-us/articles/15484545678996-Post-Flair) | Community-defined flair makes local conventions easy to scan and filter. | A reader can acknowledge pain without casting a positive or negative vote on it. |
| [Discord](https://support.discord.com/hc/en-us/articles/6208479917079-Forum-Channels-FAQ) | Forum channels organise parallel discussions with local tags and posting guidelines. | One feed spans groups and writers. Occasional readers can catch up without following several live rooms. |
| [Vent, historical TalkLife listing](https://chrome-stats.com/d/com.vent) | Emotion and colour choices conveyed tone before anyone read the text. I couldn’t verify the current service. | A writer can move from a painful disclosure to a joke or a long serial under one account without selecting a mood. |

## Challenges to settled decisions

**Keep one fixed reaction. Change how the set is chosen.** Heard, Hug, Same and Strength give a reader a way to respond without demanding a conversation. A larger fixed set adds interpretation work. Open emoji also invite ridicule, sexualisation and coordinated mockery with little context for moderators. One reversible choice is enough.

The current rule mistakes a content label for consent. NSFW can be applied automatically and overrides every format with Hot, Into it, Wow and Encore. A thread about bereavement gets Loved it, Gripping, Beautiful and More please. Even a well-meant heart can send the wrong named notification. Use the supportive four for single posts, threads and sensitive chapters. Reserve literary reactions for ordinary story chapters. Keep the compact row, with a one-time labelled preview and a repeatable way to inspect meanings without reacting. This is change 4.

**Keep basic covers and reading controls free.** Both editors already expose covers. Charging for them later would take away part of publishing a story. Keep basic text size, night reading and progress free too. Phase G can sell convenience and personalisation. Under the parity rule, release paid features only when members can use them and manage membership from both clients. The store draft assumes web purchases only. That conflict remains unresolved, and I haven’t assessed store approval.
