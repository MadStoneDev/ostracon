# Web changes needed for the app

What the web app (server) had to add or change so the native app works
fully. **#1–#18, #20 and #21 are done** (web F.9, F.10, E.7, F.12 and F.14;
app F.11, F.13 and F.16; see "Native app changes" in `docs/api.md`); #19 is
planned for Phase H.
Since F.11 the app uses the real routes everywhere: the development
stand-ins and `EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS` are gone. Since F.13
requests, invites and conversation mutes go through their routes too.

Numbers are stable: the web's api.md and older commits refer to them. Each
item keeps its original request below a **Status** line saying what the web
did and what the app does now.

| # | Item | Web | App (F.11, F.13, F.16) |
| --- | --- | --- | --- |
| 1 | `POST /api/auth/otp` | Done (F.9) | Sends and checks codes through the route (`client: "app"`); no Supabase-email fallback |
| 2 | Bearer on the cookie-only routes | Done (F.9, F.10) | Uploads, push, join, export and delete use the routes; the "isn't ready yet" fallbacks are gone |
| 3 | Profile setup and edits | Done (F.9) | Setup: `POST /api/profile/setup` (display name included); Settings › Display name and profile: `PATCH /api/profile` |
| 4 | PIN per device | Decision | Unchanged |
| 5 | Device linking | Already took Bearer | Unchanged |
| 6 | Ostracon+ entitlements | Done (F.10) | `GET /api/me/entitlements`; Schedule hidden without `schedule` |
| 7 | Follow, block, mute routes | Done (F.9) | `PUT`/`DELETE` on `/api/users/:id/follow`, `/block` and `/mute` |
| 8 | `GET /api/search` | Done (F.9, F.10) | The route only; the direct-search stand-in is gone |
| 9 | Supporter flag | Done (F.10) | `is_supporter()` on profiles, `supporter_ids()` in follower lists |
| 10 | `POST /api/conversations` | Done (F.9) | The route only; the stand-in is gone |
| 11 | Message reactions in Realtime | Done (F.10, E.7) | `INSERT`/`UPDATE` only; `DELETE` events ignored; reads skip `removed_at` rows; `PUT`/`DELETE /api/messages/:id/reactions/:key` |
| 12 | Native pushes through Expo | Done (F.10) | Reads `data.userId`; Android channel ids match the server's `CHANNEL_FOR` |
| 13 | Push routes with Bearer | Done (F.9) | Unchanged (already called them) |
| 14 | NSFW in the apps | Done (F.10, `APP_NSFW`) | Sends `X-Ostracon-Client`; nothing else needed |
| 15 | Export and delete with Bearer | Done (F.9) | Delete in the app (owned communities listed); export by email |
| 16 | App Review sign-in | Done (F.10) | Works through #1; nothing in the app |
| 17 | Request and mute routes | Done (F.12) | F.13: Accept, Decline and Block-and-decline call `POST /api/conversations/:id/accept` / `decline`; the mute toggle `PUT`/`DELETE …/mute`; toasts follow `group`; 400, 403 and 404 explained |
| 18 | `supporter` in search | Done (F.12) | F.13: the supporter badge on people in search results |
| 19 | App Attest / Play Integrity | Planned (Phase H) | Nothing yet |
| 20 | Comment likes through the server | Done (F.14) | F.16: `PUT`/`DELETE /api/comments/:id/reactions`, the count and heart from `{ liked, likeCount }`; 403 (blocked) and 404 (gone) explained |
| 21 | Server-only keys in settings | Done (F.14) | F.16: saves leave out every server-only key (`packages/shared/src/settings-server-only.ts`, the web's list) |

Also since F.11, every request to the web (and to Supabase) carries
`X-Ostracon-Client: ios|android`, and every API call handles the account
refusals: `mfa_required` opens the two-step code sheet and `terms_required`
the current Terms (accepted with `POST /api/account/terms`), then the
request is sent again; `suspended`, `banned`, `deactivated`,
`setup_required` and `age_restricted` re-check the gate.

## Sign-in and accounts (F.1)

### 1. `POST /api/auth/otp`: request a sign-in code from the app

**Status: Done (web F.9). The app requests and checks codes with the route; the email shows the code; app requests get the stricter limits.**

**What.** A JSON route doing what the `requestOTP` server action does
(`apps/web/src/app/(auth)/auth/actions.ts`): validate the email, rate limit by email
(`authRateLimiter`), create the user if needed, `generateLink`, and send the
email through Resend. Body: `{ "email": "...", "client": "app" }`.
`200 { "sent": true }`, `400` bad email, `429` rate limited.

The email must show the **6-digit code** prominently (the app types it in;
the magic link opens the website, not the app). `generateLink` returns
`properties.email_otp`: put it in the Resend template.

**Why.** Server actions can't be called from a native app, and the web's
version requires a Turnstile token, which an app can't produce.

**Bot protection.** Replace Turnstile for `client: "app"` with one of:
- App Attest (iOS) / Play Integrity (Android) tokens, verified server-side
  (best; needs an `X-App-Attest`/`X-Play-Integrity` header the app would add), or
- a stricter per-IP and per-email limit for app requests (simplest; e.g. 5 an
  hour per email, 20 an hour per IP).

The app sends `client: "app"` so the server can tell them apart.

**Until then.** Mocked: the app calls Supabase's own `signInWithOtp`, which
only works if Supabase's built-in email is configured. Checking the code
already works: the app calls Supabase `verifyOtp` (type `email`), as the web
does.

### 2. Bearer tokens on the routes that still only read the cookie

**Status: Done (web F.9; every signed-in route takes Bearer since F.10). The app's 401 fallbacks are gone.**

**What.** Use `apiCaller()` / `requestWriteContext()` (Bearer or cookie)
instead of the cookie-only `createClient()` in:

| Route | Used by the app for |
| --- | --- |
| `POST /api/upload` | DM images and voice messages (F.5) |
| `POST`, `DELETE /api/push/subscribe` | Expo push tokens (F.6) |
| `POST`, `DELETE /api/communities/:name/join` | Join, request, leave (F.4) |
| `POST /api/account/delete` | In-app account deletion (F.7) |
| `GET /api/account/export` | Data export (F.7) |

`/api/pin/*` doesn't need it: the app's PIN lock is per device (see #4).

**Why.** The app has no cookie: it signs every request with the account's
access token.

**Until then.** Each feature calls the route with a Bearer token and shows
the server's error if it's refused (`401`). Where a website fallback makes
sense (deletion, export), the app links to the website page.

### 3. Profile setup and edits as JSON routes (display names)

**Status: Done (web F.9). Setup and Settings › Display name and profile call these routes.**

**What.** `POST /api/profile/setup` (username, display name, date of birth,
bio, `acceptedTerms`) and `PATCH /api/profile` (display name, bio, avatar
URL), running the same checks as `updateProfileSetup` and `updateProfile`:
reserved names, uniqueness, `MIN_AGE`, bio sanitising, and the display
name's text moderation (`saveDisplayName`).

**Why.** Display names are written by the server only (migration 011), so
the app can't set one. Reserved usernames are only checked in the server
action, not by the database, so a direct `profiles` upsert could take
"admin" (the app checks the same list, but the server should).

**Until then.** Setup writes what RLS allows, the way the server action does
(`profiles` upsert, `accept_terms()`, `profile_private.date_of_birth`), and
skips the display name. Users set a display name on the website.

### 4. PIN lock: device-local in the app (decision, not a change)

**Status: Decision, unchanged: the app's PIN stays per device.**

The web's PIN lock lives in Valkey (`/api/pin/*`, cookie-only). The app's PIN
is per device and per account (a salted hash in SecureStore), which is how
phone apps usually do it and works offline. Nothing is needed unless you
want one PIN shared across web and app; then `/api/pin/*` needs Bearer
support (#2) and the app would call `check-pin`/`unlock` instead.

### 5. Device sharing for staff: no change needed

**Status: No change was needed; the app sends its install id after sign-in, switch and launch.**

`POST /api/account/device` (api.md › Multiple accounts) already takes
Bearer. The app sends its install id (32 random characters in SecureStore)
after each sign-in, switch and launch (apps/mobile/src/push/DeviceReporter.tsx).

## Feed, posts and writing (F.2)

### 6. Ostracon+ entitlements the app can read

**Status: Done (web F.10): `GET /api/me/entitlements`; `plus_required` for scheduling without Ostracon+. Story covers stay free. The app hides Schedule unless `features` has `schedule`.**

**What.** A way for the app to know what the account can use: e.g.
`GET /api/me/entitlements` → `{ "plus": true, "features": ["schedule",
"story_covers", ...] }`, or a readable `profile_private.plus_until`.
And `POST /api/posts` / chapters should refuse `scheduledFor` (and story
covers) with `403` and a plain message when the account doesn't have them,
if they're Ostracon+ only from Phase F (DESIGN.md lists scheduled posts and
story covers under Ostracon+).

**Why.** The composer offers Schedule. Without entitlements it can't hide it
for people who can't use it, and only the server can enforce it.

**Until then.** Schedule is shown to everyone; whatever the server answers
is shown (a `403` message appears above the composer).

### 7. JSON routes for follow, unfollow, block, unblock, mute, unmute

**Status: Done (web F.9). The app uses the routes, so follows push and are rate limited.**

**What.** `PUT`/`DELETE /api/users/:id/follow`, `/block`, `/mute`, running
the server actions' code: rate limits (`writeRateLimiter`), self-checks,
block's unfollow-both-ways, and **the new-follower push**
(`pushNewFollower`), which only the server can send.

**Why.** api.md says these "aren't locked down yet", so the app writes them
directly as the account, like the web's actions do. But the follow push
and the rate limits live only in the server actions, so follows from the
app don't push and aren't rate limited.

**Until then.** Direct writes (`follows`, `blocked_users`, `muted_users`)
plus `create_notification(p_user_id, p_type: "follow")`, the same calls the
web's actions make.

## People, communities, search and notifications (F.4)

### 8. `GET /api/search?q=&tab=` (JSON)

**Status: Done (web F.9; NSFW follows `APP_NSFW` since F.10). The app's direct search is gone.**

**What.** The web's `loadSearch()` (apps/web/src/lib/server/search.ts) as a route,
returning `SearchResults` as it is now. With `client=app`, leave out
explicit tags (category `kink` and the blocked-tag terms) and NSFW results
whatever the account's opt-in (see "NSFW in the apps" below).

**Why.** The web's search page is a server component. Without the route,
the app would have to reproduce its visibility rules, blocked-tag filtering
and tagged-post matching on the phone.

**Until then (dev builds only, `EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS=true`).** A
simpler direct search runs as the account (RLS applies). It matches public
posts by text only, not by tag, and gives no chapter counts. Explicit tags
are dropped in the app either way (apps/mobile/src/lib/tags.ts).

### 9. Supporter flag readable by others

**Status: Done (web F.10): `supporter_ids()` / `is_supporter()` (migration 014). The app shows the supporter badge on profiles and in follower lists.**

**What.** Show who is an Ostracon+ supporter on profiles, e.g. a
`profiles.is_supporter` column kept up to date by the billing webhook, or
`supporter` added to a profile JSON route.

**Why.** The web reads supporters with the service key
(`supporterIds()` in apps/web/src/lib/server/profiles.ts). The app only has the
account's key, so it can't show the supporter badge.

**Until then.** Verified badges show; supporter badges don't.

## Messages (F.5)

### 10. `POST /api/conversations`

**Status: Done (web F.9). The app uses the route only.**

**What.** Start a chat or group, running the `createConversation` server
action's code: `{ "participantIds": ["uuid"], "title": "string|null",
"isGroup": false }` → `201 { "id": "uuid" }` (or the existing 1:1's id,
`200`). Errors as `{ "error": "…" }` with the action's wording
(`message_permission` refusals, blocks), `429` from `messageRateLimiter`.
It must also send the **group-invite pushes** (`pushGroupInvites`).

**Why.** api.md covers sending messages but not starting a conversation.
Without the route the app would skip the rate limit and invite pushes.

**Until then.** Production builds say "Starting a chat from the app isn't
ready yet. Start it on the website, then carry on here." Development
builds with `EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS=true` follow the action's
steps as the account (RLS applies). Accepting, declining, muting and
reacting use the same direct writes the web's actions make. (Since F.11
reacting, and since F.13 accepting, declining and muting, use routes: #11,
#17.)

### 11. Message reactions in Realtime

**Status: Done (web F.10, migration 013; removals as updates since E.7, migration 017). The app listens for `INSERT` and `UPDATE`, ignores `DELETE`, reads only rows with `removed_at` null, and reacts through `PUT`/`DELETE /api/messages/:id/reactions/:key`.**

**What.** Add `message_reactions` to the `supabase_realtime` publication
(the baseline publishes only `fragments`, `fragment_comments`, `messages`
and `notifications`).

**Why.** The app (and the web, if it wants) can then show reactions from
the other people in a chat as they happen.

**Until then.** Your own reactions show at once; other people's show the
next time the chat is opened.

## Push (F.6)

### 12. Send native pushes through Expo

**Status: Done (web F.10): `data.userId`, `channelId`, `@handle ·` on shared devices, receipts. The app's channels (`messages`, `activity`, `stories`) match the server's; `priority_report` and mixed batches land in `activity`.**

**What.** In `apps/web/src/lib/push/dispatch.ts`, where a summarised payload goes
to the user's `push_tokens` with `platform = 'web'`, also send it to their
`ios` and `android` tokens (`ExponentPushToken[…]`) via the Expo Push API:

- `POST https://exp.host/--/api/v2/push/send` with an array of up to 100
  messages, using an Expo access token (`EXPO_ACCESS_TOKEN`; turn on
  "Enhanced security for push notifications" in the Expo project).
- Each message:
  ```json
  {
    "to": "ExponentPushToken[…]",
    "title": "<payload.title>",
    "body": "<payload.body>",
    "data": { "url": "/messages/<id>", "userId": "<recipient user id>", "category": "message" },
    "sound": "default",
    "channelId": "messages | activity | stories",
    "threadId": "<payload.tag>",
    "priority": "high"
  }
  ```
  `channelId` by category: message and message_request → `messages`;
  reply, reaction and follow → `activity`; chapter → `stories`
  (apps/mobile/src/lib/push.ts `CHANNEL_FOR`). `priority_report` is staff-only:
  `activity`. **`data.userId` is required**: one phone can be signed in to
  up to 5 accounts with the same token, and the app uses it to switch to
  the right account when the push is tapped (and ignores pushes for
  accounts no longer signed in there).
- **Same token, several accounts.** `push_tokens` is unique on
  `(user_id, token)`, so one device can hold rows for several users. That's
  intended. When it does, prefix the title with the account
  (`"@sal · New message"`) so the person knows which account it's for.
- **Receipts.** Keep the ticket ids and fetch receipts
  (`/--/api/v2/push/getReceipts`) from the existing `push-flush` cron after
  15 minutes or more. Delete the token rows for `DeviceNotRegistered`
  (the native version of the 404/410 pruning `dispatch.ts` does for web).
  Log `MessageTooBig`, `MessageRateExceeded` and `InvalidCredentials`.
- Everything else stays as it is: `wantsPush` per category,
  muted conversations, muted and blocked senders, the one-push-a-minute
  slot (`claim_push_slot`) and batching into one summary. These apply per
  user, so a phone with two accounts can get one push for each.
- Don't put message text in the push when the recipient has a PIN
  (`hasPin` on the web): the lock screen would show it. Use "New message"
  instead. The app's own PIN is on the device (#4), so ideally a
  `push_previews` setting (on by default, off for PIN users) decides.

**Why.** api.md and `dispatch.ts` deliver web push only ("native comes in
Phase G"). The app registers `ios`/`android` tokens but nothing is sent to
them yet.

**Until then.** The app registers its token for every signed-in account
(`POST /api/push/subscribe` with `platform: ios|android`, which needs #2's
Bearer support) and handles taps, the badge and channels. No pushes arrive.

### 13. Push routes: Bearer and the token's account

**Status: Done (web F.9).**

**What.** `POST`/`DELETE /api/push/subscribe` with Bearer (#2). Also accept
`platform` only from `web | ios | android` (any string is stored today),
and on `POST` for a native token, `last_used_at` is enough. The app calls
`DELETE` before signing an account out, and re-registers all its accounts
each launch.

**Why.** Without Bearer, native tokens can't be registered at all.

## Feel and compliance (F.7)

### 14. NSFW in the apps

**Status: Decided and done (web F.10): `APP_NSFW` (`follow_web` default, or `off`), enforced in the API and row-level security (migration 015). The app sends `X-Ostracon-Client` on every request.**

**What.** Decide, and make the server enforce, what the store apps show
to accounts that turned on Show NSFW on the website. Two options:

- **A (recommended for review): no NSFW in the apps at all.** The feeds,
  search (#8), story and post reads take a `client=app` marker (header
  `X-Ostracon-Client: ios|android`) and leave NSFW posts, stories and
  communities out whatever the opt-in. The opt-in keeps working on the web.
- **B: follow the web opt-in** (what the app does now): NSFW appears only
  for 21+ accounts that opted in on the website, blurred by default, never
  switchable in the app. App Store guideline 1.1.4 and Google Play's
  sexual content policy make this a review risk even with a 17+ / Mature
  rating, so it needs a clear "adult content is opt-in on the website only"
  note in the review notes.

Either way, RLS reads (posts by id, profiles, communities) must keep
hiding NSFW from accounts without the opt-in, as they do now.

**Why.** The app reads feeds and posts as the account, so it shows
whatever the server returns. Only the server can apply a per-client rule
everywhere (feeds, deep links, search, notifications' excerpts).

**Until then.** Option B: the app never offers the switch (Settings shows
"Show NSFW posts: On/Off · Change this on the website"), filters NSFW out
client-side on lists it builds when the opt-in is off, and blurs NSFW
unless the account turned blur off. Explicit tags are never shown in the
app (apps/mobile/src/lib/tags.ts), whatever the option.

### 15. Account deletion and export with Bearer

**Status: Done (web F.9), with the emailed export link. The app deletes in place and emails the export.**

**What.** `POST /api/account/delete` and `GET /api/account/export` with
Bearer (part of #2). The app calls delete with `{ "confirm": "<username>" }`.
Optionally a lighter `GET /api/account/export?format=email` that emails the
export link, since a JSON download is awkward on a phone.

**Why.** App Store guideline 5.1.1(v) requires starting account deletion
inside the app. The app has the screen; it falls back to the website until
the route takes the app's token.

## Store readiness (F.8)

### 16. A sign-in that App Review can use

**Status: Done (web F.10): `REVIEW_ACCOUNT_EMAIL` + `REVIEW_ACCOUNT_CODE`.**

**What.** One review account whose one-time code is fixed, e.g. an env
allowlist `REVIEW_ACCOUNTS=email:code` checked by `POST /api/auth/otp`
(#1) and a matching verify path, limited to that email, rate limited, and
easy to turn off after review.

**Why.** Apple and Google reviewers must be able to sign in, and email
codes go to an inbox they can't read. Without it, give them access to a
real inbox for the review account (worse: it changes per review).

**Until then.** Nothing in the app; STORE.md's review notes have a
placeholder.

## Found in F.11 (nice to have, not blocking)

### 17. JSON routes for message requests and muting a conversation

**Status: Done (web F.12; app F.13). The inbox's Accept, Decline and Block-and-decline call `POST /api/conversations/:id/accept` and `…/decline`; the conversation menu's mute toggle calls `PUT`/`DELETE …/mute`. The toast says "Joined the group" / "Left the group invite" from the answer's `group`. A 404 drops the request ("isn't here any more"), a 400 on Decline opens the chat ("already accepted"), a 403 explains that the sender can't accept their own request.**

**What.** `POST /api/conversations/:id/accept`, `.../decline` and
`PUT`/`DELETE /api/conversations/:id/mute`, running the web's
`acceptMessageRequest`, `declineMessageRequest` and mute actions.

**Why.** These are the last writes the app makes straight to the tables
(`conversation_participants`, `conversations`, `muted_conversations`),
the way the web's actions do. They work under RLS, but a route would keep
rate limits and any future checks in one place, as with follows (#7).

**Until then.** Direct writes as the account (until F.13).

### 18. Supporter flag in search results

**Status: Done (web F.12; app F.13). People in search results show the supporter badge from `supporter`.**

**What.** `supporter: boolean` on `people` in `GET /api/search`.

**Why.** The app shows supporter badges on profiles and follower lists by
calling `supporter_ids()`; search results would need a second call per
search.

**Until then.** Search results showed no badge (until F.13).

### 19. App Attest / Play Integrity on sign-in

**What.** The web's own TODO (api.md › Sign-in): verify App Attest (iOS)
and Play Integrity (Android) tokens on `POST /api/auth/otp` and relax the
per-IP limit for verified installs. The app would add the header.

**Why.** The per-email and per-IP limits are the only bot protection for
app sign-in today; people behind one IP (a workplace, a carrier NAT) share
20 attempts an hour.

**Until then.** Nothing in the app.

## Found in F.14 (web changes the app had to follow)

### 20. Comment likes through the server

**Status: Done (web F.14; app F.16). The app likes with `PUT /api/comments/:id/reactions` and unlikes with `DELETE` (Bearer, no body) and shows the `{ liked, likeCount }` the route answers. A 403 without an account code says one of them has blocked the other; a 404 says the comment isn't there any more; both put the heart back. Likes are still read directly (`comment_reactions`).**

**What.** Migration 018 refuses direct inserts and deletes on
`comment_reactions`; likes go through the route, which checks the comment
and post are visible, refuses a like across a block (not on an anonymous
author's comment), rate limits and notifies once.

**Why.** The same rules and notification for the web and the app, in one
place (`apps/web/src/lib/server/comment-reactions.ts`).

**Until then.** Liking a comment in the app failed with `42501` (from
migration 018 until F.16).

### 21. Server-only keys in `profile_private.settings`

**Status: Done (web F.14; app F.16). The app's saves drop every server-only key with `withoutServerOnlySettings` from `packages/shared/src/settings-server-only.ts`, the list the web and the database use.**

**What.** The database refuses a client that adds or changes a
server-only settings key (NSFW opt-in, date of birth and age, moderation,
billing, Ostracon+). Preferences are unchanged and still written directly.

**Why.** None of these is read from `settings`; the names are reserved so a
copy can never be taken for the real value.

**Until then.** The app left out `allow_sensitive_content`, `show_nsfw` and
`date_of_birth`, which was enough: it never writes the others.
