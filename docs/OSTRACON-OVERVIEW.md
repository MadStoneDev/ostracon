# Ostracon — Repository Overview

> Written 2026-12-07 from a read-only scan of `main` at `66f972b` ("vulnerability fix October", 23 Oct 2026).
> Paths updated for the monorepo (F.15, 2026-12-09): the website now lives in `apps/web/`, so its files are given as `apps/web/...`; the rest is as written then.
> Nothing was run, built or deployed. Statements marked **(unverified)** are inferences I could not confirm from the code alone.

---

## 1. What the app is

**Concept.** Ostracon is a text-first social platform. Users post "fragments", which are rich-text posts. The name comes from the pottery shards used for messages and votes in ancient Greece. The tagline is *"Where every voice finds its space"*, and `apps/web/src/app/info/page.tsx` describes it as "a safe space for genuine self-expression" that "celebrates the written word".

**Who it's for.** Adults. The app is gated at **21+** (`apps/web/src/proxy.ts:106`, `apps/web/src/utils/age.ts:1`). The curated tag vocabulary in `supabase/migrations/_archive/archive_010_sensitive_tags.sql` (now part of `supabase/baseline/000_baseline.sql`) includes trigger warnings (self-harm, abuse, etc.), explicit kink descriptors (BDSM, non-con, dub-con, etc.) and fandom-style themes (slow burn, hurt/comfort, AU). So the audience looks like adult creative writers, venting/journaling users and fan-fiction-adjacent communities, with NSFW content allowed behind an opt-in. This reading of the audience is an inference from the code and copy.

**Core user flow.**
1. Landing page `/` → "Start Posting" → `/auth` (`/login` and `/register` both redirect there, `next.config.ts`).
2. Email sign-in with a one-time code or magic link. Links are generated server-side with the Supabase admin API and sent through Resend, with a Cloudflare Turnstile check (`apps/web/src/app/(auth)/auth/actions.ts`).
3. First login → `/profile/setup` to pick a username, enter date of birth and an optional bio.
4. If the user is under 21 → `/age-restricted`. Otherwise → `/explore`, which has "Following", "Hot" and "Discover" feeds.
5. From there: write posts (`/post/new`), comment and react, follow people, DM, join communities (`/connect`), search, get notifications, and change settings. Optional extras are 2FA (TOTP) and a PIN "lock screen".

---

## 2. Tech stack

| Layer | What's used | Evidence |
|---|---|---|
| Framework | Next.js 16 (App Router, server actions, Turbopack dev on port 3080), React 18, TypeScript | `package.json` |
| UI | Tailwind 3, shadcn/Radix primitives, Tabler and Lucide icons, Framer Motion, cmdk command palette | `apps/web/components.json`, `apps/web/src/components/ui/*` |
| Editor | Lexical rich text, rendered with DOMPurify sanitisation | `apps/web/src/components/feed/post-editor.tsx`, `html-content-renderer.tsx` |
| Backend | Next.js server actions (`apps/web/src/actions/*`) and route handlers (`apps/web/src/app/api/*`) | — |
| Database | Supabase Postgres with RLS, plus Supabase Realtime for live messages, notifications and the new-posts banner | `supabase/baseline/000_baseline.sql`, `supabase/migrations/*`, `apps/web/src/providers/realtime-provider.tsx` |
| Auth | Supabase Auth: email OTP/magic link and TOTP MFA. Session checks run in `apps/web/src/proxy.ts` (Next 16's renamed middleware). | `apps/web/src/app/(auth)/*` |
| Rate limiting / PIN lock | Valkey (self-hosted, Redis protocol via ioredis) | `apps/web/src/utils/rate-limit.ts`, `apps/web/src/utils/redis/pin-lock.ts`, `apps/web/src/utils/redis/client.ts` |
| File storage | Cloudflare R2 (buckets `ostracon-avatars` and `ostracon-images`) through the AWS S3 SDK | `apps/web/src/lib/r2.ts`, `apps/web/src/app/api/upload/route.ts` |
| Email | Resend (auth emails and digests) | `apps/web/src/lib/resend.ts`, `apps/web/src/lib/email.ts` |
| Bot protection | Cloudflare Turnstile | `apps/web/src/components/ui/turnstile.tsx` |
| Image moderation | Sightengine | `apps/web/src/utils/sightengine.ts` |
| Payments | Stripe Checkout, Customer Portal and webhooks | `apps/web/src/app/api/stripe/*` |
| GIFs | Giphy | `apps/web/src/components/messages/gif-picker.tsx` |
| Push | Web Push (VAPID) via the `web-push` package and a service worker | `apps/web/src/app/api/push/*`, `apps/web/public/sw.js` |

**Hosting / deploy.** The repo has **no deploy configuration**: no `vercel.json`, `wrangler.toml`, Dockerfile or CI workflows.
- `wrangler` is a devDependency, but nothing in the repo uses it.
- A comment in `.env.local` refers to a "self-hosted Supabase". The CSP allows `*.ostracon.app`. `supabase/.temp/` points at a linked project.
- Taken together, the production setup is probably a self-hosted or remote Supabase with the app on an `ostracon.app` domain. The host for the Next.js app itself can't be determined from the repo **(unverified)**.
- The cron routes (`apps/web/src/app/api/cron/*`) expect a scheduler that sends `Authorization: Bearer $CRON_SECRET`. Their comments mention `vercel.json`, but no scheduler is configured in the repo.

**Tests.** There are no automated tests. `TESTING.md` is a long manual QA checklist.

---

## 3. Feature status

"Built" means UI and backend both exist and are wired together. I haven't run the app, so this is based on reading the code.

### Fully built (code complete, wired up)
- **Posts:** create, edit and delete; drafts; NSFW flag; comments and reactions can be toggled per post; tags; community targeting; scheduled publish via a future `published_at`; per-post visibility (`public` / `followers` / `mutuals` / `ghost`, shown with a lock); "· edited"; @mentions with autocomplete and notifications; reposts and quote posts (with "Allow reposts" per post); share links; series (ordered post collections). See `apps/web/src/actions/fragment-actions.ts`, `apps/web/src/lib/server/posts.ts`, `reposts.ts`, `mentions.ts`, `series-actions.ts`, `apps/web/src/components/feed/post/*`, and migrations 005, 009, 012 and 022.
- **Engagement:** likes, comments with edit history and reactions, and saves/bookmarks (`/profile/saved`).
- **Feeds and discovery:** home feed with Following (newest first, with reposts), Hot (most reacted to and talked about in the last day, cached in Valkey: `apps/web/src/lib/server/hot.ts`) and Discover (lightly ranked) tabs, the last tab remembered per user (`apps/web/src/lib/feeds.ts`, `apps/web/src/lib/server/feeds.ts`, migration 008, `GET /api/feed/*`), search across users, posts, communities and tags (`/search`), pull-to-refresh, and a realtime new-posts banner.
- **Social graph:** follow/unfollow, block, mute, and sensitive-tag blocklist/mutelist filters (`apps/web/src/utils/social-filter.ts`, `tag-filter.ts`).
- **Direct messages:** conversations, realtime messages, GIFs, image and voice uploads, message reactions, conversation muting, and a message-request tray for people who don't follow you (migration 015). A DB trigger blocks DMs across a block (migration 014).
- **Communities (`/connect`):** create, join or leave, join requests, member management, community bans, a post-permission setting, rules editor, settings, analytics, ownership transfer, and a community moderation page.
- **Notifications:** an in-app list with read/unread state and realtime badge counts.
- **Profiles:** setup, edit (avatar, cover, bio, photo carousel), user analytics, a verified badge (`is_verified`), and drafts / liked / saved / listening tabs.
- **Account:** 2FA (`/settings/security`), PIN lock (`/locked`), data export (`/api/account/export`), account deletion (`/api/account/delete`), and email-digest preferences.
- **Moderation and admin:** covered in §5.
- **PWA basics:** `apps/web/public/manifest.json`, `apps/web/public/sw.js`, `apps/web/public/offline.html`.

### Partly built
- **Subscriptions:** checkout, portal and webhooks are built, but no feature is gated behind a plan. See §7.
- **Push notifications:** devices can subscribe (`/api/push/subscribe`), and `/api/push/send` can deliver web push. However, **nothing in the app calls `/api/push/send`**, so no event actually sends a push. Native `ios`/`android` tokens are accepted but skipped: `apps/web/src/app/api/push/send/route.ts:59` says "Only web push for now".
- **Email digest:** the cron route and Resend templates exist, but no scheduler is configured (see §2).
- **Age-verification warnings:** mods can issue warnings (migration 017, `/admin/warnings`). The banner tells users to "reply from your signup email with ID" (`apps/web/src/components/age-warning-banner.tsx`), so verification is a manual email process. The banner links to `/support`, but **no `/support` page exists**; only `/support/contact` does.
- **Paid communities:** the settings form shows "Paid - Requires payment (Coming Soon)" (`apps/web/src/components/communities/community-settings-form.tsx:155`), and `communities.join_fee` exists but isn't used.
- **Subscription photo limits:** the plans define `max_photos` (3/10/50), but **no code reads `max_photos`**.

### Stubbed
- **Contact form** (`apps/web/src/components/auth/contact-form.tsx:44-55`): `handleSubmit` clears its errors and sets loading, then never sends anything and never clears the loading state. Support requests go nowhere.
- **Terms of Service sections 12–13** (`apps/web/src/app/(policies)/terms-of-service/page.tsx:201-215`): placeholder bullets ("Applicable jurisdiction", "Arbitration agreement") and the literal text `[Contact details for Terms of Service inquiries]`.

### Only planned or mentioned, not present
- **OAuth sign-in (Google/GitHub/Apple):** described in `TESTING.md §1.2` and in commit `afe2486`'s message, but there are no `signInWithOAuth` calls in the current code. It seems to have been removed in `66f972b` **(unverified)**.
- **Native mobile app:** see §8.
- **i18n and desktop-optimised layouts:** listed as post-MVP in `AUDIT_AND_MVP_PLAN.md §12 Phase 6`.

---

## 4. Data model

The schema has about 40 public tables. The full schema is in `supabase/baseline/000_baseline.sql`, built from `backup.sql` (a gitignored DB dump from Nov 2025) with the original migrations 001–017 folded in. Newer changes are in `supabase/migrations/` and are applied after the baseline.

`database.types.ts` is **partly stale**. It includes `visibility` and the series columns, but it lacks `reposts`, `push_tokens`, `age_verification_warnings`, `profiles.is_verified` and `profiles.stripe_customer_id`, and it still lists `paddle_customer_id`.

**Core entities and how they relate:**

```
profiles (id = auth.users.id)
 ├─ fragments (user_id)          ← posts; optional community_id, series_*, visibility
 │   ├─ fragments_tags → tags     (tags have slug/category/is_sensitive)
 │   ├─ fragment_reactions (+ fragment_reaction_types)
 │   ├─ fragment_comments → comment_reactions, comment_edit_history
 │   ├─ reposts, saved_fragments
 │   └─ fragment_flags → fragment_flag_resolutions → flag_appeals
 ├─ follows (follower_id, following_id)
 ├─ blocked_users, muted_users
 ├─ profile_photos
 ├─ conversations (is_accepted, initiated_by)
 │   ├─ conversation_participants
 │   ├─ messages → message_reactions
 │   └─ muted_conversations
 ├─ communities (created_by)
 │   ├─ community_members, community_join_requests, community_bans
 ├─ notifications (user_id, fragment_id, comment_id …)
 ├─ user_reports → user_report_resolutions → report_appeals
 ├─ subscriptions → subscription_packages
 ├─ push_tokens
 └─ age_verification_warnings
Moderation side tables: posts_moderation, profiles_moderation, images_moderation,
moderation_history, moderation_audit_log
```

**Key profile fields:** `username`, `date_of_birth`, `is_admin`, `is_moderator`, `account_status` (`active`/`suspended`/`banned`/`deactivated`), `settings` (JSON holding content filters, digest frequency, etc.).

**Original migrations `001`–`017`** (archived in `supabase/migrations/_archive/` as `archive_*.sql`; already in the baseline, never run them):

| Migration(s) | What it adds |
|---|---|
| 001 | RLS on all tables |
| 002 | Unique constraints, indexes and cascade deletes |
| 003 | Trigger-maintained member counts |
| 004 | Paddle → Stripe columns |
| 005–009 | Reposts, themes (removed by the 2026 migration 001_remove_post_themes), verification, push tokens, series |
| 010 | Sensitive tags |
| 011 | Community bans |
| 012 | Visibility |
| 013 | Audit log |
| 014 | DM block guard |
| 015 | Message requests |
| 016 | Community-scoped reports |
| 017 | Age warnings |

---

## 5. User-generated content and safety

| Area | Status | Where |
|---|---|---|
| **Posting** | Rich-text posts, comments, DMs (text, GIF, image, voice), avatars, covers, photo carousel | `post-form.tsx`, `message-input.tsx`, `profile-edit-form.tsx` |
| **Anonymity** | **Pseudonymous.** Users pick a username, and real names aren't collected. Email and DOB are stored privately. Single posts can be anonymous (Public or Link only; only the author and staff know). "ghost" visibility is shown as "Link only": not in feeds or search, readable by anyone signed in with the link. | `profile-setup-form.tsx`, migration 012 |
| **Report** | Flag a post (`/post/[id]/flag`), report a post or user (the post menu's Report post and Report user, profile menu), report a comment (`comment-item.tsx`), report a profile photo, and report a user as underage (`reportUnderage`). **There is no report option on DMs.** | `apps/web/src/actions/report-actions.ts`, `apps/web/src/components/report-button.tsx` |
| **Block / mute** | Block and mute users; blocks also stop DMs at DB level; mute conversations; filter feeds by tag blocklist/mutelist. Following, Hot, Discover and Search respect these filters. | `block-actions.ts`, `mute-actions.ts`, migration 014, `social-filter.ts` |
| **DM consent** | Messages from non-followed users land in a Requests tray until accepted | migration 015, `request-item.tsx` |
| **Automated text moderation** | Keyword regex only: NSFW patterns auto-mark the post NSFW, and harmful patterns go to the `posts_moderation` queue. Runs on **posts and comments only, not DMs**. | `apps/web/src/utils/text-moderation.ts` |
| **Automated image moderation** | Sightengine runs on **avatars, covers and profile photos only**. DM image and voice uploads go through `/api/upload`, which only checks file size and type. | `apps/web/src/utils/sightengine.ts`, `apps/web/src/app/api/upload/route.ts` |
| **Admin panel** (`/admin`) | Dashboard, reports, users (role and status changes), communities, appeals, age warnings and the audit log. Access is checked server-side through `requireAdminContext()`. | `apps/web/src/app/(private)/admin/*`, `apps/web/src/actions/admin-actions.ts`, `apps/web/src/utils/admin.ts` |
| **Community moderation** | Per-community mods can see and resolve reports on their community's posts, ban members and manage join requests | migration 016, `/connect/[name]/moderation` |
| **Appeals** | Users can appeal flags and report resolutions (`/appeal/[type]/[resolutionId]`); admins review them | `appeal-actions.ts` |
| **Account sanctions** | `suspended` / `banned` / `deactivated` are enforced in `apps/web/src/proxy.ts`; age warnings auto-suspend after 7 days via cron | `apps/web/src/app/api/cron/age-warnings-expire` |
| **Age gating** | Self-declared DOB only. See the inconsistencies below. NSFW posts also need the viewer's opt-in (`post/[id]/page.tsx:88`). | `apps/web/src/proxy.ts`, `apps/web/src/utils/age.ts` |
| **Terms / privacy** | `/terms-of-service` and `/privacy-policy` exist, both "Last Updated: January 17, 2025". The ToS has a strike system and prohibited-content list, but sections 12–13 are placeholders. The `/auth` page links to the ToS. I didn't find a checkbox or record that a user accepted it. | `apps/web/src/app/(policies)/*` |
| **AI crawler opt-out** | `robots.ts` blocks the major AI bots; `noai` meta tags are set | `apps/web/src/app/robots.ts`, `apps/web/src/app/layout.tsx` |

**Age-gate inconsistencies:**
- The ToS says **16+** (`terms-of-service/page.tsx:28`).
- Server-side setup validation accepts **16+** (`profile/setup/actions.ts:14`).
- The proxy and setup page then block everyone under **21** (`apps/web/src/proxy.ts:106`, `profile/setup/page.tsx:38`).
- `TESTING.md §1.3` says "must be 16+, 21+ for full access".

So someone aged 16–20 can create an account and then is locked out. The real minimum should be decided and applied consistently.

---

## 6. Website

There is **no separate marketing site** in this repo. The public, logged-out pages live inside the same Next.js app:

| Route | What it is | Completeness |
|---|---|---|
| `/` | Minimal welcome screen with a "Start Posting" button, login link and footer (`apps/web/src/app/page.tsx`). Logged-in users are redirected to `/explore`. | Basic. No screenshots, features or pricing. |
| `/info` | "What is Ostracon?": vision, text-first approach, fragments, and a call to action | Reasonable copy |
| `/terms-of-service`, `/privacy-policy` | Legal pages | Drafts with placeholders; dated Jan 2025 |
| `/support/contact` | Contact form | **Non-functional** (see §3) |
| `/auth`, `/auth/check-email`, `/auth/mfa-verify` | Sign-in | Working |
| `/age-restricted`, `/error`, `/locked` | System pages | `/age-restricted` has a bug (see §9) |

There's no sitemap and no public post or profile pages. Every content route requires login, so search engines can index almost nothing.

---

## 7. Monetisation

- **Stripe subscriptions:** built end to end in code.
  - `POST /api/stripe/checkout` creates a subscription Checkout session.
  - `/api/stripe/portal` opens the customer portal.
  - `/api/stripe/webhook` handles `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `customer.subscription.deleted`.
  - The UI is at `/settings/subscription` (`subscription-manager.tsx`, `plan-card.tsx`).
- **Plans** (from `backup.sql`): Free (A$0), Premium (A$9.99), Pro (A$19.99). Their `features` are `{}`, and `stripe_price_id` must be set per package before checkout can work.
- **No premium features exist yet.** `SubscriptionGate` (`apps/web/src/components/subscription/subscription-gate.tsx`) and `hasFeatureAccess()` (`apps/web/src/utils/subscription.ts`) are defined but **never used**, and `max_photos` isn't enforced. Paying currently unlocks nothing.
- **Paid communities:** "Coming Soon" (see §3).
- **Ads:** none.
- **In-app purchases (Apple/Google):** none. A native iOS/Android app selling digital subscriptions would normally have to use IAP rather than Stripe. Work out the store rules before relying on Stripe in a store build.

---

## 8. Mobile readiness

- **There is no native app.** The repo contains no React Native, Expo, Capacitor or other wrapper. Ostracon is a **mobile-first web app and PWA**: the layout is capped at `max-w-4xl` with a bottom nav, and it ships a manifest, service worker, offline page, Apple web-app meta tags and web push.
- **Groundwork from "Phase 8: pre-mobile prep"** (commit `4bc1538`):
  - shared API response types in `src/types/api.ts` (now `packages/shared/src/api.ts`), "for React Native consumption"
  - a `push_tokens.platform` column that allows `ios`/`android`
- **Main gap for a native client:** most reads are server components and most writes are server actions. A native client would need a real HTTP/JSON API, or would have to talk to Supabase directly and rely on RLS. Today only a few `/api/*` routes exist.

**Missing for App Store / Google Play submission** (assuming a native or wrapped build):
1. A native project (Expo/React Native, or a Capacitor/TWA wrapper around the PWA), plus app icons in all required sizes. The manifest only has one SVG icon.
2. Native push via APNs/FCM. Sending currently skips non-web tokens.
3. **App Store UGC requirements** (Apple guideline 1.2):
   - Report already covers posts, comments, users and photos, but **not DMs**.
   - Block exists.
   - Apple also requires filtering objectionable content, a published contact method, and **acting on reports within 24 hours**.
   - The contact form is broken, there's no `/support` page, and there's no SLA process.
   - Terms the user explicitly agrees to, with zero tolerance for objectionable content, are also expected. There's no acceptance step, and the ToS has placeholders.
4. **Adult/NSFW content:**
   - Apple generally rejects apps whose main purpose includes sexually explicit content. Google Play prohibits sexual content too.
   - The curated `kink` tags (`non-con`, `dub-con`, etc.) and the NSFW opt-in are likely to be a review problem in a store build.
   - Options are a store build with NSFW content hidden, or staying web/PWA-only. This needs a product decision. I'm not a store reviewer, so treat this as a risk flag, not a ruling.
5. **Age rating and age verification:** you'll need the store age-rating questionnaires. Self-declared DOB is the only check, and the 16 vs 21 conflict needs resolving.
6. **Payments:** IAP / Play Billing for digital subscriptions (see §7).
7. **Account deletion in-app:** already present (`/api/account/delete`), which is a store requirement.
8. **Privacy:** a privacy policy URL exists. You'll still need App Privacy "nutrition label" and Play Data Safety answers, covering Sightengine, Stripe, Resend, Giphy, and R2 as data processors (Valkey is self-hosted).
9. **Sign in with Apple:** only required if third-party social logins are offered. Currently there are none (email only), so it's not needed unless OAuth comes back.

---

## 9. TODOs, FIXMEs and obvious gaps or bugs

**Code markers:** a grep for `TODO|FIXME|HACK|XXX` in `apps/web/src/` finds **none**; the seven TODOs listed in the audit plan have been cleaned up. The only "Coming Soon" left is the paid-community option.

**Bugs and gaps found while reading:**
1. **`/age-restricted` queries a table that doesn't exist.** `apps/web/src/app/age-restricted/page.tsx:16` uses `.from("users")`, but the table is `profiles`. The DOB check silently gets nothing, so the "you're now 21, continue" redirect never fires.
2. **Age minimum conflicts:** 16 in the ToS and setup action, 21 in the proxy and pages (§5).
3. **The contact form doesn't submit** (`apps/web/src/components/auth/contact-form.tsx:44`).
4. **The `/support` link is broken.** The age-warning banner links there; only `/support/contact` exists.
5. **The ToS has placeholder sections** (12 Governing Law, 13 Contact).
6. **Push is never triggered.** Nothing calls `/api/push/send`.
7. **There's no cron scheduler** for `publish-scheduled`, `email-digest` and `age-warnings-expire`.
8. **Subscriptions unlock nothing.** `SubscriptionGate` and `hasFeatureAccess` are unused and `max_photos` is unenforced.
9. **DMs bypass server-side safeguards.** Messages are inserted from the client with `supabase.from("messages").insert` (`apps/web/src/components/messages/conversation-content.tsx:161`). That means no text moderation and no rate limiting. RLS and the block trigger still apply. The audit plan (§7.1) wanted this moved to a server action.
10. **DM image/voice uploads skip Sightengine** (`apps/web/src/app/api/upload/route.ts`).
11. **Turnstile can be skipped.** `auth/actions.ts:48` only verifies when a token is supplied (`if (turnstileSecret && formData.turnstileToken)`), so a request with no token skips the check. I haven't checked whether another layer catches this **(unverified)**.
12. **`/admin`, `/appeal` and `/locked` are outside the proxy's protected-route list.** `/admin` guards itself in its layout, but those routes don't get the proxy's age and account-status checks.
13. **`database.types.ts` is stale** (§4). The schema itself is reproducible from `supabase/baseline/000_baseline.sql` plus `supabase/migrations/`.
14. **Docs drift:**
    - `README.md` is still the create-next-app boilerplate.
    - `TESTING.md` describes OAuth (absent).
    - `.env.local` mentions Tenor and reCAPTCHA keys, though the code uses Giphy and Turnstile.
15. **Leftover files:**
    - `bak-components.json` (tracked).
    - `directory_structure.txt` (Oct 2025, untracked, stale).
    - `backup.sql`: a ~400 KB DB dump in the working tree, gitignored. It probably contains real user data **(unverified)**; keep it out of the repo.
    - `tsconfig.tsbuildinfo`.
16. **The latest commit (`66f972b`) is large and mixed:** about 70 files including line-ending churn, labelled only "vulnerability fix October". It's hard to tell from history which change fixed which vulnerability.

---

## 10. Existing docs and plans

| File | What it says |
|---|---|
| `AUDIT_AND_MVP_PLAN.md` (dated 2026-02-22) | A full audit (XSS, missing RLS, PIN bypass, client-side mutations, missing features) and a 6-phase MVP plan: security → core features → DB hardening → performance/UX → cleanup → post-MVP. **Its checkboxes are all unticked, but the commit history says Phases 1–8 were implemented** (`74a219b`, `ebe36b9`, `a5c6ae8`, `d38b0de`, `afe2486`, `4f2e177`, `4bc1538`). The code supports this: RLS migrations, DOMPurify, server actions, search, notifications and so on exist. Phase 6 "post-MVP" items still open: i18n and desktop layouts. Its "Paddle" payments plan was replaced by Stripe. |
| `TESTING.md` | A manual QA checklist across 20 areas (auth, posts, feeds, reactions, comments, DMs, notifications, communities, profile, moderation, payments, email, push, PWA, security, realtime, edge cases), plus an environment and Supabase dashboard checklist. It's framed as "work through each section before public release", so the stated direction is **a public web launch first**. |
| `README.md` | Next.js boilerplate only. |
| `.env.example` | Lists all required services (Supabase, Valkey, Resend, R2, Turnstile, Stripe, Sightengine, VAPID, cron secret, Giphy). |

**Direction, as far as the repo shows:** finish and harden the web/PWA product for a public launch, with paid tiers via Stripe. Phase 8 ("pre-mobile prep") and the `src/types/api.ts` comment show an intent to build a React Native client later, but no mobile work has started. The repo contains no roadmap beyond that.
