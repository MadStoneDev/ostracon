# Ostracon API

Posts, comments, messages and reports are written only through the server.
Since migration 006 the database refuses direct `INSERT`/`UPDATE` on
`fragments`, `fragment_comments` and `messages`, and every write to a report or
moderation table, from the anon and authenticated roles. The web app's server
actions and these JSON routes run the same code (`apps/web/src/lib/server/*`), so every
write gets:

- HTML sanitising (posts and comments: only the editor's tags and classes),
- the self-harm check (a comment or message still goes through, the
  response says `showCrisisResources: true` and staff are alerted; a post or
  chapter going live asks first whether it's sensitive, `409
  confirm_sensitive`, see Posts),
- text moderation (harmful text is queued for staff as a keyword flag),
- the DM safety tiers (threats and slurs are not sent),
- rate limits (20 writes a minute; 30 messages a minute), and
- an account check (suspended, banned and deactivated accounts can't write).

The native apps should use these routes.

## Authentication

Send the user's Supabase access token:

```
Authorization: Bearer <access_token>
```

The web app may instead rely on its session cookie. If both are sent, the
Bearer token wins (an invalid token is `401`; it never falls back to the
cookie). Requests with a body must send `Content-Type: application/json`
(anything else gets `415`; `POST /api/upload` takes `multipart/form-data`),
which also stops other sites posting forms with the cookie.

### Account rules (all clients)

Every signed-in route takes the session cookie or a Bearer token and goes
through one of two gates, which apply the same rules to both, the rules the
web's proxy applies to pages. `apiAuth()` (`apps/web/src/lib/server/api-auth.ts`: the
routes added for the native apps, such as sign-in, profile, people, search,
conversations, uploads, push, communities' join, starting, editing and
moderating communities, appeals, threads, account export and deletion)
applies all of them. `apiCaller()` (`apps/web/src/lib/server/api.ts`: posts,
comments, messages, reactions, stories, feeds, reports, PIN, Stripe)
applies two-factor and the Terms, and the write services check the
account's status themselves. Both share `apps/web/src/lib/server/caller-gate.ts`.

| `code` (with `403`) | When |
| --- | --- |
| `suspended` | Suspended, until `suspendedUntil` (sent when the suspension is timed). An ended suspension no longer counts. |
| `banned` | Banned. |
| `deactivated` | Deactivated. |
| `setup_required` | No profile yet (username and date of birth): call `POST /api/profile/setup`. |
| `age_restricted` | Under 21. |
| `mfa_required` | The account has two-factor turned on and the session is `aal1`. Verify a TOTP code with supabase-js (`mfa.challenge` and `mfa.verify`), then retry with the new `aal2` access token. |
| `terms_required` | The current Terms of Service and Privacy Policy aren't accepted. Also sends `termsVersion`, `privacyVersion` and `acceptAt: "/api/account/terms"`: show the documents and `POST` there. |

**Setting up and turning off two-step sign-in** has no route: both apps use
supabase-js with the user's session (F.34; the app's Settings › Security and
the website's settings/security take the same steps). Setting up: remove any
unverified TOTP factor left by a cancelled setup (`mfa.listFactors`,
`mfa.unenroll`), `mfa.enroll({ factorType: "totp" })`, show its QR code
(`totp.qr_code`, an SVG data URI; the app draws it with react-native-svg via
`qrSvgFromDataUri()` in `packages/shared/src/account-copy.ts`) and its
`totp.secret` to copy, then `mfa.challengeAndVerify` with a code from the
authenticator; cancelling unenrolls the new factor. Turning off asks for a
current code first: `mfa.challengeAndVerify`, then `mfa.unenroll`.

```json
{ "error": "Your account is suspended.", "code": "suspended", "suspendedUntil": "2026-12-20T00:00:00Z" }
```

```json
{ "error": "Please accept the updated Terms of Service and Privacy Policy to continue.", "code": "terms_required", "termsVersion": "2026-12-08", "privacyVersion": "2026-12-08", "acceptAt": "/api/account/terms" }
```

Exceptions: `POST /api/profile/setup` works before setup (and records the
Terms itself, so it isn't asked for them); export, deletion and removing a
push token (`DELETE /api/push/subscribe`) stay open to restricted accounts
and before the Terms are accepted, so people can always take their data,
leave, and sign out. `/api/account/terms` is open before the Terms are
accepted (that's what it's for), and so are the web's PIN lock checks
(`/api/pin/check-lock`, `check-pin`, `unlock`: `/locked` comes before the
Terms on the web). Two-factor applies everywhere except removing a push
token and `POST /api/account/device` (sent straight after sign-in). Routes
that take no user (sign-in, the Stripe webhook, cron jobs with
`CRON_SECRET`) don't use the gates.

### `GET /api/account/terms` and `POST /api/account/terms`

`GET`: the current versions and whether the caller accepted them.

```json
{ "termsVersion": "2026-12-08", "privacyVersion": "2026-12-08", "termsUrl": "/terms-of-service", "privacyUrl": "/privacy-policy", "accepted": false }
```

`POST { "termsVersion": "2026-12-08", "privacyVersion": "2026-12-08" }`
accepts them (the web's `/accept-terms`; `accept_terms()` stamps the time).
The versions must be the current ones, so the app can't accept a document it
didn't show: anything else is `409` with the current versions. `200`: the
same body as `GET`, `accepted: true`. Write rate limit.

### `GET /api/account/restriction`

Why the account is paused, for the app's suspended page (F.25; the web's
`/error` page reads the same thing). Works while suspended or banned (it is
one of the few routes that does). Reading rate limit.

```json
{ "status": "suspended", "until": "2026-12-20T00:00:00Z", "rule": "Be kind", "note": "Please be kind.", "since": "2026-12-01T00:00:00Z" }
```

`status` is `active`, `suspended`, `banned` or `deactivated`. `rule` is the
rule the moderator picked and `note` their note to you (both `null` when
there isn't one; always `null` when active). Show `rule` as "…for breaking
a rule: <rule>" and `note` after "Moderator's note:"
(`restrictionRuleText` and `RESTRICTED.noteLabel` in
`packages/shared/src/account-copy.ts`).

**Rate limits** are kept in Valkey and **fail closed**: over the limit is
`429` (with `Retry-After` in seconds); Valkey unreachable is `503` ("try
again in a moment"), never let through. Limits are per account unless noted.

**Which client.** The native apps send `X-Ostracon-Client: ios` or `android`
(or `client: "app"` in the body or query, where noted). The web never sends
a Bearer token, so any Bearer request counts as an app request too. The
server uses it for NSFW in the apps (below) and to pick the app's sign-in
protection.

### NSFW in the apps (`APP_NSFW`)

Set on the web server:

| `APP_NSFW` | The apps show |
| --- | --- |
| `follow_web` (default, also when unset) | NSFW only to 21+ accounts that turned on Show NSFW posts, on the website or in the app (`PUT /api/me/nsfw`). |
| `off` | No NSFW posts, stories or communities in any app request (feeds, posts by id, profiles, stories, communities, search, notifications), whatever the account's setting. Authors still see their own. The app has no NSFW switch, and turning it on from an app is refused. |

Anything else counts as `off`. The web is never affected. The API filters
app requests itself; because the apps also read straight from Supabase,
`off` holds in row-level security too (migration 015): the server records
each app's auth session (`app_sessions`, by the access token's
`session_id`, which survives refreshes) on its first Bearer request, on
`POST /api/account/device` and on app sign-in, and mirrors `APP_NSFW` into
the database (`app_settings`) on those and every minute from the
push-flush cron. `viewer_shows_nsfw()` is then false for app sessions, NSFW
communities are hidden from them, and so are notifications about NSFW
posts.

### App configuration

#### `GET /api/app/config`

No sign-in. What the app needs from the server before anything else (F.37),
for the platform in `X-Ostracon-Client`. The app asks at launch, each time it
comes back to the front and when Settings is pulled to refresh, and keeps the
last answer for when it's offline; nothing needs a new build. Never cached.

`200` `{ "webOnlySettings": ["nsfw"], "adultContent": true }`

- `adultContent`: false while `APP_NSFW` is `off`.
- `webOnlySettings`: settings to change on the website instead of in the
  app, from two variables on the web server, **both empty by default**
  (everything works in the app):

| Variable | For |
| --- | --- |
| `APP_WEB_ONLY_SETTINGS_IOS` | The iOS app |
| `APP_WEB_ONLY_SETTINGS_ANDROID` | The Android app |

Each is a comma-separated list of keys, e.g. `nsfw` or `nsfw,tags`. The app
then shows "Change this on the website" under the setting, and tapping it
opens the page below. Spaces and capitals don't matter; a key that isn't in
the table is ignored and logged (`[app-config] …`). A client that isn't one of
the two apps gets an empty list.

| Key | Setting | Opens |
| --- | --- | --- |
| `nsfw` | Show NSFW posts | `/settings` |
| `blur_nsfw` | Blur NSFW posts | `/settings` |
| `who_can_message` | Who can message me | `/settings` |
| `open_cws` | Open content warnings automatically | `/settings` |
| `private_profile` | Photos and reactions for mutuals only | `/settings` |
| `show_reacted` | Show posts I've reacted to | `/settings` |
| `tags` | Blocked & muted tags | `/settings/content` |
| `muted_words` | Muted words | `/settings/muted-words` |
| `people` | Blocked & muted people | `/settings/people` |
| `profile` | Display name & profile | `/settings/profile` |
| `notifications` | Notifications | `/settings/notifications` |
| `appeals` | Appeals | `/appeal` |
| `download_data` | Download my data | `/settings` |

There is no key for deleting your account (Apple requires it in the app), nor
for what belongs to the phone (appearance, Security with its PIN, signed-in
accounts). This only changes where the app sends people: the routes keep
working for the app. The list is `WEB_ONLY_SETTINGS`,
`packages/shared/src/app-config.ts`.

## Responses

Success is a JSON object (below). Errors are:

```json
{ "error": "Human-readable message" }
```

| Status | Meaning |
| --- | --- |
| 400 | Invalid input (missing content, too long, unknown reason...) |
| 401 | No valid session or token |
| 403 | Not allowed: not your post, comments closed, account suspended or banned, blocked, not in the conversation, two-factor or Terms needed (`code`), an Ostracon+ perk (`plus_required`) |
| 404 | Post, comment, message, conversation or user not found (or not visible to you) |
| 409 | Conflict: already reported, username taken, profile already set up, communities still owned, a quoted post gone (`quote_unavailable`), crisis wording needs a sensitive answer (`confirm_sensitive`) |
| 415 | Body isn't `application/json` |
| 422 | Message not sent by the DM safety check (`blocked` says why), or an image refused by the image check |
| 429 | Too many requests: slow down (`Retry-After` says how long) |
| 500 | Server error |
| 502 | An outside service (email, storage) failed: try again |
| 503 | Rate limiting (Valkey) or the image check is unavailable: try again shortly |

`showCrisisResources: true` on a comment or message means the text had
self-harm language: it was published, and the app should show the crisis
panel (13 11 14, 000, findahelpline.com) to the author. Posts and chapters
don't send it any more (F.32): they ask first (`409 confirm_sensitive`, see
Posts).

## Sign-in

### `POST /api/auth/otp`

Email sign-in by 6-digit code, for the web and the apps. No auth. The same
route sends the code and checks it.

**Send a code.** Creates the account if the email is new, and emails a
6-digit code (large, in the subject too) with a sign-in link. For
`client: "app"` the email says to enter the code in the app; the link opens
the website.

| Field | Type | Notes |
| --- | --- | --- |
| `email` | string | Required. Trimmed and lower-cased. |
| `client` | string | `"app"` from the native apps (or send `X-Ostracon-Client`); anything else is the web. |
| `turnstileToken` | string | Web only: required in production. |

`200`: `{ "sent": true }`

**Check a code.** Same body plus `"code": "123456"`.

- App: `200`
  ```json
  {
    "session": { "access_token": "…", "refresh_token": "…", "expires_at": 1767225600, "expires_in": 3600, "token_type": "bearer" },
    "user": { "id": "uuid", "email": "sal@example.com" },
    "needsSetup": false
  }
  ```
  Pass `session` to supabase-js `setSession()`. `needsSetup: true` means go
  to profile setup (`POST /api/profile/setup`).
- Web: signs the browser in (cookies; other accounts on the browser stay
  signed in) and answers `200 { "signedIn": true, "needsSetup": false, "redirectTo": "/explore" }`.
  `409` when 5 accounts are already signed in on this browser.

Sign-in isn't refused for suspended or banned accounts (they need to sign in
to appeal); the account rules apply on the other routes.

| Status | When |
| --- | --- |
| 400 | Not an email address; code isn't 6 digits; wrong or expired code (`code: "invalid_code"`) |
| 403 | Web: Turnstile missing or failed (`code: "turnstile"`) |
| 415 | Not JSON |
| 429 | Rate limited (below) |
| 502 | The email couldn't be sent |
| 503 | Valkey unavailable |

**Bot protection.** The web must pass Turnstile to send a code. The apps
can't run Turnstile, so app requests get strict limits instead: **5 codes an
hour per email** and **20 requests an hour per IP** (sending and checking),
on top of the shared **5 a minute per email** (sending and checking, web and
app).

**App Review sign-in.** Apple's and Google's reviewers can't read the
review account's inbox. With `REVIEW_ACCOUNT_EMAIL` and
`REVIEW_ACCOUNT_CODE` (6 digits) set, that one address signs in with that
code: asking for a code sends no email (`200 { "sent": true }`), and
checking the review code returns a session as above. Only that email;
**10 attempts an hour** in all (plus the limits above); every successful use
is written to the audit log (`auth.review_sign_in`, with the client and IP).
With either variable unset it is off entirely, and the address signs in
like any other. Unset them after review.

> **Planned for Phase H (WEB-CHANGES #19):** verify App Attest (iOS) and Play Integrity (Android)
> tokens on app requests (e.g. an `X-App-Attest` / `X-Play-Integrity`
> header), and relax the per-IP limit for verified installs. Until then the
> limits above are the only bot protection for app sign-in.

## Posts

### `POST /api/posts`

Create a post.

| Field | Type | Notes |
| --- | --- | --- |
| `content` | string | Required. Editor HTML, up to 50,000 characters after sanitising. |
| `title` | string | Up to 300 characters. |
| `isDraft` | boolean | Default `false`. |
| `isNsfw` | boolean | Default `false` (set automatically if the text needs it). |
| `commentsOpen` | boolean | Default `true`. |
| `reactionsOpen` | boolean | Default `true`. |
| `visibility` | string | `public` (default), `followers`, `mutuals` or `ghost` (shown as "Link only": not in feeds or search; anyone signed in with the link can read it, and links can be forwarded). The apps use the shared labels in `packages/shared/src/post-rules.ts` (`VISIBILITY_OPTIONS`). |
| `communityId` | uuid | Post in a community (you must be a member and not banned). |
| `tagIds` | uuid[] | Existing tags. Up to 20 tags in all (with `customTags`). |
| `customTags` | string[] | New tags by name: 2–30 characters, letters, numbers, spaces, `-` and `_`. Blocked terms (`packages/shared/src/blocked-tags.ts`) are refused with `400` and a message naming the tag. |
| `isAnonymous` | boolean | Default `false`. Shown as "Anonymous" to everyone else. Only with `public` or `ghost` visibility, not in a thread or story, whatever else is sent: `400` "Anonymous posts can be Public or Link only, not Followers or Mutuals.", "Threads show your name, so an anonymous post can't be part of one." or "Stories show your name, so a chapter can't be anonymous." (the database refuses them too). Clients ask before a change that would widen the audience or show the name (F.30); the server never changes visibility or anonymity to make a request fit. |
| `contentWarning` | string | Optional, up to 60 characters (trimmed; empty means none). Readers see the post collapsed behind it. |
| `seriesSlug` | string | Join one of your threads (F.39: picked in Write's "Add to a thread"; its `slug` from `GET /api/me/threads`). `404` if you have no thread with that slug. The thread's name comes from the thread. |
| `seriesTitle` | string | Without `seriesSlug`: start a **new** thread with this name. It gets a slug none of your threads has (`night-shifts`, then `night-shifts-2`…), so a post never joins an old thread because its name matches (F.39). |
| `seriesPosition` | number | Part number in the thread (1–9999). Left out: the thread's next part (1 for a new thread). |
| `storyId` | uuid | A chapter of your story (Story mode). Same as `POST /api/stories/:id/chapters`; see Stories. |
| `scheduledFor` | ISO time | Publish later: an Ostracon+ perk (see Ostracon+). A time in the past publishes now. |
| `allowReposts` | boolean | Default `true` (a new chapter: the previous chapter's setting). Off: nobody can repost it (quotes too). Only matters for public posts with a name. Kept through drafts. |
| `isSensitive` | boolean | Marks it sensitive (F.32; see Sensitive posts): Support and Relate reactions only, no reposts or quotes, not in Hot. Left out or `false`: not sensitive, except that crisis wording is then refused with `409 confirm_sensitive` (below). The apps send it every time (F.33). |
| `sensitiveConfirmed` | boolean | The writer was asked (`409 confirm_sensitive`) and chose "Post as is" (F.33): crisis wording goes up without being marked sensitive. |
| `quoteOf` | uuid | A quote post: the post it quotes. The original must be public, not anonymous, live, allow reposts, and not blocked either way, else `409` with `code: "quote_unavailable"` ("The post you're quoting isn't available any more."): the composer offers to post without it. Not for chapters. Its author is notified (`quote`) when the quote goes live. Can't be changed later, only taken off (`PATCH` with `quoteOf: null`). |

`201`:

```json
{ "id": "uuid" }
```

**Crisis wording asks first (F.32).** When a post or chapter is about to go
live (posted now, scheduled, published from a draft, or a live post's words
edited) and its title or text has self-harm language (the DM safety
check's list, `packages/shared/src/dm-safety-terms.ts`, which includes
slang like "kms", "unalive" and "sewerslide"; "kms" straight after a number,
"10 kms" or "10kms", is a distance and doesn't count), and the request
isn't marked sensitive (`isSensitive: true`) and doesn't say the writer
chose to post it as is (`sensitiveConfirmed: true`), it's refused and
nothing is saved:

```json
{ "error": "Before this goes up, choose whether to mark it as sensitive.", "code": "confirm_sensitive" }
```

with status `409`. Ask the writer (`CONFIRM_SENSITIVE_PROMPT` in
`packages/shared/src/post-rules.ts`, the "This sounds like a heavy one"
sheet) and send the same request again with `isSensitive: true` ("Mark
sensitive and post") or `sensitiveConfirmed: true` ("Post as is"): either
posts it. `isSensitive: false` alone isn't an answer (F.33: the apps send
it every time, so the switch being off can't count as one). Drafts
saved as drafts aren't asked; a post already marked sensitive isn't asked
again; an edit to a live post that doesn't change its words isn't asked.
Scheduled posts are asked when they're scheduled, never when the job
publishes them. Whatever the answer, staff get a top-priority flag and a
push when the post is published, as before. This replaces the crisis panel
after posting; comments and messages are unchanged.

### `PATCH /api/posts/:id`

Edit your own post (anonymous ones included) or chapter. Send only the fields
to change (same fields as above, except `storyId`: a chapter stays in its
story, and a post can't become a chapter, and `quoteOf`, which can only be
taken off with `quoteOf: null`); the rest keep their values.
Removed posts can't be edited, nor archived ones (`403`, see Post rules).

**Threads (F.39).** Leaving out both `seriesSlug` and `seriesTitle` keeps
the post in its thread (`seriesPosition` alone changes its part number).
Sending the post's own thread back (its slug, or its name) keeps it there.
`seriesSlug` set to another of your threads moves it there; `seriesTitle`
alone starts a new thread; both `null` (or `""`) take it out of its thread.

**Versions (F.35).** Send `revision`, the version you started from:
`fragments.revision`, also in `GET /api/me/drafts/:id` and in this route's
answer. It goes up by one with every change to the post's words or
settings. If the post has changed since, the answer is `409` with
`code: "post_changed"` ("This post changed. Reload to see the latest.") and
nothing is saved: keep what the writer typed and show the message. Without
`revision` an edit still can't overwrite one that lands while it runs, and
fields left out are never reset, but it can't take Anonymous off a published
post (`409 post_changed`). `400` if it isn't a whole number.

**Anonymous after publishing.** Turning `isAnonymous` on for a published post
hides your name on the post, your comments on it and, in the same database
transaction, every notification about it that came from you (mentions,
quotes, reposts, reactions, comments), and drops pushes still waiting that
name you (migration 031). People already notified may have seen it: ask
first (`ANONYMOUS_AFTER_PUBLISHING_PROMPT`). Turning it off puts your name
back on all of them. The anonymity rules are
checked against the post as it will be (a field left out counts as its
current value), so `{ "isAnonymous": true }` on a Followers post is `400`.

**Publishing a quote draft.** `{ "isDraft": false }` on a draft that quotes
a post checks the original again: if it was deleted, stopped allowing
quotes or is otherwise no longer quotable, `409` with
`code: "quote_unavailable"` and nothing changes. Send `quoteOf: null` with
it to publish without the quote.

**Communities.** The community's rules (you're a member, not banned, allowed
to post there) are checked every time something goes up: publishing a draft
or a chapter (its story's community), scheduling, and any change to a post
that isn't up yet, as well as whenever `communityId` changes (F.35). `403`
with the reason, and nothing changes. A post that's already up can still be
edited after you leave or are banned, and a draft can still be saved.

**Tags.** Sending `tagIds` or `customTags` (either, or both) replaces the
post's tags with exactly those: this is how carrying on with a draft changes
its tags. The rules are the same as posting: up to 20 in all, explicit terms
refused (`400`, and nothing is saved), new names created, an existing tag
matched by name in any case. Send both as `[]` to remove every tag; leave
both out to keep them. The apps send the tags as typed, by name, in
`customTags`.

`isSensitive` left out keeps the post's setting; crisis wording going live
may be refused with `409 confirm_sensitive` as for `POST` (retry with
`isSensitive: true` or `sensitiveConfirmed: true`). Turning it on for a published post removes
its reactions outside Support and Relate, its reposts, and hides quotes of
it (see Sensitive posts).

`200`: `{ "id": "uuid", "revision": 4 }`. If the tags couldn't be changed
after the post was saved, the `500` has `revision` too: use it to try again.

A post scheduled while supporting keeps its time when edited after support
lapses; moving it to a new future time needs Ostracon+.

**Scheduled posts (F.36).** A scheduled post waits as `is_draft: true` with
`scheduled_for` set and no `published_at`, so nothing that leaves out drafts
can show it. Only its writer can read it, and nothing compares
`published_at` with the clock any more. A post put up straight away is never
scheduled, whatever time it carries. In `PATCH`:

| Sent | A scheduled post | 
| --- | --- |
| no `scheduledFor`, or its own time | keeps its time |
| a later `scheduledFor` | moves |
| `scheduledFor: null` (or a past time) with `isDraft: false` | goes up now |
| `scheduledFor: null` (or a past time) without `isDraft` | back to a draft |
| `isDraft: true` | back to a draft |

A post that's already up can't be scheduled: `400` ("This post is already
up, so it can't be scheduled.").

The publishing job releases a post at its first run after the time (never
before it), and `published_at` is the moment it really went up. In one step,
and only if nothing about the post changed meanwhile
(`release_scheduled_post()`, migration 033), it checks again that:

- **you can post in its community** (or the chapter's story's). If not:
  back to your drafts with the notification
  `scheduled_unpublished_community`;
- **the post it quotes can still be quoted** (not deleted, private, marked
  sensitive, closed to reposts or blocked either way). If not: back to your
  drafts, `quoteOf` kept, with `scheduled_unpublished`. Publishing it again
  asks as any quote draft does (`409 quote_unavailable`);
- **crisis wording was answered for**: marked sensitive, or "Post as is" when
  it was scheduled. If not: back to your drafts with
  `scheduled_unpublished_sensitive`.

Each notification has the post's `fragment_id` and links to
`/post/:id/edit` (the app opens the draft). The push
(`category: "post_status"`, whatever the push settings) says the same and
never includes the post's text.

**Held (G.1).** While the writer is suspended or banned, nothing of theirs
is released: it stays scheduled, with no notification, and goes up at the
first run after the suspension ends. Staff can move it all to the writer's
drafts instead (`unschedule_posts_of()`, migration 035; audited as
`posts.unschedule`, and the writer is told).

**Deleting a community (G.1)** sends everything scheduled in it back to its
writers' drafts, without the community, in the same step (a trigger,
migration 035), with the notification `scheduled_community_deleted`. They are
never published without it.

**Your Scheduled list** is [`GET /api/me/scheduled`](#get-apimescheduled).

An error isn't an answer: if a check can't be read, the post stays scheduled
and the next run tries again. After 3 failed runs in a row, staff get a push.

### `DELETE /api/posts/:id`

Delete your own post. `200`: `{ "deleted": true }`

### Formatting (all clients)

Post, thread and chapter text is the web editor's HTML; the server
sanitises it (`apps/web/src/utils/sanitize-html.ts`) and drops anything
else. Since F.27 the formatting both clients offer is the same
(`packages/shared/src/rich-text.ts`, `POST_FORMATS`):

| Format | HTML stored | App composer types |
| --- | --- | --- |
| Bold | `<strong class="font-bold">` | `**bold**` |
| Italic | `<em class="font-italic">` | `_italic_` (or `*italic*`) |
| Strikethrough (new in F.27) | `<s>` | `~~struck~~` |
| Spoiler | the literal text `\|\|hidden\|\|`, turned into a tap-to-reveal at display time | `\|\|hidden\|\|` |
| Inline code | `<code class="font-mono …">` | `` `code` `` |

Paragraphs are `<p>`; a single line break is `<br>`. There are no links,
headings or lists: the sanitiser removes `href`, and the web editor has
none. The app turns its markers into this HTML when posting and back into
markers when you edit (`apps/mobile/src/lib/rich-text.ts`); a formatting bar
above the keyboard wraps the selection. Comments and messages are plain
text.

### Post rules (all clients)

- **Post types.** `fragments.post_type` is `vent` (a single post, labelled
  **Post** in every client since F.31: the composer's Post / Story (F.39:
  there's no Thread mode), "Share an update or vent"; the database value
  stays `vent`), `thread` (a post in a thread: `series_slug`/`series_title`
  set) or `story` (a chapter: `story_id` and `chapter_position` set). The
  server sets it from the thread picked (`seriesSlug`/`seriesTitle`) and
  `storyId`. Every type takes the same reactions (see
  Reactions).
- **Anonymous.** A published anonymous post's `fragments.user_id` is the
  Anonymous placeholder, `00000000-0000-4000-a000-00000000a404` (a profile with
  username "Anonymous"). The real author is in `fragment_authors`, which only
  that author can read, so apps should treat a post as "mine" when
  `user_id` is the user or a `fragment_authors` row comes back for it. Show
  "Anonymous" with no profile link, and don't offer follow, block, message or
  "report user" for the placeholder (`POST /api/reports` with `type: "user"`
  refuses it). Anonymous posts never appear on the author's public profile;
  staff see the author in /admin only. Notifications about the post (reactions,
  comments) still reach the author; mentions from it arrive with
  `actor_id` = the placeholder.
- **Comments off** (`commentsOpen: false`): new comments are refused, existing
  ones stay visible, reactions still work.
- **Reactions off** (`reactionsOpen: false`): new reactions (and switching)
  are refused with `403`; removing your existing reaction still works.
- **Content warning** (`fragments.content_warning`): show the post collapsed
  ("Content warning: … · Tap to read") unless the reader has
  `profile_private.settings.expand_content_warnings = true`, or it's their own.
- **Edited** (F.23). `fragments.edited_at` is set by the database when a
  live post's title or text changes (not when a draft or a scheduled post is
  edited, or when only settings change). Show "· edited" in the meta line
  when it's set; comments use `comments.is_edited` the same way (set only
  when the words change).
- **Who can see it** (F.23). Public posts show nothing; otherwise a lock and
  the label from `visibilityLabel()` (`packages/shared/src/post-rules.ts`):
  Followers, Mutuals, Link only. Screen readers get `visibilityDescription()`.
- **Archived** (G.2). When a community is deleted its published posts get
  `visibility: "archived"`: only the writer can read them, on their own
  profile, marked "Archived · community deleted" (the same label). Nothing
  can send or change it: `PATCH /api/posts/:id` is `403`, they can't be
  shared, reposted, quoted or pinned, and deleting still works. The database
  enforces it (migration 037). Offer neither Edit nor Share.
- **In a community.** Every community post shows "· in <community>" in its
  meta line, wherever posts appear.
- **Mentions** (F.23). `@handle` in a post or comment becomes a link to the
  profile (coral ink; `splitMentions()` in `packages/shared/src/mentions.ts`).
  When a post goes live (now, from a draft, or when its scheduled time comes)
  or a comment is posted, each handle mentioned (up to 20) is notified
  (`mention`), unless it's you, the account is closed, either of you has
  blocked the other, or they can't see the post (visibility, NSFW opt-in).
  Editing notifies only handles that weren't there before; nobody is notified
  twice for the same post or comment. A mention in an anonymous post or
  comment arrives from the Anonymous placeholder. Database function
  (service role): `notify_mentions(actor, post, comment, usernames)`
  (migration 022).
- **Share.** A post's address is `https://ostracon.app/post/<id>`
  (`postShareUrl()`): the native share sheet in the app; Web Share, or copy
  the link, on the web.
- **Sensitive** (F.32). `fragments.is_sensitive` (`isSensitive` in feed
  posts, `is_sensitive` in `PostSummary`) is set by the writer on any post,
  thread post or chapter, when posting or editing. On a sensitive post:
  - only Support and Relate reactions are accepted (others: `400` "That
    reaction isn't available on this post"); show only those two groups in
    the picker (`reactionGroupsFor()`);
  - reposts and quotes are refused (`403`, as for a post that doesn't allow
    reposts); hide the repost and quote actions;
  - it's left out of Hot.
  Marked sensitive after it was published, the database removes its
  reactions outside Support and Relate (and those reaction notifications),
  removes its reposts (and repost notifications), and hides every quote of
  it (`fragments.quote_hidden` on the quote post: its card says "This post
  isn't available"). Turning it off again brings none of these back.
  Migration 029 (`fragment_became_sensitive()`).
- **NSFW.** `fragments.is_nsfw` is set by the author or by the keyword check.
  Row-level security hides NSFW posts from anyone whose
  `profile_private.show_nsfw` is false (the default); authors and staff always
  see their own. `show_nsfw` can only be changed on the website (Settings);
  apps read it but can't write it.


## Reactions

One curated set of 31 emoji reactions (F.32), the same on every post, in six
groups (picker order):

| Group | Reactions (key) |
| --- | --- |
| Support | 🫂 `hug`, ❤️ `red_heart`, 🤍 `white_heart`, 🙏 `pray`, 💪 `muscle`, 🌱 `seedling` |
| Relate | 😔 `pensive`, 🥲 `smiling_tear`, 😢 `cry`, 😮‍💨 `exhale`, 🫠 `melting`, 💯 `hundred` |
| Agree | 👍 `thumbs_up`, 🙌 `raised_hands`, 👏 `clap`, ✅ `check` |
| Funny | 😂 `joy`, 😅 `sweat_smile`, 🤣 `rofl`, 🙃 `upside_down`, 😆 `laughing`, 😹 `joy_cat` |
| Wow | 😮 `open_mouth`, 🤯 `mind_blown`, 👀 `eyes`, 🔥 `fire`, ✨ `sparkles` |
| Fed up with them | 😤 `triumph`, 😠 `angry`, 🙄 `eye_roll`, 😒 `unamused` |

The source of truth is `packages/shared/src/reactions.ts` (`REACTIONS`, each
with its key, emoji, accessible label and group); the database's
`reaction_keys()` and `reaction_group()` (migration 029) must match it.
A post with no reactions shows the starters, 🫂 😔 ❤️ (`STARTER_REACTIONS`).
Long-pressing the reaction bar (web: right-click or long press) opens Who
reacted (`GET /api/posts/:id/people`, on the All tab).

- **Stored by key**, never as the emoji, in `fragment_reactions.reaction_key`;
  a check constraint (`is_reaction_key()`) refuses anything else.
- **One reaction per person per post.** Picking another replaces yours;
  tapping your current one removes it (send `DELETE`). The database keeps
  one row per person and post (unique on `fragment_id, user_id`).
- **Sensitive posts** take Support and Relate only (see Post rules).
- The database enforces all this (a trigger refuses an unknown key, a
  reaction outside Support and Relate on a sensitive post, a post you can't
  see, a draft, or reactions off).
- **Server only (F.35).** Since migration 032 clients can't read or write
  `fragment_reactions` at all (`42501`), or call `set_fragment_reaction()`.
  Write through these routes (which check suspensions and rate limits); read
  through them, `fragment_reaction_summaries()`, `GET /api/posts/:id/people`
  and the Reacted lists. Each answers only for posts you can see, and a
  Reacted tab also follows "Photos and reactions for mutuals only" and "Show
  posts I've reacted to".
- **Comments** keep a single like (`comment_reactions`): see
  `PUT /api/comments/:id/reactions` under Comments.

The `reactions` object (in these routes and in feed posts):

```json
{
  "total": 12,
  "top": [
    { "key": "hug", "count": 5 },
    { "key": "pensive", "count": 3 },
    { "key": "fire", "count": 2 },
    { "key": "joy", "count": 1 }
  ],
  "viewerReaction": "hug"
}
```

`total` counts every reaction on the post; `top` is up to four, most used
first (ties in picker order); `viewerReaction` is yours, or `null`; when
yours isn't in `top`, `viewerCount` says how many left it (F.33: the bar
shows it as a pill only you see). For
other lists of posts, call the database function
`fragment_reaction_summaries(p_fragment_ids uuid[])` with the user's token (up
to 200 ids): one row per post you can see with `is_sensitive`, `total`, `top`
(the same `[{key, count}]`), `viewer_reaction` and `viewer_count`
(`normaliseReactionSummary()` turns a row into the object above).

Comment counts for a list of posts: `fragment_comment_stats(p_fragment_ids
uuid[])` (migration 021, up to 200 ids), one row per post you can see that
has comments, with `comment_count` (deleted comments don't count) and
`viewer_commented` (you, or you anonymously on your own anonymous post).
Posts with no row have no comments. Don't download comment rows to count
them.

### `GET /api/posts/:id/reaction`

`200`: `{ "reactions": { ... } }`. `404` if you can't see the post; `500` if
the counts couldn't be read (never zeros instead).

### `PUT /api/posts/:id/reaction`

Body: `{ "reaction": "hug" }`. Sets your reaction, switching from any
other; sending the one you already have changes nothing.
`200`: `{ "reactions": { ... } }` (the post's reactions afterwards).
The counts come from the same transaction as the write (F.36).
`400` for an unknown key, or one outside Support and Relate on a sensitive
post; `403` with reactions off, `404` if you can't see the post, `429` when
rate limited.

A `4xx` means nothing was saved. After a `500` or no answer at all the
reaction may have been saved: fetch `GET /api/posts/:id/reaction` rather than
going back to the old counts. Number your requests and ignore an answer to
an older one (`saveReaction()` in
`packages/shared/src/reaction-requests.ts` does both).

### `DELETE /api/posts/:id/reaction`

Removes your reaction (also with reactions off). `200`: `{ "reactions": { ... } }`.

### `GET /api/posts/:id/people`

Who commented on the post or reacted to it: the people sheet. Query:

| Param | Default | |
| --- | --- | --- |
| `tab` | `comments` | `reactions` (All: everyone who reacted), `comments`, `reposts`, or a reaction key (`hug`). |
| `cursor` | | `nextCursor` from the previous page. |
| `limit` | `30` | 1 to 50. |

`200`:

```json
{
  "tab": "hug",
  "tabs": [
    { "key": "reactions", "label": "All", "emoji": null, "count": 9 },
    { "key": "hug", "label": "Hug", "emoji": "🫂", "count": 5 },
    { "key": "pensive", "label": "Sad", "emoji": "😔", "count": 2 },
    { "key": "fire", "label": "Fire", "emoji": "🔥", "count": 2 },
    { "key": "comments", "label": "Comments", "emoji": null, "count": 9 },
    { "key": "reposts", "label": "Reposts", "emoji": null, "count": 1 }
  ],
  "people": [
    { "id": "uuid", "username": "sal", "displayName": "Sal", "avatarUrl": null, "reaction": "hug" }
  ],
  "nextCursor": "2026-12-10T01:02:03.456+00:00_uuid"
}
```

People are grouped by reaction key (F.32): tabs are always All first
(everyone who reacted, F.33), then one per reaction people left on the
post, most used first (ties in picker order; `label` is the reaction's
accessible name, `emoji` what to show), then Comments, then Reposts (F.23).
On All and the reaction tabs each person's `reaction` is their key (show
its emoji at the right of the row); on Comments and Reposts it's `null`. A reaction tab you ask for that nobody (counted)
is in still comes back, with `count: 0`. Show them as tabs with counts;
swipe between them in the app. Reposts lists
who reposted it, newest first. People are newest first:
for Comments, each commenter once, by their latest comment; for a reaction,
by when they reacted. Show each by one name (`displayName`, else
`@username`). Anonymous comments and accounts you blocked or muted are left
out of the lists and the counts, so tab counts can be lower than the
reaction bar's or the comment count. `nextCursor` is `null` on the last
page. `400` for an unknown tab or a bad cursor, `401` signed out, `404` if
you can't see the post. Database functions (migration 029, as the caller):
`fragment_people(post, tab, before_at, before_user, limit)` and
`fragment_people_counts(post)` (`{"comments": n, "reposts": n,
"reactions": n, "<key>": n, ...}` for each reaction left).

### `PUT /api/posts/:id/repost` and `DELETE /api/posts/:id/repost`

Repost a post to your followers, or undo it (F.23). Only public posts with a
name whose author allows reposts (`allowReposts`), not your own, and not
when either of you has blocked the other. Both are idempotent: `200`
`{ "reposted": true | false }`. `403` "This post can't be reposted", `400`
for your own post, `404` if you can't see it, `429` when writing too fast.
Reposting notifies the author (`repost`); undoing removes that notification.
Reposts are written by the server only (the `reposts` table is read-only to
clients; you can read reposts of posts you can see).

The app's repost button opens Repost (or Undo repost) / Quote post / Cancel;
Quote post opens Write with the original attached (`quoteOf`). On your own
post only Quote post is offered.

### `PUT /api/posts/:id/save` and `DELETE /api/posts/:id/save`

Save a post for later (your Saved list), or take it out. No body. Both are
idempotent: `200` `{ "saved": true | false }`. `429` when
writing too fast. The same code as the website's Save / Saved menu item
(`apps/web/src/lib/server/saves.ts`); rows are your own `saved_fragments`
(RLS), which you can read to show whether a post is saved. `404` for a post
you can't see; `403` for a suspended account. There is no saving a whole
story: stories have Follow (see Stories); you save its chapters.

### `GET /api/me/saved`

Your Saved list, as the website's Saved page (`/profile/saved`): most
recently saved first. Session cookie or Bearer; account rules; reading
rate limit. Keyset-paged like your drafts: `?limit=` 1–40 (default 20),
`?cursor=` from `nextCursor`. Posts you can no longer see, drafts, deleted
and not-yet-published posts are left out, so a page can be short.

```json
{
  "items": [
    {
      "postId": "uuid", "savedAt": "…", "title": "Salt Letters, 3",
      "excerpt": "The lighthouse…", "minutesToRead": 4,
      "author": { "username": "sal", "displayName": "Sal" },
      "isNsfw": false, "contentWarning": null, "storyId": "uuid"
    }
  ],
  "nextCursor": null,
  "total": 105
}
```

`total` is how many saved posts you can still see across every page (the
same rules as the list): show it as the count, not the number loaded. A page
can be empty with a `nextCursor` (all its posts hidden or deleted); say so
with `savedEmptyText` rather than "nothing saved".

`excerpt` is the first 180 characters of plain text; when
`contentWarning` is set, show the warning instead (`savedCardText` in
`packages/shared/src/saved.ts`). `author` is `null` for anonymous posts.
Unsave with `DELETE /api/posts/:id/save`.

### Post card extras

Feed posts carry these already (see Feeds). Elsewhere, call
`fragment_post_extras(p_fragment_ids uuid[])` (migration 022, as the caller,
up to 200 ids) for each post's `visibility`, `edited_at`, `allow_reposts`,
`viewer_reposted`, `repost_count` and, for a quote post, the quoted post
(`quote_of`, `quote_available`, author, title, a 400-character plain-text
excerpt, content warning and NSFW). `extrasFromRow()` in
`packages/shared/src/post-extras.ts` turns a row into the feed's shape.

### Reaction notifications

Reacting, or switching to another reaction, notifies the post's author
(the real author for anonymous posts; never yourself). The `notifications` row
has `type: "reaction"` and `reaction_key`. The list groups them **by post,
not by emoji** (F.34; `groupNotifications()` in
`packages/shared/src/notifications.ts`): one row per post, **"Priya and 4
others reacted to your post"** (`actorsLine()`, `notificationAction()`), with
up to three of the reactions used in the row's icon, most used first (ties:
the most recent first; each person's newest reaction counts once;
`NotificationGroup.reactions`, keys to look up with `reactionByKey()`). Never
the post's text.
Switching replaces that person's earlier notification on the post (the old
row is deleted and a new one inserted), so each person appears once per post.
The push is unchanged: one per person and post, naming the reaction ("Priya
reacted 🫂 to your post", `reactionNotificationText()`, no post text), and
obeys `settings.push_notifications.reactions`. A row without a known
`reaction_key` still counts in its post's row, without an emoji.

## Stories

A story has a title, blurb, optional cover, status and chapters. Chapters are
posts (`post_type: "story"`), so reactions, comments, reports and feeds work
on them as on any post; a new chapter also appears in feeds. Stories are never
anonymous. Readers see a story once they can see at least one of its published
chapters; NSFW stories need the reader's NSFW opt-in. The author sees all of
theirs, drafts included.

The story's NSFW flag, content warning and community apply to every chapter:
the server copies them onto each chapter (`fragments.is_nsfw`,
`content_warning`, `community_id`) when a chapter is saved and when the story
changes, so feeds and post reads need nothing extra. (A chapter whose own text
trips the NSFW keyword check stays NSFW.)

Rows (read directly with the user's token if you like; writes go through the
routes below):

- `stories`: `id`, `user_id`, `title`, `blurb`, `cover_url`, `status`
  (`ongoing` / `complete` / `hiatus`), `is_nsfw`, `content_warning`,
  `community_id`, `read_count`, `created_at`, `updated_at`.
- `fragments` with `story_id`: the chapters. Order by `chapter_position`.
  Readers number only live chapters (published, not scheduled, not removed)
  1, 2, 3..., in position order.
- `story_follows`, `story_chapter_reads`, `story_progress`: the user's own.

### `GET /api/stories?userId=`

A user's stories you can see, most recently updated first (default: your own).

`200`: `{ "stories": [ Story & { "chapterCount": 3, "lastChapterAllowsReposts": true } ] }` where `Story` is:

```json
{
  "id": "uuid",
  "authorId": "uuid",
  "title": "The Lighthouse Keeper",
  "blurb": "string or null",
  "coverUrl": "https://... or null",
  "coverAlt": "string or null",
  "status": "ongoing",
  "isNsfw": false,
  "contentWarning": "string or null",
  "communityId": "uuid or null",
  "reads": 120,
  "createdAt": "2026-12-08T01:02:03Z",
  "updatedAt": "2026-12-08T01:02:03Z"
}
```

`chapterCount` counts the chapters you can read. `lastChapterAllowsReposts`
is the last chapter's "Allow reposts" (`null` with no chapters): both
composers start a new chapter's switch there, on for a first chapter (F.31),
as `POST /api/stories/:id/chapters` does when `allowReposts` is left out.
`reads` is the story's total reads: each first read of a chapter by someone
other than the author. `null` means fewer than 5, 0 included (G.2): show
"Fewer than 5" (`publicCount()` in `packages/shared/src/story-stats.ts`),
to the author too.

### `POST /api/stories`

| Field | Type | Notes |
| --- | --- | --- |
| `title` | string | Required, up to 200 characters (whitespace collapsed). |
| `blurb` | string | Up to 300 characters. |
| `status` | string | `ongoing` (default), `complete` or `hiatus`. |
| `isNsfw` | boolean | Default `false` (set automatically if the title or blurb needs it). Applies to every chapter. |
| `contentWarning` | string | Up to 60 characters. Applies to every chapter. |
| `communityId` | uuid | Optional. You must be able to post there; chapters are posted there too. |
| `coverUrl` | string | Optional. Upload it first with `POST /api/upload` (`bucket: ostracon-images`, `prefix: story-covers`): the image is checked by Sightengine before it's stored (`422` if refused). Only your own upload under that prefix is accepted. (Ostracon+ only from Phase F.) |
| `coverAlt` | string | Optional alt text for the cover, up to 1,000 characters (F.23). Cleared when the cover is removed, or changed without a new `coverAlt`. |

`201`: `{ "id": "uuid" }`

### `GET /api/stories/:id`

The story, its chapters and your place in it. `404` if you can't see it.

```json
{
  "story": { "...": "Story, as above" },
  "author": { "id": "uuid", "username": "ada", "displayName": "Ada or null", "avatarUrl": null, "verified": false, "supporter": true },
  "community": { "id": "uuid", "name": "serial-fiction", "displayName": "Serial Fiction Club or null" },
  "isOwner": false,
  "following": true,
  "followerCount": 12,
  "chapters": [
    {
      "id": "uuid",
      "title": "The keeper",
      "position": 1,
      "number": 1,
      "isDraft": false,
      "publishedAt": "2026-12-01T00:00:00Z",
      "isRemoved": false,
      "isArchived": false,
      "read": true,
      "wordCount": 1840,
      "minutesToRead": 8
    }
  ],
  "progress": { "chapterId": "uuid or null", "position": 0.42, "readChapterIds": ["uuid"] },
  "resume": { "chapterId": "uuid", "number": 2, "position": 0.42, "started": true }
}
```

- `followerCount` is how many people follow the story (show it on the
  contents page); `null` under 5, as `reads`. After a follow or unfollow,
  only move a number you were sent.
- `wordCount` is stored whenever a chapter (any post) is saved: tags and
  entities count as spaces (`html_word_count` in migration 011 counts the same
  way). Show "N min read" from `minutesToRead` (230 words a minute, at least
  1); both are `null` for a chapter with no text.
- `isArchived`: the chapter's community was deleted, so only its author gets
  it (G.2).
- `chapters` is what you can see, in order. For the author it includes drafts,
  scheduled and removed chapters, which have `number: null`. A scheduled one
  has `isDraft: false`, `scheduledFor`, and the same time in `publishedAt`.
- `author.supporter` and `author.verified` show the badges after the
  author's name; `community.displayName` is the name to show (fall back to
  `name`).
- `resume` is where "Continue" goes: the chapter you were in (unless
  you finished it, then the next), else the first unread chapter. `started`
  is false for a story you haven't opened ("Start reading"). `null` when there
  are no chapters to read.

Read a chapter's text with the post itself (`fragments` by id).

### `PATCH /api/stories/:id`

Edit your story. Send only the fields to change (same fields as `POST`); a
`null` clears `blurb`, `contentWarning`, `communityId`, `coverUrl` or `coverAlt`.
`200`: `{ "id": "uuid" }`

### `DELETE /api/stories/:id`

Delete your story **and all its chapters** (with their comments).
`200`: `{ "deleted": true }`

### `POST /api/stories/:id/chapters`

Add a chapter to your story; it goes at the end.

| Field | Type | Notes |
| --- | --- | --- |
| `content` | string | Required, as for posts. |
| `title` | string | The chapter title, up to 300 characters. |
| `isDraft` | boolean | Default `false`. Drafts are seen only by you. |
| `scheduledFor` | ISO time | Publish later (see Scheduled posts): an Ostracon+ perk. Followers get the push when it goes live. |
| `allowReposts` | boolean | Others may repost or quote the chapter. Left out: the previous chapter's setting (on for a first chapter), never quietly back on. |
| `isSensitive` | boolean | The chapter's own (F.32), as for posts; crisis wording without it is refused with `409 confirm_sensitive`. |
| `commentsOpen`, `reactionsOpen`, `visibility`, `tagIds`, `customTags` | | As for posts. |

NSFW, content warning and community come from the story. `isAnonymous: true`
is refused (`400`: stories show your name). `201`: `{ "id": "uuid" }`

Edit or delete a chapter with `PATCH` / `DELETE /api/posts/:chapterId`.

### `PUT /api/stories/:id/chapters/order`

Body: `{ "chapterIds": ["uuid", ...] }`: every chapter of the story (drafts
included), each once, in the new order. Anything else is `400`.
`200`: `{ "chapterIds": [...] }`

### `PUT /api/stories/:id/follow` and `DELETE /api/stories/:id/follow`

Follow (a push for each new chapter that goes live) or unfollow a story you
can see. You can't follow your own. `200`: `{ "following": true | false }`

### `GET /api/stories/:id/progress` and `PUT /api/stories/:id/progress`

`GET` returns `{ "chapterId": "uuid or null", "position": 0.42, "readChapterIds": ["uuid"] }`.

`PUT` saves your place: `{ "chapterId": "uuid", "position": 0.42, "read": false }`.
`position` is how far down the chapter you are, 0 (top) to 1 (end). At 0.9 or
more, or with `read: true`, the chapter is marked read (and counts once toward
the story's reads). Send it when a chapter opens, every few seconds while
scrolling and when the app goes to the background; 60 a minute at most.
`404` if the chapter isn't a live chapter of this story you can see.
`200`: `{ "read": true | false }`

## Threads

A quick thread is a profile's series of posts (`fragments.series_slug`).
A post joins one only when the writer picks it (`seriesSlug` on `POST` or
`PATCH /api/posts`); `seriesTitle` alone starts a new thread (F.39). The website's
`/profile/:username/series/:slug` and the app's thread screen show the
same (`apps/web/src/lib/server/series.ts`; ordering and labels in
`packages/shared/src/series.ts`).

### `GET /api/users/:id/series/:slug`

`{ "authorId", "slug", "title", "following": true | false | null,
"parts": [{ "id", "title", "preview", "minutes", "position",
"publishedAt", "isNsfw" }], "totalMinutes", "nextPart" }`: the parts you
can see, in order (scheduled ones left out). `following` is null for your
own. `nextPart` (F.39) is the number the next part takes: for your own
thread it also steps past parts you've scheduled ("Add part N" on your
latest part). `404` when there's nothing you can see.

### `GET /api/me/threads`

Your threads for Write's "Add to a thread" (F.39), newest first (by their
latest part). Session cookie or Bearer; account rules; reading rate limit.
`Cache-Control: private, no-store`.

```json
{
  "threads": [
    { "slug": "night-shifts", "title": "Night shifts", "parts": 2, "lastAt": "2026-12-05T00:00:00+00:00", "nextPart": 4 }
  ]
}
```

`parts` counts what's up; `nextPart` steps past scheduled parts too; a
thread with only a draft so far has `parts: 0` and `lastAt` when the draft
was written. Show each as "N parts · last <time> · Part N next"
(`threadPickerLine`, `packages/shared/src/series.ts`).

### `PUT /api/users/:id/series/:slug/follow` and `DELETE …/follow`

Follow a thread (a push when the next part is posted) or stop.
`{ "following": bool }`; `400` your own, `404` no such thread. Write rate
limit.

## Comments

### `POST /api/posts/:id/comments`

Comment on a post you can see that has comments open.

| Field | Type | Notes |
| --- | --- | --- |
| `content` | string | Required. Editor HTML, up to 5,000 characters. |
| `parentId` | uuid | Optional. Reply to this comment. |

`201`: `{ "id": "uuid", "showCrisisResources": false }`

### Replies (all clients)

Replies go **one level deep**: `parentId` must be a top-level comment on the
same post that hasn't been removed (`404` if it's gone, `400` if it is itself
a reply; the database enforces the same, migration 011). Read
`fragment_comments.parent_id` and show replies indented under their comment,
oldest first, with a "Reply" button only on top-level comments; open the reply
box addressed to the comment ("Replying to @handle", or "Replying to
Anonymous · author").

- The comment's author gets a `reply` notification ("@x replied to your
  comment"; for an "Anonymous · author" comment, its real author does). The
  post's author still gets the usual `comment` notification, unless they
  wrote the comment being replied to.
- The anonymity rules are the same as for comments: the anonymous post's
  author replying on their own post replies as "Anonymous · author", and the
  notification arrives with `actor_id` = the placeholder.
- Deleting a comment deletes its replies.

### `PATCH /api/comments/:id`

Edit your own comment. Body: `{ "content": "..." }`.
`200`: `{ "id": "uuid", "showCrisisResources": false }`

### `DELETE /api/comments/:id`

Delete your own comment. `200`: `{ "deleted": true }`

### `PUT /api/comments/:id/reactions` and `DELETE /api/comments/:id/reactions`

Like (`PUT`) or unlike (`DELETE`) a comment. No body. Both are idempotent
and answer `200` with the like afterwards:

```json
{ "liked": true, "likeCount": 3 }
```

Session cookie or Bearer, the full account rules (`apiAuth()`) and the write
rate limit (20 a minute; `429`, or `503` when Valkey is down). The web's like
button runs the same code (`apps/web/src/lib/server/comment-reactions.ts`).

- **Server only** since migration 018: signed-in clients can't insert, update
  or delete `comment_reactions` any more (`42501`). Since migration 032 you
  can read only your own. For a list of comments call
  `comment_like_summaries(p_comment_ids uuid[])` (up to 500): `comment_id`,
  `like_count` and `liked` (by you) for each comment with likes on a post you
  can see. Who liked a comment isn't available.
- **What you can like**: a comment you can see (not removed) on a post you
  can see (not a draft, not deleted). Otherwise `404`. Liking your own
  comment is allowed and notifies nobody.
- **Blocks**: a block either way with the comment's author refuses the like
  with `403`. On an "Anonymous · author" comment the like is accepted
  whatever the block (refusing would say who wrote it), but its author
  isn't notified.
- **Notifications**: a new like (not one already there) sends the comment's
  author a `comment_reaction` notification; for an anonymous comment it
  reaches the real author, who never learns more than "someone liked it".
  No push, as before.
- **Unliking always works**, even after the comment or its post is hidden or
  removed.

### Anonymous author comments (all clients)

When the author of an anonymous post comments on it, the database (migration
008) gives the comment to the Anonymous placeholder too:
`fragment_comments.user_id` is `00000000-0000-4000-a000-00000000a404` and the
real commenter is in `comment_authors`, readable only by that commenter. Only
the post's author can produce such a comment, so show **"Anonymous · author"**
(no avatar, no profile link) for any comment whose `user_id` is the
placeholder. Treat it as "mine" when a `comment_authors` row comes back for it
(edit and delete then work as usual). Notifications from it (a reply or a
mention) arrive with `actor_id` = the placeholder and a `comment_id`: show
"Anonymous · author" there too. Their comments on other posts are unaffected.
If the post stops being anonymous, its author's comments go back to them.

## Feeds

Three home feeds: Following, Hot and Discover (in that order). All are read as the caller (row-level security applies:
visibility, NSFW opt-in, removed posts), return the same post shape, and page
with an opaque `cursor`: pass `nextCursor` back as `?cursor=` until it is
`null`. There are no offsets. A cursor from the other feed, or a malformed one,
starts from the top.

Your muted words (see "Muted words") leave posts out of all three (F.24). A
page can then hold fewer than `limit` posts while `nextCursor` is still set:
keep paging until it's `null`.

Query: `cursor` (optional), `limit` (1-50, default 20).

### `GET /api/feed/following`

Strictly newest first, no ranking: posts by people you follow, posts in
communities you've joined (with "show in feed" on), your own (anonymous
ones included), and posts reposted by people you follow (or you). A repost
shows the original with `repostedBy` set ("<name> reposted" above it), at
the time of the repost; each post appears once, at its latest repost by
someone you follow, and not again as an original. Reposts of posts by
people you muted or blocked, or by reposters you muted or blocked, are left
out, as are posts that are no longer repostable. Anonymous posts by people you follow are **not** included, so
following someone can't reveal what they posted anonymously; anonymous posts in
joined communities are. Excludes ghost (Link only) posts except your own,
drafts, scheduled posts, people you've muted or blocked, and posts with a tag
on your blocklist. Posts with a tag on your mute list are included with
`mutedTags` set: show them collapsed ("Show anyway").

Only this feed has a "new posts" banner. Subscribe to Realtime `INSERT`s on
`fragments` and count rows that are published (`is_draft` false),
not ghost, not yours, and whose `user_id`
you follow or whose `community_id` you've joined; on tap, reload the first
page.

### `GET /api/feed/hot`

What people are reacting to and talking about now (F.23): public posts from
the last 48 hours, ranked by reactions and comments in the last 24 hours
(not the author's own), decaying with age:
`(3 × reactions + 5 × comments) / (hours old + 2)^1.5` (`hotScore()` in
`packages/shared/src/feeds.ts`). Posts with no activity aren't included.
Show "Most reacted to and talked about in the last 24 hours" (`HOT_TAB_NOTE`)
above the list.

Never included: sensitive posts (F.32, `is_sensitive`; one marked sensitive
after the ranking was made is dropped when shown, and the website and the
app take it out of every Hot list they kept: `evictFromHot()`, F.36). Left out until cleared:
posts flagged by the safety filters or reported and pending or escalated in
review (`posts_moderation`, `fragment_flags`), and posts hidden by
moderators. Per reader, as for Discover: people you've
muted or blocked (either way), tags on your blocklist or mute list, and NSFW
posts unless you've opted in. Content-warning posts keep their cover.

The ranking (top 300) is worked out by the server, cached in Valkey
(`hot:v1:*`) and refreshed every few minutes (`GET /api/cron/hot-refresh`,
scheduled every 5 minutes; also when a reader finds it more than 5 minutes
old). The cursor pins the snapshot it started from, so pages don't
reshuffle as you scroll. Database functions: `hot_candidates(as_of, limit)`
and `fragments_under_review(ids)` (service role), `feed_hot_visible(ids)`
(as the caller), migration 022.

### `GET /api/feed/discover`

Recent public posts (the last 7 days), ranked lightly by engagement and
freshness: `(1 + 3 × reactions + 5 × comments) / (hours old + 2)^1.5`.
Excludes people you've muted or blocked, posts with a tag on your blocklist or
mute list, and anything not `public` (followers-only, mutuals, ghost). NSFW
posts appear only if you've opted in. Scores are fixed at the time of the first
page (carried in the cursor), so pages don't reshuffle as you scroll; counts
can still change between pages, so drop a post you've already shown.

`200` for both:

```json
{
  "tab": "following",
  "posts": [
    {
      "id": "uuid",
      "title": "string or null",
      "content": "<p>editor HTML</p>",
      "publishedAt": "2026-12-08T01:02:03.456+00:00",
      "visibility": "public",
      "author": { "id": "uuid", "username": "ada", "avatarUrl": "https://... or null", "displayName": "Ada or null" },
      "isAnonymous": false,
      "isOwn": false,
      "community": { "id": "uuid", "name": "community-name" },
      "isNsfw": false,
      "isSensitive": false,
      "contentWarning": "string or null",
      "commentsOpen": true,
      "reactionsOpen": true,
      "reactions": {
        "total": 3,
        "top": [{ "key": "hug", "count": 2 }, { "key": "pensive", "count": 1 }],
        "viewerReaction": null
      },
      "commentCount": 1,
      "viewerCommented": false,
      "mutedTags": [],
      "postType": "vent",
      "story": null,
      "threadTitle": null,
      "editedAt": "ISO time or null",
      "allowReposts": true,
      "viewerReposted": false,
      "repostCount": 0,
      "repostedBy": { "id": "uuid", "username": "juno", "displayName": "Juno or null", "avatarUrl": null },
      "quote": null
    }
  ],
  "nextCursor": "opaque string or null"
}
```

- `author` is the Anonymous placeholder (username "Anonymous", no avatar, no
  `displayName`) for anonymous posts; `isOwn` is true when the viewer wrote it, anonymous or not.
  Only the author ever gets `isOwn: true` for an anonymous post.
- `community` is null outside a community.
- `postType` is `vent`, `thread` or `story`. A chapter has
  `story: { "id": "uuid", "title": "string", "chapter": 4 }` (its position
  in the story); a thread post has `threadTitle`. Show them above the text.
- Honour `contentWarning` as described in Post rules (collapsed unless the
  reader has `expand_content_warnings`), and the blur setting for `isNsfw`.
- `editedAt`: show "· edited". `visibility` not `public`: a lock and who can
  see it (Post rules).
- `repostedBy` (Following only, else `null`): "<name> reposted" above the
  post ("You reposted" for your own repost).
- `quote` (a quote post, else `null`): the original, shown as a quiet card
  under the text: `{ "id", "available": true, "author": {...}, "title",
  "excerpt", "publishedAt", "contentWarning", "isNsfw" }`, or
  `{ "id", "available": false }` when it was deleted, hidden, or is blocked
  for you: show "This post isn't available".
- Offer repost only when `canRepost()` says so (public, named,
  `allowReposts`); `viewerReposted` marks the button.

### `GET /api/feed/tab` and `PUT /api/feed/tab`

The tab to open. `GET` returns `{ "tab": "following" | "hot" | "discover" }`: the
last tab the user picked, or, if they've never picked one, `following` once
they follow at least 5 people or have joined a community and `discover`
otherwise. When the user switches tabs, send
`PUT /api/feed/tab` with `{ "tab": "following" }`, `{ "tab": "hot" }` or `{ "tab": "discover" }`
(`200`: `{ "tab": ... }`; anything else is `400`; account rules and the
write rate limit). It's stored in
`profile_private.feed_tab`, which apps may also read directly.

### `GET /api/mentions?q=`

People to suggest after "@" in the composer and reply boxes (F.23). `q` is
what follows the "@" (0 to 30 letters, numbers or `_`; a leading "@" is
allowed): handles or display names starting with it. Empty `q` lists people
you follow. People you follow come first; never you, the Anonymous
placeholder, closed accounts, or anyone either of you has blocked. Up to 8.
`200`: `{ "people": [{ "id", "username", "displayName", "avatarUrl" }] }`.
`400` for a bad `q`; limited to 120 a minute. Ask after a short pause in
typing (the apps wait 150 ms); picking one inserts `@handle `.

## Messages

### `POST /api/conversations`

Start a chat or a group. Session cookie or Bearer; account rules; the
message rate limit (30 a minute, shared with sending). Runs the web's
`createConversation` code (`apps/web/src/lib/server/conversations.ts`).

| Field | Type | Notes |
| --- | --- | --- |
| `participantIds` | uuid[] | Required: the other people (you're added yourself). Up to 50. |
| `isGroup` | boolean | Default `false`. A group needs at least 2 others; with 1 it becomes a 1:1. |
| `title` | string | Groups only, up to 100 characters. |

- `201 { "id": "uuid" }`: a new conversation.
- `200 { "id": "uuid", "existing": true }`: you already have a 1:1 with that
  person; open it.

The database decides acceptance: a 1:1 is a message request unless they
follow you; in a group, each person who doesn't follow you gets a pending
invite and a **group-invite push**. (A 1:1 request is pushed with its first
message.)

| Status | When |
| --- | --- |
| 400 | No participants, ids that aren't user ids, only yourself, 2+ people without `isGroup`, title too long |
| 403 | A block either way ("You can't start a conversation with someone you've blocked or been blocked by."); their message settings ("Only users this person follows can message them.", "This user isn't accepting messages.", or for groups "Can't add @a, @b: …") |
| 429 / 503 | Rate limit / Valkey unavailable |

### `POST /api/conversations/:id/messages`

Send a message. You must be an accepted member of the conversation, and
neither side may have blocked the other.

| Field | Type | Notes |
| --- | --- | --- |
| `content` | string \| null | Up to 4,000 characters. Required for text messages. |
| `messageType` | string | `text` (default), `image`, `voice` or `gif`. |
| `mediaUrl` | string | Required for `image` and `voice` (your own upload in our storage) and `gif` (a Giphy URL). |
| `mediaAlt` | string | Optional, `image` only: alt text, up to 1,000 characters (F.23). Checked with the words by the DM safety rules; returned as `media_alt`. |

`201`:

```json
{
  "message": {
    "id": "uuid",
    "conversation_id": "uuid",
    "content": "hi",
    "created_at": "2026-12-08T10:00:00Z",
    "sender_id": "uuid",
    "message_type": "text",
    "media_url": null,
    "media_type": null,
    "is_deleted": false
  },
  "showCrisisResources": false
}
```

Not sent by the DM safety check, `422`:

```json
{
  "error": "Plain explanation for the sender",
  "blocked": "threat",
  "showCrisisResources": false
}
```

### `POST /api/conversations/:id/accept` and `POST /api/conversations/:id/decline`

Accept or decline a message request or a group invite (`:id` is the
conversation). No body. Session cookie or Bearer; account rules; the write
rate limit (20 a minute, shared with posting). They run the web's code
(`apps/web/src/lib/server/conversation-requests.ts`), so the inbox's Accept and
Decline buttons and these routes behave the same.

| Request | What happens | `200` |
| --- | --- | --- |
| `POST …/accept`, group invite | Your membership goes from `pending` to `accepted` | `{ "accepted": true, "group": true }` |
| `POST …/accept`, 1:1 request | The conversation becomes accepted | `{ "accepted": true, "group": false }` |
| `POST …/decline`, group invite | You leave the group; it carries on for everyone else | `{ "declined": true, "group": true }` |
| `POST …/decline`, 1:1 request | The conversation is deleted, its messages with it | `{ "declined": true, "group": false }` |

Accepting what's already accepted is `200`. Neither sends a notification or
a push (as on the web).

| Status | When |
| --- | --- |
| 400 | Decline: the conversation isn't a request (already accepted) |
| 403 | You sent the request (the sender can't accept or decline it); a suspended or banned account |
| 404 | You aren't in the conversation, it doesn't exist, or `:id` isn't a uuid |
| 429 / 503 | Rate limit / Valkey unavailable |

### `PUT /api/conversations/:id/mute` and `DELETE /api/conversations/:id/mute`

Mute a conversation you're in (no pushes for it), or unmute it. Same auth and
limit as above; the web's mute toggle runs the same code. Both are
idempotent.

| Request | `200` |
| --- | --- |
| `PUT …/mute`, optional body `{ "hours": 24 }` | `{ "muted": true, "mutedUntil": "ISO time or null" }` (null: until unmuted; muting again replaces the earlier mute) |
| `DELETE …/mute` | `{ "muted": false }` (removes only your own mute; unmuting what isn't muted is fine) |

`400` for `hours` that isn't a number from 1 to 8760, `415` for a body that
isn't JSON, `404` from `PUT` if you aren't in the conversation.

### `POST /api/conversations/:id/read`

Mark it read up to now (F.36; a direct write before). No body. Account
rules; 60 a minute. `200` `{ "lastReadAt": "ISO time" }`; `404` if you aren't
in it.

### `POST /api/conversations/:id/leave`

Leave a group chat (F.25). Write rate limit; the web's Leave group runs the
same code (`leave_group()`, migration 024). `200 { "left": true }`.

- Everyone still in it sees a system message, `message_type: "system"`,
  `content: "left"`, from the person who left: show it as "<name> left"
  (`isLeaveNotice` and `leftGroupText` in `packages/shared/src/inbox.ts`),
  and the inbox preview reads the same.
- Whoever left keeps no access: no new messages, no pushes, the
  conversation drops out of their inbox. Their row stays with
  `status: "left"` so their old messages keep a name; lists of members
  should skip `left` rows (`currentMembers`).
- They can only come back through a new invite they accept.

`400` for a 1:1 chat (those keep Delete) or if you're not an accepted
member; `404` for a conversation you're not in.

### `POST /api/conversations/:id/members`

"Add people" (F.26): invite someone to a group you're in, `{ "userId":
"uuid" }`, one person a request (the message rate limit counts each). Anyone
accepted in the group can invite. The website's and the app's "Add people"
item in the conversation menu opens the New message picker and calls this
once for each person picked (`invite_to_group()`, migrations 024 and 025).

- `201 { "status": "pending" }`: always an invite they accept or decline
  (with the group-invite push), even when they follow you, and the same for
  someone who left. Someone already invited or in the group comes back as
  `"pending"` or `"accepted"` and nothing changes.
- When they accept (`POST …/accept`), the group gets a system message from
  them, `message_type: "system"`, `content: "added:<inviter's user id>"`:
  show it as "<inviter> added <name>" ("You added Sam", "Kai added you";
  `groupNoticeText` in `packages/shared/src/inbox.ts`). The inbox preview
  reads the same (`chatRowPreview` with the inviter's name). People the
  group started with get no notice.
- Their invite (`get_my_group_requests()`, the Requests card) names who
  invited them.
- A group holds at most 50 people: everyone in it or invited, not those who
  left (`GROUP_MAX_MEMBERS`; a group can start with up to 49 others).

| Status | When |
| --- | --- |
| 400 | A 1:1 chat; not a user id; yourself; the group is full ("This group is full: a group holds up to 50 people") |
| 403 | A block either way; they don't take messages ("This user isn't accepting messages"), or only from people they follow and they don't follow you |
| 404 | You're not an accepted member (or no such conversation) |
| 429 | The message rate limit |

Write requests and mutes through these routes rather than straight to
`conversation_participants`, `conversations` and `muted_conversations`, so
the rate limit and any later checks apply. (Direct writes still work under
row-level security.)

### `DELETE /api/messages/:id`

Delete (hide) a message you sent. `200`: `{ "deleted": true }`

### Message reactions (all clients)

Four reactions, as Tabler icons: `heard` (ear), `hug` (heart), `same`
(users), `strength` (shield). Not the post reactions' emoji (F.32 changed
posts only). They're stored by key in
`message_reactions.emojis` (one row per person and message); older rows hold
emoji, which read as the nearest reaction (see
`packages/shared/src/message-reactions.ts`). Only accepted members of the
conversation can react (`can_react_to_message()`).

**Removed reactions are marked, not deleted** (migration 017). Taking back
your last reaction on a message leaves your row with `emojis: []` and
`removed_at` set; reacting again clears `removed_at` on the same row. **Leave
out rows with `removed_at`** when you read (`.is("removed_at", null)`) and
when you count. Clients can't write the table (migration 034).

### `PUT /api/messages/:id/reactions/:key` and `DELETE /api/messages/:id/reactions/:key`

Add (`PUT`) or take back (`DELETE`) one reaction (`heard`, `hug`, `same`,
`strength`) on a message. No body. Both are idempotent and answer with the
message's reactions afterwards (removed rows left out):

```json
{ "reactions": [{ "key": "hug", "count": 2, "mine": true }] }
```

`400` for an unknown key, `404` if the message doesn't exist or you aren't an
accepted member of its conversation (taking back a reaction you have works
even on a message deleted since), `403` for a suspended account, `429` when
rate limited (the message limit). The web's toggle uses the same code.

**Realtime.** `message_reactions` is in the `supabase_realtime` publication
(migration 013). Subscribe to `postgres_changes` on it: `INSERT` and `UPDATE`
(removals included) reach only accepted members of the message's
conversation (the table's read policy). Treat an `UPDATE` with `removed_at`
set as "this person has no reactions on this message". The only `DELETE`s
left are rows removed with their message or account; they carry nothing but
the row's random `id` (`REPLICA IDENTITY USING INDEX`), never the message or
the person, so ignore them. Signed-out (`anon`) sockets get nothing.

## Reports

### `POST /api/reports`

| Field | Type | Notes |
| --- | --- | --- |
| `type` | string | `post`, `comment`, `user`, `message`, `image`, `community` or `photo` (a profile photo). |
| `targetId` | string | The post, comment, user, message, community or profile photo id; for `image`, the image URL. |
| `reason` | string | Posts and comments: one of the flag reasons in `packages/shared/src/reports.ts` (`worried`, `self_harm`, `nsfw`, `violence`, `harassment`, `personal_info`, `impersonation`, `illegal_content`, `spam`). Messages: one of `MESSAGE_REPORT_REASONS` in `packages/shared/src/message-rules.ts`. Profile photos: one of `PROFILE_PHOTO_REPORT_REASONS` in `packages/shared/src/profile-photos.ts` (`minor`, `nudity`, `violence`, `hate`, `impersonation`, `other`). Users, images and communities: free text, up to 300 characters. |
| `details` | string | Posts and comments: at least 15 words, except `worried`, `self_harm`, `spam` and `personal_info` (optional: a spam or personal-information report points at the content, so the reporter needn't repeat it; F.31). Up to 2,000 characters. |

`201`: `{ "reported": true }`

Profile photo reports go to the admin image queue (`images_moderation`,
"Profile photo: <reason>"), where a moderator can remove the photo. `minor`
is critical and alerts staff straight away. One open report per person and
photo (`409`); you can't report your own (`400`); `404` for a photo you
can't see.

Community reports (migration 011) go to `community_reports`, one open report
per person and community (`409` for a second). Staff see them in the queue.

`worried` and `self_harm` reports go to the top of the staff queue and alert
staff straight away; the app should show the reporter the crisis panel.

**One post report (F.28).** The website used to have two: the post menu's
"Report post" (free-text reasons, straight into `posts_moderation`) and
`/post/:id/flag` (the shared reasons, `fragment_flags`, with the
`worried`/`self_harm` priority and crisis panel). They were the same action
with different rules, so the post menu now opens `/post/:id/flag`
("Report post"), the one this route and the app use; the quick
post-report path is gone.

## Warnings

When staff warn a user, a `user_warnings` row records the rule that was broken
(`rule`, with `rule_source` `site` or `community` and `community_id`) and the
moderator's optional `note`. Users read their own warnings directly; show the
latest one with `acknowledged_at` null until they dismiss it.

### `POST /api/warnings/:id/acknowledge`

Mark one of your warnings as seen. `200`: `{ "acknowledged": true }`;
`404` if it isn't yours.

The app shows the latest unacknowledged warning, and an open
`age_verification_warnings` row (read directly too), in a sheet over the
signed-in screens, as the website's banners (F.34;
`apps/mobile/src/components/ModerationNotices.tsx`): "I understand" calls
this route; the age check links to Support.

## Appeals

A person can appeal a staff decision about their account (a user report's
resolution, `type` `report`) or one of their posts (a flag's resolution,
`type` `flag`; the real author of an anonymous post too), once each, with a
reason of 20 to 1,000 characters (`packages/shared/src/appeals.ts`). These
routes are open to suspended and banned accounts (that's who needs them);
the website's `/appeal` pages and form run the same code
(`apps/web/src/lib/server/appeals.ts`). Since migration 027 only the server
writes `flag_appeals` and `report_appeals`, and the database holds the
once-each and length rules too.

### `GET /api/appeals`

`{ "accountStatus": "banned", "decisions": [{ "type", "id", "label",
"detail", "status": "resolved" | "appealed", "resolvedAt" }] }`, newest
first. Reading rate limit.

### `GET /api/appeals/:type/:id` and `POST /api/appeals/:type/:id`

`GET`: `{ "type", "id", "context", "decision", "resolvedAt", "appeal": null
| { "status", "createdAt" } }`; `404` if it isn't yours. `POST { "reason":
"…" }`: `201 { "appealed": true }`; `400` too short or long, `404` not
yours, `409` already appealed. Write rate limit.

## Profiles and communities

### Display names

`profiles.display_name` (migration 011) is optional: 1–40 characters, one
line, trimmed. A person is shown by **one name** everywhere (posts,
comments, notifications, messages, lists, search): the display name if set,
otherwise "@handle" (`personName()` in `packages/shared/src/display-name.ts`).
The only exception is the profile page header, which shows the @handle small
under the display name. Never on anonymous posts or "Anonymous · author"
comments. Users can't write
it directly: set it with `POST /api/profile/setup` or `PATCH /api/profile`
(the web's forms run the same code), which run it through the text
moderation and refuse anything it flags or would mark NSFW.

### `POST /api/profile/setup`

First-time setup, after sign-in (`needsSetup: true`). Session cookie or
Bearer; works before the profile exists; refused (`409`,
`code: "already_set_up"`) once username and date of birth are set. Write
rate limit (20 a minute).

| Field | Type | Notes |
| --- | --- | --- |
| `username` | string | Required. 3–30 letters, numbers and `_`. Reserved names ("admin"…) are refused here, on the server, whatever the app checked. Case doesn't matter for uniqueness. |
| `displayName` | string | Optional, up to 40 characters, text-moderated. |
| `dateOfBirth` | string | Required, `YYYY-MM-DD`. Must be 21 or over. Can't be changed later. |
| `bio` | string | Optional, up to 500 characters; see [Bios](#bios). |
| `acceptedTerms` | boolean | Must be `true`: "I'm 21 or older, and I accept the Terms and Privacy Policy". Records the current versions. |

`201`:

```json
{ "profile": { "id": "uuid", "username": "sal", "displayName": "Sal", "bio": "Hi" } }
```

| Status | When |
| --- | --- |
| 400 | Bad username (`code: "reserved"` for a reserved one), display name refused, bad date, bio too long, terms not accepted |
| 403 | Under 21 (`code: "age_restricted"`, `underAge: true`); account suspended or banned |
| 409 | Username taken (`code: "taken"`); profile already set up |

### `PATCH /api/profile`

Change your own profile. Send only the fields to change; `null` or `""`
clears one. Session cookie or Bearer; account rules; write rate limit.

| Field | Type | Notes |
| --- | --- | --- |
| `displayName` | string \| null | Up to 40 characters, text-moderated. |
| `bio` | string \| null | Up to 500 characters as typed; see [Bios](#bios). |
| `avatarUrl` | string \| null | Your own upload: `POST /api/upload` with `prefix: avatars`. Checked by Sightengine before it was stored. |
| `profileColour` | string \| null | An Ostracon+ perk: `coral`, `sea_glass`, `dusk`, `moss` or `ink` (`packages/shared/src/profile-colours.ts`). Without it `403` `plus_required`; clearing it is always allowed. |
| `coverUrl` | string \| null | The profile banner. Your own upload: `prefix: covers`. Checked by Sightengine before it was stored. |

`200`: what changed, and the profile as it is now, so the client can show
it straight away (no refetch, nothing cached in between):

```json
{
  "updated": ["displayName", "bio"],
  "profile": { "id": "uuid", "username": "sal", "displayName": "Sal", "bio": "**Hi**", "avatarUrl": "https://…", "coverUrl": null }
}
```

`400` for nothing to change, a refused display name, a long bio, or an
image URL that isn't your own upload (`"Avatar must be an image you
uploaded"`, `"Banner must be an image you uploaded"`). Usernames and dates
of birth can't be changed here. Profile reads (`profiles` through
Supabase, the web's pages) are never cached, so other people see the
change on their next load.

### Bios

Up to 500 characters as typed, in a small Markdown subset, parsed by one
shared parser (`packages/shared/src/bio.ts`, `parseBio`) on the web and in
the app:

| Write | Shows |
| --- | --- |
| `**bold**` | **bold** |
| `*italic*` or `_italic_` | *italic* |
| `~~gone~~` | ~~gone~~ |
| `[label](https://…)` or a bare `https://…` | a link |
| a line break, an empty line | a new line, an empty line (at most one in a row) |

The server sanitises before saving (`sanitiseBio`): HTML is removed,
images become their alt text, heading, quote and rule marks are dropped,
control characters and extra empty lines go. Links are http(s) only and
open outside the app with `rel="nofollow ugc noopener"`. Clients render
the parsed tree as text, never as HTML. The table also refuses a bio over
500 characters (migration 020). For one-line places (lists, search) use
`bioPlainText`.

### Your drafts and reactions

Drafts (its own page since F.39: the drawer and Write's header) and your
Reacted tab. Drafts are only ever yours; your Reacted tab
also shows to others unless you turn off "Show posts I've reacted to"
(below). Session cookie or Bearer; account rules; reading
rate limit (60 a minute). Both lists are keyset-paged: pass the response's
`nextCursor` back as `?cursor=` (URL-encode it), `null` means the end.
`?limit=` is 1–40, default 20. `Cache-Control: private, no-store`.

#### `GET /api/me/drafts`

Your drafts (posts, threads and story chapters saved with `isDraft: true`),
most recently changed first.

```json
{
  "drafts": [
    {
      "id": "uuid", "kind": "chapter", "title": "Chapter 3", "excerpt": "The lighthouse…",
      "storyId": "uuid", "storyTitle": "Salt Letters", "seriesTitle": null, "seriesSlug": null,
      "communityId": null, "createdAt": "…", "updatedAt": "…"
    }
  ],
  "nextCursor": null,
  "total": 3
}
```

`kind` is `post`, `thread` (a post in a thread) or `chapter`. `seriesSlug`
(F.39) is the thread's slug: a draft saved in the old Thread mode opens as a
Post with that thread picked (send it back as `seriesSlug`). `total`
(F.39, first page only) is how many drafts you have, for Write's "Drafts"
link; scheduled posts aren't counted.

#### `GET /api/me/drafts/:id` and `DELETE /api/me/drafts/:id`

`GET`: `{ "draft": { …the summary…, "content": "<p>…</p>", "commentsOpen": true,
"reactionsOpen": true, "isNsfw": false, "isAnonymous": false, "visibility": "public",
"contentWarning": null, "seriesPosition": null, "allowReposts": false,
"quoteOf": null, "isSensitive": false, "revision": 2, "tags": ["grief"] } }`, what the
composer needs to carry on, sharing choices included (F.30): `allowReposts`
as saved, `quoteOf`, the post a quote draft quotes (show it again while
editing), `isSensitive` (F.32: send it back when publishing) and `revision`
(F.35: send it back with every save). `404` for someone else's draft or a post
that's published. `DELETE` throws the draft away (`200 { "deleted": true }`,
write rate limit); published posts are deleted with `DELETE /api/posts/:id`.

The composer saves a draft with `POST /api/posts` `{ …, "isDraft": true }`,
saves it again with `PATCH /api/posts/:id` `{ …, "isDraft": true }`, and
publishes it with `PATCH /api/posts/:id` `{ "isDraft": false }`. A
published draft leaves the list. Drafts sync between the web and the app
because they live on the server. A saved draft keeps its kind, story and
community: a chapter stays in its story, and the composers change the
community only when the writer picks another (F.35).

#### `GET /api/me/scheduled`

Everything you have waiting to go up (posts, threads and chapters), soonest
first; only ever yours (G.1). Same paging as drafts. Readable without
Ostracon+, so someone whose support ended still sees what's queued.

```json
{
  "scheduled": [
    { "id": "uuid", "kind": "post", "title": null, "excerpt": "…", "communityId": "uuid", "communityName": "Poetry",
      "scheduledFor": "2026-12-24T09:00:00Z", "revision": 3 }
  ],
  "nextCursor": null,
  "total": 1
}
```

Each also has the other draft fields. With `PATCH /api/posts/:id`: change
the time with `{ "isDraft": false, "scheduledFor": "…", "revision": 3 }` (a
new time needs Ostracon+), cancel with `{ "isDraft": true, "scheduledFor":
null, "revision": 3 }`. Words: `packages/shared/src/scheduled.ts`.

#### `GET /api/me/reacted`

The posts you reacted to, newest reaction first (changing your reaction
counts as reacting again), from `my_reacted_posts()` (migration 020). Only
posts you can still see; never drafts or deleted posts.

```json
{ "items": [{ "postId": "uuid", "reaction": "hug", "reactedAt": "2026-12-10T01:02:03.123456+00:00" }], "nextCursor": "…" }
```

Load the posts themselves as you would any list of ids.

#### `GET /api/users/:id/reacted`

Someone's Reacted tab (F.25): the same body and paging as
`/api/me/reacted`, from `profile_reacted_posts()` (migration 024). It shows
unless they turned off **Settings › Privacy › "Show posts I've reacted to"**
(`profile_private.settings.show_reacted_posts`, on unless `false`;
`reacted_posts_shown(user)` tells you, as an RPC, whether to show the tab).
Turned off: `403 { "code": "hidden" }`. The database checks it too, as well
as blocks either way, a mutuals-only profile you aren't mutuals with, and a suspended or
banned account (an empty list), and leaves out posts you can't see and
posts by people you've blocked. Your own id works like `/api/me/reacted`.

### Profile photos

Up to six photos on anyone's profile (free), shown as a strip under the bio
(migration 024; `packages/shared/src/profile-photos.ts`). Session cookie
or Bearer; account rules.

```json
{ "photos": [{ "id": "uuid", "url": "https://…", "alt": "At the beach", "position": 0, "createdAt": "…" }], "max": 6 }
```

#### `GET /api/me/photos` and `GET /api/users/:id/photos`

Yours, or someone's, in order (reading rate limit). Someone else's follow
their account: nothing across a block either way, from a suspended or banned
account, or from a mutuals-only profile you aren't mutuals with (an empty list).

#### `POST /api/me/photos`

Add one at the end: multipart form data, `file` (JPEG, PNG, WebP, GIF or
HEIC, up to the upload limit) and optional `alt` (up to 1,000 characters).
Write rate limit (shared with uploads). The photo is checked before it is
stored (Sightengine, on R2 in `ostracon-images/profile-photos/`):

- fine: swimwear, bikinis, lingerie, underwear;
- refused: nudity, sexual content, gore or graphic violence, self-harm,
  weapons aimed at people, hate symbols, and any photo where a face is
  likely under 18.

`201 { "photo": {…}, "photos": [...] }`. Refusals:

| Status | `code` | |
| --- | --- | --- |
| `422` | `rejected` | `rules` lists the rules broken (`minor`, `nudity`, `sexual`, `gore`, `self_harm`, `weapon`, `hate`); `error` says which in words ("It breaks our rule: no nudity."). Show `error`. |
| `409` | `limit` | Six already. |
| `413` / `415` | `too_large` / `wrong_type` | As `POST /api/upload`. |
| `503` | `unchecked` | The check couldn't run; nothing was stored. Try again. |

#### `PATCH /api/me/photos/:id`, `DELETE /api/me/photos/:id`, `PUT /api/me/photos/order`

`PATCH { "alt": "…" | null }` sets or clears the alt text
(`200 { "photo" }`). `DELETE` removes it from your profile and from storage
(`200 { "deleted": true, "photos": [...] }`). `PUT { "ids": [...] }` sets the
order: exactly your photos, each once (`400` otherwise; `200 { "photos" }`).
Write rate limit; `404` for a photo that isn't yours. Moderators remove
reported photos from the admin image queue.

#### `GET /api/users/:handle/communities`

The communities someone is in: the profile header's "3 communities" and the
list it opens (F.39; it was the Communities tab). `:handle` is
their username (with or without `@`). Session cookie or Bearer; account
rules; the reading limit (shared with the other profile lists). Read as the
caller through `profile_community_roles()` (since migration 032
`community_members` shows you only your own rows, who runs a community, and
every member of one you run), so it shows only what the viewer may see:

- NSFW communities only on your own profile, or for a viewer who opted in
  (never in an app while `APP_NSFW` is `off`);
- nothing across a block either way (`200` with an empty list).

`200`, most members first:

```json
{ "communities": [{ "id": "uuid", "name": "night-shift", "displayName": "Night Shift", "description": "…", "avatarUrl": null, "memberCount": 3200, "isNsfw": false, "role": "member" }] }
```

`role` is `member`, `moderator` or `admin`. `404`: no such person (or the
anonymous placeholder).

### Followers and following

Since migration 032 you can read `follows` rows only when you're in them.
For anyone else call, as the signed-in user:

- `follow_counts(p_user_id uuid)`: one row, `followers` and `following`.
- `follow_people(p_user_id uuid, p_which text, p_limit int)`: `"followers"` or
  `"following"`, newest first, up to 500, each `user_id` with
  `viewer_follows` and `follows_viewer`. Empty across a block either way, and
  without people you've blocked or who blocked you.

Show
"Follows you" when the person follows the viewer, and "Follow back" on their
Follow button. Supporter badges: an active or past-due row in
`subscriptions` (the web reads it with the service role; the badge is public,
the subscription isn't).

### Follow, block and mute

`PUT` to start and `DELETE` to stop, on `/api/users/:id/follow`,
`/api/users/:id/block` and `/api/users/:id/mute` (`:id` is the other
person's user id). Session cookie or Bearer; account rules; the write rate
limit (20 a minute, shared with posting). All six are idempotent: doing it
twice is fine. They run the web's code (`apps/web/src/lib/server/relationships.ts`).

| Request | `200` |
| --- | --- |
| `PUT …/follow` | `{ "following": true }` |
| `DELETE …/follow` | `{ "following": false }` |
| `PUT …/block` | `{ "blocked": true }` (also unfollows both ways) |
| `DELETE …/block` | `{ "blocked": false }` |
| `PUT …/mute`, optional body `{ "hours": 24 }` | `{ "muted": true, "mutedUntil": "ISO time or null" }` (null: until unmuted; muting again keeps the existing mute) |
| `DELETE …/mute` | `{ "muted": false }` |

A new follow notifies the person (`notifications` `type: "follow"`) and
sends the **new-follower push**; following again sends neither.

| Status | When |
| --- | --- |
| 400 | Yourself; the anonymous placeholder; `hours` not a number from 1 to 8760; a mute body that isn't JSON (`415`) |
| 403 | Follow: a block either way |
| 404 | No such user (or not a user id) |

Follows, blocks and mutes can't be written directly (migration 034).

### Communities

- Connect has two tabs: **Joined** (the communities you're a member of) and
  **Discover** (every community you may see, most members first). Discover
  has one filter, "All topics", a sheet of the categories; on the web it's
  in the URL as `/connect?tab=discover&topic=stories`
  (`packages/shared/src/community-rules.ts`).
- `communities.category` is `venting`, `stories`, `small_wins` or null:
  Discover's topic filter uses it. Community admins set
  it in community settings (`PATCH /api/communities/:name` with `category`,
  `null` to clear; also accepted by `POST /api/communities`).
- `POST /api/communities/:name/join` joins an open community
  (`{ "status": "joined" }`) or asks to join one that needs approval
  (`{ "status": "requested" }`). No body. Session cookie or Bearer; account
  rules; 10 a minute. `400` already a member or already asked (`status:
  "requested"`); `403` banned from the community (until the ban expires);
  `404` no such community.
- `DELETE /api/communities/:name/join` withdraws a pending request, or leaves
  (`{ "status": "none" }`). Whoever created the community can't leave (`400`);
  `400` "You're not a member". Same auth and limit.
- Moderators for the About tab: `community_members` with `role` `admin` or
  `moderator`; `communities.created_by` is the owner.
- `POST /api/communities` (F.28; `apiAuth()`, 10 a minute): start a
  community, from the website's "Start a community" or the app's.

  | Field | Type | Notes |
  | --- | --- | --- |
  | `name` | string | The URL name: 3 to 50 lowercase letters, numbers and single hyphens, not reserved (`communityNameProblem` in `packages/shared/src/community-admin.ts`). |
  | `displayName` | string | Up to 50 characters. |
  | `description` | string? | Up to 500. |
  | `category` | string? | `venting`, `stories`, `small_wins` or null. |
  | `joinType` | string? | `open` (default) or `approval_required`. |
  | `rules` | array? | `[{ "title", "description" }]`, up to 25; rules missing either part are dropped; titles up to 100, descriptions 500. |
  | `avatarUrl`, `coverUrl` | string? | Your own uploads from `POST /api/upload` (`avatars`, `covers`: checked by the image check before they're stored). Anything else is `400` "…must be an image you uploaded". |

  `201` with the community row. You're its owner (`created_by`) and an
  admin. `400` a bad field (`error` says which), `409` the name is taken.
- Running a community (the website's community settings and the app's
  Manage screens; session cookie or Bearer, account rules; `404` no such
  community, `403` not allowed). "Moderators" below means the owner and
  the community's admins and moderators:
  - `PATCH /api/communities/:name` (moderators; `apiAuth()`): any of
    `display_name`, `description`, `is_nsfw`, `rules` (as above),
    `join_type` (`open`, `approval_required`), `post_permission`
    (`members`, `mods`), `category`, `avatar_url`, `cover_url` (your own
    upload, the image already set, or null to clear). `200` with the
    community; `400` a bad value. Written by the server since F.28, so
    moderators can save too (before, row-level security let only admins
    and the request failed for moderators); since migration 027 only the
    server can change a community's images.
  - `DELETE /api/communities/:name` (admins): deletes it. Posts scheduled
    in it go back to their writers' drafts first (G.1, see Scheduled posts),
    and its published posts become archived: only their writers can see them
    (G.2, see Post rules). Ask first, with `COMMUNITY_MOD_TEXT.deleteBody`.
    `200 { "success": true }`.
  - Since F.28 every route under `/api/communities/:name` goes through
    `apiAuth()` (so a suspended moderator can't act from the app either)
    and those with a body need `Content-Type: application/json` (`415`
    otherwise).
  - `POST /api/communities/:name/requests/:userId` `{ "approve": true |
    false }` (admins and moderators; 10 a minute): answers a join request
    and notifies them. `200 { "status": "approved" | "rejected" }`; `404`
    no pending request.
  - `PATCH /api/communities/:name/members/:userId` `{ "role": "member" |
    "moderator" | "admin" }` (the owner, or admins for non-admins; only the
    owner makes admins; never the owner). `200 { "success": true }`.
  - `DELETE /api/communities/:name/members/:userId` (admins and moderators;
    moderators can't remove admins; never the owner): removes a member.
    `200 { "success": true }`.
  - `POST /api/communities/:name/bans/:userId` `{ "reason"?: "…",
    "expires_at"?: "ISO time" | null }` (admins, moderators and the owner;
    10 a minute): bans them and removes their membership and any request
    (`200 { "status": "banned" }`; `400` the owner or the Anonymous
    placeholder). `DELETE` lifts the ban (`200 { "status": "unbanned" }`).
  - `POST /api/communities/:name/transfer-ownership` `{ "newOwnerId":
    "uuid" }` (the owner): the new owner must be an admin or moderator; both
    end up admins. `200 { "success": true }`.
  - `GET /api/communities/:name/reports` (moderators; F.28): the
    community's moderation queue, newest first: `{ "community": { "id",
    "name", "displayName" }, "reports": [{ "kind", "id", "postId",
    "commentId", "title", "reason", "details", "createdAt" }] }`. `kind`
    `auto` is the text check or a reported comment (`commentId` set),
    `post` a reported post. Reading rate limit.
  - `POST /api/communities/:name/reports/:kind/:id/resolve` `{ "note"?:
    "…" }` (moderators; 10 a minute): closes one. `200 { "resolved": true
    }`; `404` not this community's; `409` already closed.
  - `POST /api/communities/:name/posts/:id/remove` and
    `POST /api/communities/:name/comments/:id/remove` `{ "reason"?: "…" }`
    (moderators; 10 a minute): take down a post in the community, or a
    comment on one. Its pending reports in the queue close, the author
    (the real one, for anonymous posts) gets a "A moderator took action on
    your content" notification, and it goes in the audit log. `200 {
    "removed": true, "resolved": n }`; `404` not in this community or
    already gone. The website's post menu ("Remove from community"),
    comment menu ("Remove comment") and queue use the same code
    (`apps/web/src/lib/server/community-moderation.ts`); before F.28 the
    queue's "Delete post" was staff-only and didn't work for community
    moderators.
  - `GET /api/communities/:name/analytics` (moderators): `{ "community",
    "analytics": { "members", "newMembers30d", "posts", "reactions",
    "comments", "engagementRate", "topContributors": [{ "userId", "name",
    "username", "posts" }] } }`, as the website's analytics page.
  - `PATCH /api/communities/:name/members/:userId` refuses a `role` other
    than `member`, `moderator` or `admin` (`400`, F.28). Who may do what to
    a member is `memberActions` in `packages/shared/src/community-admin.ts`
    (the forms offer only what the routes allow).
  - Members, join requests and bans are read directly (row-level
    security: `community_members`, `community_join_requests`,
    `community_bans`), as the website's settings page does.
- The composer opens with a community picked from
  `/post/new?community=<id>` (members only; communities set to "mods only"
  need a moderator).

## Search

### `GET /api/search?q=&tab=`

The web's search (`loadSearch()` in `apps/web/src/lib/server/search.ts`), read as
the caller, so row-level security applies, and with the same rules: people
you've blocked or muted (and who blocked you) left out, your blocked tags
and posts with your muted words left out, visibility (followers, mutuals) respected. Session cookie or
Bearer; account rules; 60 a minute.

| Query | Notes |
| --- | --- |
| `q` | The words. Trimmed, up to 100 characters, a leading `#` dropped. Empty gives empty results. |
| `tab` | `all` (default: the top 3 of each kind), `people`, `posts`, `stories`, `communities` or `tags` (20 each). |
| `client` | `app` from the native apps (or send `X-Ostracon-Client`). |

`200`: `SearchResults`, with the query and tab as used:

```json
{
  "query": "lighthouse",
  "tab": "all",
  "people": [{ "id": "uuid", "username": "ada", "displayName": "Ada", "avatarUrl": null, "bio": null, "supporter": false }],
  "posts": [{ "id": "uuid", "author": { "username": "ada", "displayName": null }, "title": null, "excerpt": "…the lighthouse…", "publishedAt": "ISO time", "postType": "vent", "contentWarning": null, "isNsfw": false }],
  "stories": [{ "id": "uuid", "title": "The Lighthouse Keeper", "blurb": null, "coverUrl": null, "status": "ongoing", "author": { "username": "ada", "displayName": null }, "chapters": 3 }],
  "communities": [{ "id": "uuid", "name": "night", "displayName": "Night", "description": null, "avatarUrl": null, "memberCount": 12 }],
  "tags": [{ "id": "uuid", "tag": "lighthouses", "slug": "lighthouses", "usageCount": 4 }],
  "more": { "people": false, "posts": true, "stories": false, "communities": false, "tags": false }
}
```

`author` is `null` on anonymous posts. `supporter` on people is the public
Ostracon+ badge (as `supporter_ids()`), so search needs no second call. `more`
says which kinds have more than "All" shows (open that tab).

- **Explicit tags are never returned** by this route, whatever the account's
  NSFW opt-in: tags in category `kink`, and tags matching the blocked-tag
  terms (`packages/shared/src/blocked-tags.ts`).
- **NSFW.** On the web, NSFW posts, stories and communities appear only for
  21+ accounts that opted in (as the search page). For the apps
  (`X-Ostracon-Client: ios|android` or `client=app`) they are left out
  whatever the opt-in (WEB-CHANGES #14 option A, for search).

## Uploads

### `POST /api/upload`

`multipart/form-data` with `file` and `prefix`; `bucket` is optional (the
prefix decides it). Session cookie or Bearer; account rules; 20 a minute.
Up to 10 MB. Images must be JPEG, PNG, GIF or WebP, recognised from the
file's bytes (not its name or declared type, so an iPhone HEIC photo is
refused clearly); audio MP3, WebM or AAC/M4A (`audio/mp4`, the app's voice
notes).

| `prefix` | Bucket | For |
| --- | --- | --- |
| `avatars` | `ostracon-avatars` | Profile photo (then `PATCH /api/profile` `avatarUrl`) |
| `covers` | `ostracon-images` | Profile banner (then `PATCH /api/profile` `coverUrl`) |
| `photos` | `ostracon-images` | Profile photos |
| `messages` | `ostracon-images` | DM images |
| `voice` | `ostracon-images` | Voice messages (audio only) |
| `story-covers` | `ostracon-images` | Story covers |

Every image is checked by Sightengine **before** it's stored: a refused or
uncheckable image never reaches R2; a flagged one is stored and queued for
moderators. Files are always stored under your own user id.

`200`: `{ "url": "https://…", "key": "avatars/<your id>/…", "bucket": "ostracon-avatars", "checked": true }`.
The URL is the bucket's public address followed by the key (each bucket has
its own: `NEXT_PUBLIC_R2_AVATARS_URL`, `NEXT_PUBLIC_R2_IMAGES_URL`).

Refusals carry a `code` and a message saying what went wrong; the apps use
`uploadFailureMessage()` (`packages/shared/src/uploads.ts`) to word them:

| Status | `code` | When |
| --- | --- | --- |
| 400 | `bad_request` | No file, an empty file, an unknown prefix or bucket, not multipart |
| 413 | `too_large` | Over 10 MB |
| 415 | `wrong_type` | Not one of the image or audio types above |
| 422 | `rejected` | Refused by the image check (`rejected: true`, `reasons: [...]`); not stored |
| 503 | `unchecked` | The image check couldn't run; try again |
| 502 | `storage` | Storing the file failed |

On the web the proxy no longer runs for `/api/*`, so request bodies aren't
buffered (and cut off) at its 10 MB limit.

### Images and alt text (all clients)

Tapping an image (message photos and GIFs, story covers, profile banners and
photos, community covers) opens it full screen: pinch (or the mouse wheel) to
zoom, double-tap to zoom in or out, drag to move when zoomed, swipe down at
normal size or Escape to close (F.23). Images with alt text (`media_alt` on
messages, `cover_alt` on stories, migration 022; both up to 1,000
characters, `normaliseAltText()` in `packages/shared/src/uploads.ts`) show a
small "ALT" badge, and screen readers read the alt text; the viewer shows it
under the image. Posts don't carry images.

## Push

### `POST /api/push/subscribe`

Register this device's push token for the caller. Session cookie or Bearer;
account rules; 30 a minute.

| Field | Type | Notes |
| --- | --- | --- |
| `token` | string | Required. Web: the `PushSubscription` as JSON (an `https` endpoint). iOS and Android: the Expo token, `ExponentPushToken[…]`. Up to 4096 characters. |
| `platform` | string | `web` (default), `ios` or `android`. Anything else is `400`. |

`200`: `{ "success": true }`. Registering a token again only refreshes its
`last_used_at`. One device can hold a row for each signed-in account (the
app re-registers every account at launch). `400` for a bad platform or a
token that doesn't match it.

### Delivery (web and native)

Every push goes through the same checks and batching: the user's push
settings per category, muted conversations, muted and blocked senders, and
at most one push a minute (the rest go out together as one summary from the
push-flush cron). Push text never includes message or post text (it shows
on lock screens): "New message", "Nora replied to your post", "New chapter".

- **Web**: web push (VAPID) to `platform = 'web'` subscriptions.
- **iOS and Android**: Expo's push service
  (`https://exp.host/--/api/v2/push/send`, 100 messages a request, with
  `EXPO_ACCESS_TOKEN` when set). Each message:

  ```json
  {
    "to": "ExponentPushToken[…]",
    "title": "@sal · New message",
    "body": "New message",
    "data": { "url": "/messages/<id>", "userId": "<recipient id>", "category": "message" },
    "sound": "default",
    "channelId": "messages",
    "threadId": "conv:<id>",
    "priority": "high"
  }
  ```

  `data.userId` is the account it's for: switch to it on tap (and ignore
  pushes for accounts no longer signed in). `category` is the push's
  category, or `summary` for a batch of different kinds. `channelId`:
  `messages` (message, message_request), `activity` (reply, reaction,
  follow, priority_report, and mixed batches), `stories` (chapter).

  `data.url` is a website path; the app opens its own screen for it. Staff
  pushes (`priority_report`) go to `/admin/…`, the one part of the site that
  is web only: for staff the app opens that page in the browser, for anyone
  else it says "This page isn't in the app" (G.2). `/admin` checks who you
  are itself.

  **One device, several accounts**: when the same token is registered for
  more than one account, the title starts with `@handle · ` (a bare
  "Ostracon" summary becomes `@handle`).
- **Receipts**: ticket ids are kept (`push_tickets`, migration 016); the
  push-flush cron fetches their receipts after 15 minutes. A
  `DeviceNotRegistered` ticket or receipt deletes that token row;
  `MessageTooBig`, `MessageRateExceeded`, `InvalidCredentials` and other
  errors are logged. Tickets without a receipt after a day are dropped.

### `DELETE /api/push/subscribe`

Body `{ "token": "…" }`: removes the caller's row for that token, and only
the caller's (other accounts on the device keep theirs). Call it before
signing an account out. `{ "all": true }` instead removes every device's, for
Sign out everywhere (F.36). Open to suspended, banned and not-yet-set-up
accounts. `200`: `{ "success": true }`.

## Ostracon+

### `GET /api/me/entitlements`

The caller's supporter status and perks. Session cookie or Bearer; account
rules; 60 a minute.

```json
{ "plus": true, "features": ["schedule", "stats", "colours", "pins", "collections", "reader"] }
```

`plus` is true while a subscription is active (or past due while Stripe
retries) and its period hasn't ended. Ostracon+ given by staff (below) counts
the same. Perks (`features`):

| Feature | What | Routes |
| --- | --- | --- |
| `schedule` | Post later | `scheduledFor` in posts and chapters |
| `stats` | Story stats | `GET /api/stories/:id/stats` |
| `colours` | Profile colour | `profileColour` in `PATCH /api/profile` |
| `pins` | Pinned posts | `PUT /api/posts/:id/pin` |
| `collections` | Collections in Saved | `/api/me/collections` |
| `reader` | Reader themes and fonts | `PUT /api/me/reader-style` |

The supporter badge comes with support itself. Story covers, text size, night
mode and reading progress are free for everyone. Use `features` to hide what
the account can't use (what each is called and where it is:
`packages/shared/src/plus-perks.ts`; the app has them all since G.2, with
each `href` opening its own screen). The server checks every perk anyway
and refuses with `403`:

```json
{ "error": "Scheduling posts is an Ostracon+ perk.", "code": "plus_required" }
```

**When Ostracon+ ends** nothing is deleted. Each perk is worked out when it's
read, so it takes effect at once and comes back as it was if support resumes:

| Perk | After it ends |
| --- | --- |
| Profile colour | Coral and the ordinary cover again (`profileColour` is `null`) |
| Pinned posts | None pinned; unpinning still works |
| Collections | Read-only (`readOnly: true`): still there, every change is `plus_required` |
| Story stats | Hidden: `plus_required`, and nothing is counted |
| Reader style | The default (`paper`, `newsreader`) |
| Scheduled posts | Already queued still go up. They can be edited or cancelled, not given a new time |

### `PUT /api/posts/:id/pin` and `DELETE /api/posts/:id/pin`

Pin one of your own posts to the top of your profile, or unpin it. No body,
idempotent: `{ "pinned": true | false }`. Up to 3 (`409` `pins_full`), and
only published, public posts that aren't anonymous (`403`). A pinned post
that's deleted, removed or made less than public is unpinned by the database.

### `GET /api/users/:id/pinned`

`{ "postIds": ["uuid", …] }`, last pinned first; empty unless they're a
supporter. Read the posts as you read any others: one you can't see isn't
there. Show them first, with "Pinned", and leave them out of the list below.
You can read your own rows of `pinned_posts`.

### Collections

Named folders inside Saved, up to 50, private to their owner (row-level
security; not even staff). Names are 1–40 characters, one of each whatever
the case. Copy and checks: `packages/shared/src/collections.ts`.

- `GET /api/me/collections`: `{ "collections": [{ "id", "name", "count",
  "createdAt" }], "readOnly": false }`, oldest first. With `?post=<id>` also
  `containing`, the ids of those the post is in.
- `POST /api/me/collections` `{ "name": "Rainy days" }`: `201` `{ "id",
  "name" }`. `409` for a name you already use, or too many.
- `GET /api/me/collections/:id`: `{ "id", "name", "readOnly", "items",
  "nextCursor", "total" }`, the items as in `GET /api/me/saved`, last added
  first.
- `PATCH /api/me/collections/:id` `{ "name" }` renames; `DELETE` deletes it
  (its posts stay saved).
- `PUT /api/me/collections/:id/posts/:postId` adds a post, saving it if it
  isn't saved; `DELETE` takes it out (it stays saved). `{ "inCollection":
  true | false }`. Unsaving a post takes it out of every collection.

Someone else's collection is `404`.

### `GET /api/stories/:id/stats`

For the story's author only (`404` for anyone else):

```json
{
  "readers": 41, "followers": 12, "finished": 9, "completion": 22,
  "chapters": [{ "id": "uuid", "title": "One", "number": 1, "readers": 41 }]
}
```

`null` means fewer than 5 (0 included): show "Fewer than 5". The database
never sends the number (`story_stats()`, migration 035), and nothing says who
read. You aren't counted. `finished` is people who read every published
chapter; `completion` is that as a percentage of readers. There are no stats
for posts outside stories. Words: `packages/shared/src/story-stats.ts`.

### `GET /api/me/reader-style` and `PUT /api/me/reader-style`

The chapter reader's theme (`paper`, `sepia`, `sage`, `dusk`) and font
(`newsreader`, `literata`, `geist`): `{ "allowed": true, "theme": "sepia",
"font": "literata" }`. `PUT` takes either or both. Without Ostracon+,
`allowed` is `false` and the rest is the default. The colours, day and night,
are `READER_PALETTES` in `packages/shared/src/reader-style.ts`.

### Given by staff

Admins can grant Ostracon+ from a user's page in `/admin`, with an end date or
none, and remove it. It's a `subscriptions` row with no plan and no Stripe ids
(`grant_plus()` and `remove_plus()`, migration 035; audited as `plus.grant`
and `plus.remove`). A paid subscription is never touched.

### Not on sale before Phase G

Until Phase G (F.31, `PLUS_ON_SALE` in `apps/web/src/lib/plus.ts`) no
client shows a price, plan, buy button or upsell; the website says only
"Ostracon+ is coming." `POST /api/stripe/checkout` is `403`:
`{ "error": "Ostracon+ is coming.", "code": "not_on_sale" }`. Supporter
badges, existing subscriptions ("Manage billing") and support granted by
staff (see Given by staff) keep working.

### Supporter badges (anyone)

Who is a supporter is public (the badge on profiles); nothing else about
subscriptions is. Call the database functions (migration 014) with any key:

- `rpc("supporter_ids", { p_ids: ["uuid", …] })`: the ids among them (up to
  200) that are supporters now.
- `rpc("is_supporter", { p_id: "uuid" })`: `true` or `false`.

The badge is in the person's profile colour, coral by default:
`profileColour` next to `supporter` on people in search results and on story
authors (`null` unless they're a supporter who chose one). If you read
`profiles.profile_colour` yourself, ignore it unless they're a supporter
(`shownProfileColour`).

## First run

After profile setup a new account sees Welcome (Welcome.dc.html) once: a
few active communities to join and a few active people to follow, then "Go
to your feed" (Following, once anything is picked) or "Go to Discover", and
"Skip for now". The web sends setup to `/welcome`; the app opens its
Welcome screen after `POST /api/profile/setup`. Wording and types:
`packages/shared/src/welcome.ts`. Migration 023.

### `GET /api/welcome`

```json
{
  "name": "Sal",
  "communities": [{ "id": "…", "name": "night-shift", "displayName": "Night Shift",
    "avatarUrl": null, "memberCount": 3200, "joinType": "open", "isNsfw": false, "recentPosts": 12 }],
  "people": [{ "id": "…", "username": "nora", "displayName": "Nora", "avatarUrl": null,
    "bio": "Writes about night shifts", "recentPosts": 6 }],
  "welcomed": false
}
```

- `name`: the display name, else `@handle`.
- `communities`: up to 3 you haven't joined, most posts in the last 14 days
  first, then members (`welcome_communities()`). Never paid communities or
  ones you're banned from; NSFW ones only with the NSFW opt-in, and never
  in an app session with `APP_NSFW=off`.
- `people`: up to 3 who posted publicly most in the last 7 days
  (`welcome_people()`), never you, anyone you follow or muted, or anyone
  where either of you blocked the other.
- `welcomed`: whether Welcome was already shown to this account.
- Joining and following use the usual routes (`POST /api/communities/:name/join`,
  `PUT /api/users/:id/follow`).

Session cookie or Bearer; account rules (setup done, 21+, Terms).

### `POST /api/welcome`

Records that Welcome was shown (`profile_private.welcomed_at`, set once;
calling again keeps the first time): `{ "welcomed": true }`. Both clients
call it as soon as the screen opens. Accounts from before migration 023
count as welcomed.

## Muted words

Settings › Muted words (MutedWords.dc.html): a word or phrase muted
forever, for 24 hours or for 7 days. Posts with it (title, text, content
warning or thread title) leave Following, Hot, Discover and search;
notifications about a comment, or a post by someone else, with it are
hidden (unread counts too); reply pushes with it aren't sent. All of it
happens on the server and in the database, so the website and the app
agree. Your own posts and comments are never hidden from you.

Matching (`muted_text_normalize()` and `muted_words_match()`, migration
023): case and punctuation don't matter and tags and HTML are ignored; whole
words only; a phrase matches its words in a row. "election" hides
"#Election night" but not "elections"; "spoilers: severance" hides
"SPOILERS - Severance!". Rules and wording: `packages/shared/src/muted-words.ts`.

The list is private: table `muted_words`, readable only by its owner and
written only through these routes (migration 034); at most 200
per person, 100 characters each. Expired words stop matching at once and
are cleared the next time the list is read.

### `GET /api/muted-words`

`{ "words": [{ "id", "phrase", "expiresAt": "… or null (forever)", "createdAt" }] }`,
newest first, only those in force.

### `POST /api/muted-words`

`{ "phrase": "spoilers: severance", "duration": "forever" | "day" | "week" }`
(`duration` defaults to `"forever"`). `201` `{ "word": { … } }`. Spaces are
squeezed; muting the same words again (any case or punctuation) replaces
the old entry with the new duration. `400` empty, over 100 characters, or
no letter or number; `409` already 200 words. Write rate limit.

### `DELETE /api/muted-words/:id`

Unmute. `{}`; idempotent (someone else's id changes nothing). `404` for an
id that isn't a UUID. Write rate limit.

## Help

### `POST /api/support`

The app's Help screen contact form (the website's `/support` form, which
uses Turnstile; here the signed-in session stands in for it). Bearer or
session cookie. Open to suspended and banned accounts (so they can appeal)
and before the Terms are accepted.

`{ "name", "username"?, "email", "reason", "message" }`, checked by
`validateSupportMessage` (`packages/shared/src/support.ts`): `reason` is
one of `SUPPORT_REASONS`' values. The message is emailed to
support@ostracon.app with Reply-To the sender and the signed-in account
named. `200` `{ "sent": true }`; `400` `{ "error", "fieldErrors": { "email": "…" } }`;
`429` after 3 messages in 10 minutes, per account and per email address;
`502` if the email couldn't be sent (say so and offer the address).

The Help text itself (the questions and answers, crisis lines first) is
`packages/shared/src/help.ts` and `crisis-resources.ts`; no route.

### `GET /api/legal/terms` and `GET /api/legal/privacy`

No sign-in. The Terms of Service or Privacy Policy as data, for the app's own
screens (F.37): `200` `{ "doc", "title", "version", "lastUpdated",
"sections": [{ "title", "blocks": [...] }] }`, where a block is
`{ "type": "heading", "text" }`, `{ "type": "text", "parts": [string |
{ "text", "href" }] }` or `{ "type": "list", "items": [string] }`; `404` for
anything else. The website's pages show the same text
(`packages/shared/src/legal-docs.ts`). The app carries a copy and shows it,
saying so, when it can't reach this.

## Date of birth

### `GET /api/me/date-of-birth` and `PUT /api/me/date-of-birth`

Bearer or session cookie; allowed before setup is finished. `GET`:
`{ "dateOfBirth": "1990-01-31" | null }`. `PUT` `{ "dateOfBirth": "YYYY-MM-DD" }`
sets it **once**, if it's missing (older accounts; the website's Settings
does the same): `400` for a date that isn't real, is in the future or is
under 21 (`checkDateOfBirth`, `packages/shared/src/age.ts`); `409` if one
is already set (the same date again is `200`; changes go through support,
reason "account"). Write rate limit. `200`
`{ "dateOfBirth": "…" }`.

## Settings

`profile_private.settings` is a JSON object of preferences, read directly
with the user's token (owner-only) and saved with the route below.

### `PUT /api/me/settings`

Body `{ "settings": { ... } }`: the whole object, which replaces the stored
one (F.36; a direct upsert before). Account rules; 20 a minute. `200`
`{ "settings": { ... } }`; `400` if it isn't an object, `403` if it adds or
changes a server-only key (below), `413` over 32 KB.

Ordinary preferences stay writable: `blur_sensitive_content`,
`expand_content_warnings`, `content_tag_blocklist`, `content_tag_mutelist`,
`make_profile_private` ("Photos and reactions for mutuals only" since F.34:
only people you follow back see your photos and Reacted tab, so followers
you don't follow back see neither; nothing else changes; migration 030, see
`supabase/tests/profile_privacy.test.sql`),
`allow_messages` (unless it's `none`, people you follow skip the request step),
`email_notifications`,
`push_notifications`, `email_digest_frequency` and `_version`, and any new
preference key.

**Server-only keys.** The route refuses (`403`) a save that **adds** one of these keys to `settings` or **changes** its
value:

- the NSFW opt-in: `allow_sensitive_content`, `show_nsfw`,
  `show_nsfw_changed_at`, `nsfw`, `app_nsfw`, any `nsfw_*`;
- date of birth and age: `date_of_birth`, `dob`, `birth_date`, `birthday`,
  `age`, `age_verified`, `is_adult`, any `age_*`;
- moderation and account state: `account_status`, `suspended_until`,
  `is_suspended`, `is_banned`, `role`, `is_admin`, `is_staff`,
  `is_moderator`, any `moderation_*`;
- billing and Ostracon+: `stripe_customer_id`, `subscription`,
  `subscription_status`, `subscription_tier`, `billing`, `plus`,
  `ostracon_plus`, `is_plus`, `supporter`, `is_supporter`, `entitlements`,
  any `billing_*`, `stripe_*`, `subscription_*`, `plus_*`, `supporter_*`.

None of these is read from `settings`: the real values live in their own
guarded columns and tables (`profile_private.show_nsfw`, changed with
`PUT /api/me/nsfw` or in web settings; `profile_private.date_of_birth`, set once at setup or with
`PUT /api/me/date-of-birth`;
`profiles.account_status`; `subscriptions` and
`profile_private.stripe_customer_id`, written by Stripe's webhook). The names
are reserved so a copy in `settings` can never be taken for the real thing.
Sending a stored server-only key back **unchanged** is fine, and so is
dropping it, so saving the whole object you read keeps working; still, leave
them out (the web and the app strip them: `packages/shared/src/settings-server-only.ts`, which
matches `settings_key_is_server_only()` in the database). Nothing moved: no stored value changed.

### `PUT /api/me/nsfw`

`{ "showNsfw": true }`: "Show NSFW posts" (`profile_private.show_nsfw`), from
the app's Settings (F.37; the website uses a server action with the same
rules, `saveNsfwOptIn`). Account rules; 20 a minute. Turning it on needs a
stored date of birth of 21 or over. `200` `{ "showNsfw": true }`; `400` if it
isn't true or false; `403` without a date of birth ("Set your date of birth
first"), under 21, or from an app while `APP_NSFW` is `off`. Turning it off is
always allowed. Ask before turning it on (`SETTINGS.nsfw.confirmTitle` in
`packages/shared/src/account-copy.ts`).

### `POST /api/notifications/read`

`{ "ids": ["uuid", ...] }` (up to 200) or `{ "all": true }`: mark your
notifications read (F.36; a direct write before). Others' ids change nothing.
Account rules; 60 a minute, shared with marking conversations read. `200`
`{}`; `400` for bad ids.

## Your account: export and deletion

Both take the session cookie or Bearer, and stay open to suspended, banned
and deactivated accounts (their data; App Store guideline 5.1.1(v) needs
deletion inside the app). 5 an hour each.

### `GET /api/account/export`

`200`: a JSON file (`Content-Disposition: attachment;
filename="ostracon-export-YYYY-MM-DD.json"`) with your profile, private
settings, posts (anonymous ones included), comments, reactions, follows,
blocks, mutes, saves, conversations, messages you sent, notifications and
communities. Other people's content and moderation notes aren't included.

### `GET /api/account/export?format=email`

Better on a phone: the export is stored in a private bucket and the
account's email gets a signed download link, valid for **7 days**.
`202`: `{ "emailed": true, "expiresAt": "ISO time" }`. `400` if the account
has no email; `502` if storing or sending failed. `format` must be `json`
(default) or `email`.

### `POST /api/account/delete`

Body `{ "confirm": "<your username>" }` (JSON). Deletes the profile (your
content cascades) and the sign-in account, which ends every session, the
apps' included; the web's cookies are cleared too. `200`: `{ "deleted": true }`.

| Status | When |
| --- | --- |
| 400 | `confirm` isn't your username |
| 404 | No profile |
| 409 | You still own communities: transfer or delete them first (`communities` lists their names) |
| 415 | Not JSON |

## Multiple accounts (all clients)

Up to **5 accounts** can be signed in at once on one browser or app install,
the active one included. The native apps should behave like the web app:

- **One active account.** Every request uses the active account's token;
  everything on screen is that account's. Each signed-in account keeps its own
  Supabase session (access and refresh token).
- **Storing sessions.** Web: the active session is the normal Supabase cookie;
  the others are kept as refresh tokens in an AES-256-GCM sealed, `httpOnly`
  cookie (`ost_accounts`), so page scripts can never read them. Native: keep
  every account's refresh token in the Keychain / Android Keystore (never in
  plain preferences), keyed by user id.
- **Switching.** Exchange the stored refresh token for a fresh session
  (`POST /auth/v1/token?grant_type=refresh_token`; refresh tokens are single
  use, so store the new one), make it active, and rebuild every user-specific
  screen and cache from scratch: feeds, inbox, notifications, realtime
  channels, drafts in memory. The web app reloads the page and lands on the
  home feed. If the refresh fails, that account was signed out elsewhere:
  forget it and say so ("That account was signed out. Sign in to it again to
  add it back.").
- **Who am I posting as.** The composer chip, the comment reply box ("Reply
  as @handle") and the message box ("Message as @handle") always show the
  active account. The web app also reloads any other open tab that shows a
  different account.
- **Add another account** opens sign-in in add mode; the current account
  stays signed in. A sixth account is refused ("You're signed in to 5
  accounts…"). Signing in to an account that's already signed in just makes
  it active.
- **Sign out of @handle** signs out the active account only
  (`POST /auth/v1/logout?scope=local` with its token), then the most recently
  used other account becomes active. With none left, show the landing page.
  "Sign out of all accounts" (Settings → Signed-in accounts) revokes every
  stored session.
- **Unread counts** for the other accounts show in the switcher (a number per
  account, unread notifications plus unread conversations).
- **PIN lock** is per account: switching to an account with a PIN that is
  locked shows the lock screen. The lock screen shows no account names and no
  switcher.
- **Sign out everywhere** (Settings → Security) revokes every session of the
  active account on every device (`POST /auth/v1/logout?scope=global`) and
  deletes all its push tokens. Other accounts on the device stay signed in;
  the next one takes over. An app whose refresh then fails treats that
  account as signed out elsewhere (above).
- **Pushes on a shared device.** One device token is registered once per
  signed-in account (`POST /api/push/subscribe` with each account's token).
  When a token belongs to more than one account, every push sent through it
  starts its title with the account ("@quietharbour · Nora replied to you"),
  its tag is prefixed with the user id, and the payload carries
  `account: "<user id>"`. Tapping it should switch to that account first,
  then open `url` (the web service worker opens `/switch?to=…&next=…`).
  Signing an account out of the device should `DELETE /api/push/subscribe`
  for it, so the other accounts' pushes drop the prefix again.

### `GET /api/account/unread`

The caller's unread counts, for the switcher. Call it with each signed-in
account's token.

```json
{ "notifications": 3, "messages": 1 }
```

### `POST /api/account/device`

Device linking for moderation. After each sign-in and each switch, send the
install's device id (a random value made once per install and kept in the
Keychain / Keystore; 16-128 characters of `A-Z a-z 0-9 - _`):

```json
{ "deviceId": "q3Jk8v1sX0b9GmYtPz2wLh" }
```

Response: `{ "recorded": true }`. Only a keyed hash (HMAC-SHA256) is stored,
in `account_devices` (migration 012). Staff see "Accounts on this device" on
the admin user page; users never see it and it isn't in the data export. The
web app does the same with an `httpOnly` cookie (`ost_device`) on sign-in,
on each switch and once a day.

## Native app changes

What the web side has done from the app's list
(`docs/mobile/WEB-CHANGES-NEEDED.md`; numbers are that file's):

| # | Item | Status |
| --- | --- | --- |
| 1 | `POST /api/auth/otp` (request and check a code; code in the email; app limits instead of Turnstile) | Done (F.9). App Attest / Play Integrity is #19, planned for Phase H. |
| 2 | Bearer on `/api/upload`, `/api/push/subscribe`, `/api/communities/:name/join`, `/api/account/delete`, `/api/account/export` | Done (F.9); every other signed-in route takes Bearer too since F.10 |
| 3 | `POST /api/profile/setup`, `PATCH /api/profile` (display names, reserved usernames on the server) | Done (F.9) |
| 4 | PIN lock per device in the app | Decision, no change |
| 5 | Device linking (`POST /api/account/device`) | Already took Bearer |
| 6 | Ostracon+ entitlements | Done (F.10): `GET /api/me/entitlements`; scheduling refused with `plus_required` for non-supporters, web and API. Story covers stay free (decision). |
| 7 | `PUT`/`DELETE /api/users/:id/follow`, `/block`, `/mute` (push and rate limits) | Done (F.9) |
| 8 | `GET /api/search` | Done (F.9); NSFW follows `APP_NSFW` since F.10 |
| 9 | Supporter flag readable by others | Done (F.10): `supporter_ids()` / `is_supporter()` (migration 014) |
| 10 | `POST /api/conversations` (rate limit, request rules, group-invite pushes) | Done (F.9) |
| 11 | `message_reactions` in Realtime | Done (F.10): migration 013, members only. Removals too since E.7 (migration 017): see below |
| 12 | Native pushes through Expo | Done (F.10): `data.userId`, `channelId`, `@handle ·` on shared devices, receipts in the push-flush cron, dead tokens deleted |
| 13 | Push routes take Bearer; `platform` only `web`, `ios` or `android` | Done (F.9) |
| 14 | NSFW in the apps | Decided and done (F.10): `APP_NSFW` (`follow_web` default, or `off`), enforced in the API and in row-level security (migration 015). The app has the switch since F.37 (`PUT /api/me/nsfw`) |
| 15 | Account delete and export with Bearer, emailed export link | Done (F.9) |
| 16 | A sign-in App Review can use | Done (F.10): `REVIEW_ACCOUNT_EMAIL` + `REVIEW_ACCOUNT_CODE` |
| 17 | `POST /api/conversations/:id/accept`, `.../decline`, `PUT`/`DELETE /api/conversations/:id/mute` | Done (F.12): the web's actions run the same code (see Messages) |
| 18 | `supporter` on people in `GET /api/search` | Done (F.12). Search is the only API route that lists people; follower lists come from `follow_people()` (badges via `supporter_ids()`) |
| 19 | App Attest / Play Integrity on `POST /api/auth/otp` | Planned for Phase H (see Sign-in) |
| 20 | Comment likes through the server | Done (F.14): `PUT`/`DELETE /api/comments/:id/reactions`; direct writes to `comment_reactions` refused (migration 018). The app uses the route since F.16 |
| 21 | Server-only keys in `profile_private.settings` | Done (F.14): the database refuses adding or changing the NSFW, age, moderation, billing and Ostracon+ keys (migration 018; see Settings). The app strips the full list since F.16 |
| — | Reposts through the server (F.23) | Done: `PUT`/`DELETE /api/posts/:id/repost`; direct writes to `reposts` are refused (migration 022). The app uses the route since F.23 |
| — | Ostracon+ perks (G.1) | Done; the app has them since G.2: `GET /api/me/scheduled`, `/api/posts/:id/pin`, `/api/users/:id/pinned`, `/api/me/collections`, `/api/stories/:id/stats`, `/api/me/reader-style`, `profileColour`. New notification type `scheduled_community_deleted`: its words are in `@ostracon/shared/notifications`, so builds from before G.1 show the general text |
| — | No direct writes at all (F.36) | Done: migration 034 refuses every insert, update and delete from a client. New for the app: `PUT /api/me/settings`, `POST /api/conversations/:id/read`, `POST /api/notifications/read`, `DELETE /api/push/subscribe` with `all` |

**E.7: message reaction removals (app change needed).** Removing a
reaction no longer deletes the row, so removals stop going to every
signed-in subscriber (migration 017). For the app:

- Read and count only rows with `removed_at` null
  (`loadReactions`: add `.is("removed_at", null)`, and select `removed_at`
  if you pass rows to `summariseMessageReactions`, which now skips removed
  ones).
- Remove with `DELETE /api/messages/:id/reactions/:key`, add with `PUT`
  (direct writes are refused since migration 034).
- Realtime: a removal now arrives as an `UPDATE` (`removed_at` set) and only
  for members. Ignore `DELETE` events on `message_reactions`: the only ones
  left carry just a random `id`.

**F.14: comment likes (done in the app, F.16).** Migration 018 refuses
direct inserts and deletes on `comment_reactions`, so the app's
`setCommentLike` (`apps/mobile/src/api/posts.ts`) calls
`PUT /api/comments/:id/reactions` to like and `DELETE` to unlike (Bearer;
no body; `{ liked, likeCount }` back) and explains a 403 (blocked) or 404
(gone). Reading likes is unchanged. Settings: the app's saves drop every
server-only key with the shared list
(`packages/shared/src/settings-server-only.ts`).

F.12 for the app: switch the inbox's Accept, Decline and Block-and-decline
and the conversation's mute toggle to the routes above (`group` in the answer
says which kind it was), and read `supporter` from search results instead of
leaving the badge off.

Other F.10 changes: two-factor (`mfa_required`) and the current Terms
(`terms_required`, accepted with `/api/account/terms`) are checked on every
signed-in route; the web's routes that only read the cookie (communities,
PIN, Stripe, username check, image check) now go through the same gate and
take Bearer too. Pushes no longer quote post titles. React 19.

Other F.9 changes: every route above goes through one gate for the cookie
and Bearer (`apiAuth()`, see Authentication), and rate limits answer `503`
instead of `429` when Valkey is down. The web's server actions for sign-in,
profile setup and edits, follow, block, mute and starting a conversation
now call the same code as the routes.

## Website-only and internal routes

The website uses these; the apps don't need them (the app keeps its PIN on
the phone, and sells nothing).

- `GET /api/check-username?username=` (signed in): `{ "available": true }`
  or `{ "available": false, "reason": "invalid" | "reserved" | "taken" }`
  (`400` with `error` for a malformed name). Your own name counts as
  available; case doesn't matter. Profile setup and edits use it.
- The web's PIN lock (the PIN is kept in Valkey; `profile_private` records
  that there is one). Signed in; 5 a minute for the writes.
  - `GET /api/pin/check-pin`: `{ "hasPin": true | false }`.
  - `GET /api/pin/check-lock`: `{ "isLocked": true | false }` (`503` while
    Valkey can't be reached).
  - `POST /api/pin/set` `{ "pin": "1234" }` (4 digits): `{ "success": true }`.
  - `POST /api/pin/remove`: `{ "success": true }`.
  - `POST /api/pin/lock`: locks now (`400` "No PIN set").
  - `POST /api/pin/unlock` `{ "pin": "1234" }`: `{ "success": true,
    "redirectUrl": "/explore" }`; `401 { "error": "Invalid PIN",
    "remainingAttempts": n }`; after 5 wrong tries it stays locked (`429`).
  `check-lock`, `check-pin` and `unlock` work before the Terms are accepted.
- `POST /api/moderation/check-image` `{ "imageUrl": "…", "context"?: "…" }`
  (signed in; write rate limit): checks one of your own uploads with
  Sightengine and queues flagged or blocked ones for staff. `200 {
  "blocked", "flagged", "nsfw", "riskLevel", "reasons" }`; `400` for a URL
  that isn't your upload. (Uploads through `POST /api/upload` are already
  checked.)
- Ostracon+ on the website (Stripe): `POST /api/stripe/checkout` `{
  "priceId": "price_…" }` and `POST /api/stripe/portal` (signed in) answer
  `{ "url": "https://checkout.stripe.com/…" }` to send the browser to;
  `POST /api/stripe/webhook` takes Stripe's events (checked with
  `STRIPE_WEBHOOK_SECRET`; checkout completed, invoices paid or failed,
  subscriptions changed or deleted) and answers `{ "received": true }`.
- `POST /api/push/send` (`Authorization: Bearer $CRON_SECRET`): queue a push
  for one user, `{ "userId", "category", "title", "body"?, "url"?, "tag"?
  }`, with their settings, mutes and batching. For scripts and testing.
  `{ "queued": true }`.
- Scheduled jobs, `GET` with `Authorization: Bearer $CRON_SECRET` (`401`
  without it), run by Coolify's Scheduled Tasks
  (`docs/RICHARD-CHECKLIST.md`):

  | Route | Does | Answers |
  | --- | --- | --- |
  | `/api/cron/push-flush` | Sends batched pushes (every minute) | `{ "users", "pushed", "dropped", "receipts" }` |
  | `/api/cron/publish-scheduled` | Releases scheduled posts that are due (see Scheduled posts), then sends their mentions, quote notices and chapter pushes | `{ "published", "unpublished", "failed", "announced" }` |
  | `/api/cron/hot-refresh` | Recomputes the Hot tab | `{ "asOf", "posts": n }` |
  | `/api/cron/lift-suspensions` | Lifts suspensions that have ended | `{ "lifted": n }` |
  | `/api/cron/purge-blocked-dms` | Deletes the text of old blocked messages | `{ "purged": n }` |
  | `/api/cron/age-warnings-expire` | Suspends accounts whose age warning ran out | `{ "suspended": n }` |
  | `/api/cron/email-digest` | Sends the email digest | `{ "sent": n }` |
  | `/api/cron/moderation-summary` | Emails staff the overdue moderation items | `{ "overdue": n, "sent": true \| false }` |

## Not covered here

Apart from the feeds, stories and search, reads still go straight to
Supabase with the user's token (row-level security decides what they can
see). Comments can be read only on posts you can see (migration 032), and
a post's tags (`fragments_tags`) the same (migration 033).

**Nothing is written directly (F.36).** Since migration 034 a signed-in
client can't insert, update or delete in any table (`42501`): follows, saves,
blocks, mutes, message reactions, read marks, settings, profiles, push tokens,
communities and their members all go through the routes here, which check the
account (suspended, banned) and the rate limit. New tables start the same
way. Database functions that write can't be called by clients either (since
032): the server runs them as you (`<name>_as`,
`apps/web/src/lib/server/act-as.ts`).
