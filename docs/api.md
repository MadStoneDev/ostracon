# Ostracon API

Posts, comments, messages and reports are written only through the server.
Since migration 006 the database refuses direct `INSERT`/`UPDATE` on
`fragments`, `fragment_comments` and `messages`, and every write to a report or
moderation table, from the anon and authenticated roles. The web app's server
actions and these JSON routes run the same code (`src/lib/server/*`), so every
write gets:

- HTML sanitising (posts and comments: only the editor's tags and classes),
- the self-harm check (the post, comment or message still goes through; the
  response says `showCrisisResources: true` and staff are alerted),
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

The web app may instead rely on its session cookie. Requests with a body must
send `Content-Type: application/json` (anything else gets `415`), which also
stops other sites posting forms with the cookie.

## Responses

Success is a JSON object (below). Errors are:

```json
{ "error": "Human-readable message" }
```

| Status | Meaning |
| --- | --- |
| 400 | Invalid input (missing content, too long, unknown reason...) |
| 401 | No valid session or token |
| 403 | Not allowed: not your post, comments closed, account suspended or banned, blocked, not in the conversation |
| 404 | Post, comment, message, conversation or user not found (or not visible to you) |
| 409 | Already reported |
| 415 | Body isn't `application/json` |
| 422 | Message not sent by the DM safety check (`blocked` says why) |
| 429 | Too many requests: slow down |
| 500 | Server error |

`showCrisisResources: true` on a success means the text had self-harm
language: it was published, and the app should show the crisis panel
(13 11 14, 000, findahelpline.com) to the author.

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
| `visibility` | string | `public` (default), `followers`, `mutuals` or `ghost`. |
| `communityId` | uuid | Post in a community (you must be a member and not banned). |
| `tagIds` | uuid[] | Existing tags. Up to 20 tags in all (with `customTags`). |
| `customTags` | string[] | New tags by name: 2–30 characters, letters, numbers, spaces, `-` and `_`. Blocked terms (`src/lib/tags/blocked-tags.ts`) are refused with `400` and a message naming the tag. |
| `isAnonymous` | boolean | Default `false`. Shown as "Anonymous" to everyone else. Only with `public` or `ghost` visibility, not in a thread or story, else `400`. |
| `contentWarning` | string | Optional, up to 60 characters (trimmed; empty means none). Readers see the post collapsed behind it. |
| `seriesTitle` | string | A quick thread's name (the Write screen's Thread mode): posts with the same name form the thread. |
| `seriesPosition` | number | Part number in the thread. |
| `storyId` | uuid | A chapter of your story (Story mode). Same as `POST /api/stories/:id/chapters`; see Stories. |
| `scheduledFor` | ISO time | Publish later. |

`201`:

```json
{ "id": "uuid", "showCrisisResources": false }
```

### `PATCH /api/posts/:id`

Edit your own post (anonymous ones included) or chapter. Send only the fields
to change (same fields as above, except `tagIds`, `customTags` and `storyId`:
a chapter stays in its story, and a post can't become a chapter); the rest
keep their values. Removed posts can't be edited. Turning `isAnonymous` off puts your
name back on the post; turning it on hides it.

`200`: `{ "id": "uuid", "showCrisisResources": false }`

### `DELETE /api/posts/:id`

Delete your own post. `200`: `{ "deleted": true }`

### Post rules (all clients)

- **Post types.** `fragments.post_type` is `vent` (a single post), `thread`
  (a quick thread: `series_slug`/`series_title` set) or `story` (a chapter:
  `story_id` and `chapter_position` set). The server sets it from
  `seriesTitle`/`storyId`; the reaction set follows it (see Reactions).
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
- **NSFW.** `fragments.is_nsfw` is set by the author or by the keyword check.
  Row-level security hides NSFW posts from anyone whose
  `profile_private.show_nsfw` is false (the default); authors and staff always
  see their own. `show_nsfw` can only be changed on the website (Settings);
  apps read it but can't write it.


## Reactions

Every post shows one fixed set of four reactions, chosen from the post; authors
never pick. Show them with these Tabler icons (no emoji anywhere):

| Set (`reactions.set`) | When | Reactions: key, label, Tabler icon |
| --- | --- | --- |
| `after_dark` | Any NSFW post (`is_nsfw`), whatever its type | `after_dark.hot` Hot (`flame`), `after_dark.into_it` Into it (`heart`), `after_dark.wow` Wow (`eye`), `after_dark.encore` Encore (`repeat`) |
| `story` | `post_type` `thread` or `story` | `story.loved_it` Loved it (`heart`), `story.gripping` Gripping (`bolt`), `story.beautiful` Beautiful (`star`), `story.more_please` More please (`book`) |
| `vent` | Everything else (`post_type` `vent`) | `vent.heard` Heard (`ear`), `vent.hug` Hug (`heart`), `vent.same` Same (`users`), `vent.strength` Strength (`shield`) |

Show them in that order, each with its count. The source of truth is
`src/lib/reactions.ts` (and `reaction_set_for()` / `is_reaction_key()` in
migration 010).

- **One reaction per person per post.** Tapping another reaction switches to
  it; tapping your current one removes it (send `DELETE`).
- **Stored by key** in `fragment_reactions.reaction_key` (`reaction_set` is
  derived from it). If a post's set changes (it gets flagged NSFW), its old
  reactions stay in the database but aren't shown or counted; only the
  current set is. If it changes back, they show again.
- The database enforces all this (a trigger refuses a reaction outside the
  post's current set, on a post you can't see, on a draft, or with reactions
  off), but write through these routes.
- **Comments** keep a single like (`comment_reactions`, unchanged).

The `reactions` object (in these routes and in feed posts):

```json
{
  "set": "vent",
  "counts": { "vent.heard": 2, "vent.hug": 5, "vent.same": 0, "vent.strength": 1 },
  "viewerReaction": "vent.hug"
}
```

`counts` has every key of the set; `viewerReaction` is yours in the current
set, or `null`. For other lists of posts, call the database function
`fragment_reaction_summaries(p_fragment_ids uuid[])` with the user's token (up
to 200 ids): one row per post you can see with `reaction_set`, `counts` (only
keys with reactions) and `viewer_reaction`.

### `GET /api/posts/:id/reaction`

`200`: `{ "reactions": { ... } }`. `404` if you can't see the post.

### `PUT /api/posts/:id/reaction`

Body: `{ "reaction": "vent.hug" }`. Sets your reaction, switching from any
other in the set; sending the one you already have changes nothing.
`200`: `{ "reactions": { ... } }` (the post's reactions afterwards).
`400` for a key that isn't in the post's current set, `403` with reactions
off, `404` if you can't see the post, `429` when rate limited.

### `DELETE /api/posts/:id/reaction`

Removes your reaction (also with reactions off). `200`: `{ "reactions": { ... } }`.

### Reaction notifications

Reacting, or switching to another reaction, notifies the post's author
(the real author for anonymous posts; never yourself). The `notifications` row
has `type: "reaction"` and `reaction_key`; show it as
**"sal reacted Hug to your post"** using the reaction's label, with its icon.
Switching replaces that person's earlier notification on the post (the old
row is deleted and a new one inserted), so each person appears once per post.
The push says the same ("sal reacted Hug to your post"), at most once per
person and post, and obeys `settings.push_notifications.reactions`. Older
`type: "like"` rows have no `reaction_key`: show "reacted to your post".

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

`200`: `{ "stories": [ Story & { "chapterCount": 3 } ] }` where `Story` is:

```json
{
  "id": "uuid",
  "authorId": "uuid",
  "title": "The Lighthouse Keeper",
  "blurb": "string or null",
  "coverUrl": "https://... or null",
  "status": "ongoing",
  "isNsfw": false,
  "contentWarning": "string or null",
  "communityId": "uuid or null",
  "reads": 120,
  "createdAt": "2026-12-08T01:02:03Z",
  "updatedAt": "2026-12-08T01:02:03Z"
}
```

`chapterCount` counts the chapters you can read. `reads` is the story's total
reads: each first read of a chapter by someone other than the author.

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

`201`: `{ "id": "uuid" }`

### `GET /api/stories/:id`

The story, its chapters and your place in it. `404` if you can't see it.

```json
{
  "story": { "...": "Story, as above" },
  "author": { "id": "uuid", "username": "ada", "avatarUrl": null },
  "community": { "id": "uuid", "name": "serial-fiction" },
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
  contents page).
- `wordCount` is stored whenever a chapter (any post) is saved: tags and
  entities count as spaces (`html_word_count` in migration 011 counts the same
  way). Show "N min read" from `minutesToRead` (230 words a minute, at least
  1); both are `null` for a chapter with no text.
- `chapters` is what you can see, in order. For the author it includes drafts,
  scheduled and removed chapters, which have `number: null`.
- `resume` is where "Continue reading" goes: the chapter you were in (unless
  you finished it, then the next), else the first unread chapter. `started`
  is false for a story you haven't opened ("Start reading"). `null` when there
  are no chapters to read.

Read a chapter's text with the post itself (`fragments` by id).

### `PATCH /api/stories/:id`

Edit your story. Send only the fields to change (same fields as `POST`); a
`null` clears `blurb`, `contentWarning`, `communityId` or `coverUrl`.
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
| `scheduledFor` | ISO time | Publish later (`published_at`). Followers get the push when it goes live. |
| `commentsOpen`, `reactionsOpen`, `visibility`, `tagIds`, `customTags` | | As for posts. |

NSFW, content warning, community and anonymity aren't accepted: they come from
the story. `201`: `{ "id": "uuid", "showCrisisResources": false }`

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

Two home feeds. Both are read as the caller (row-level security applies:
visibility, NSFW opt-in, removed posts), return the same post shape, and page
with an opaque `cursor`: pass `nextCursor` back as `?cursor=` until it is
`null`. There are no offsets. A cursor from the other feed, or a malformed one,
starts from the top.

Query: `cursor` (optional), `limit` (1-50, default 20).

### `GET /api/feed/following`

Strictly newest first, no ranking: posts by people you follow, posts in
communities you've joined (with "show in feed" on), and your own (anonymous
ones included). Anonymous posts by people you follow are **not** included, so
following someone can't reveal what they posted anonymously; anonymous posts in
joined communities are. Excludes ghost (unlisted) posts except your own,
drafts, scheduled posts, people you've muted or blocked, and posts with a tag
on your blocklist. Posts with a tag on your mute list are included with
`mutedTags` set: show them collapsed ("Show anyway").

Only this feed has a "new posts" banner. Subscribe to Realtime `INSERT`s on
`fragments` and count rows that are published (`is_draft` false,
`published_at` not in the future), not ghost, not yours, and whose `user_id`
you follow or whose `community_id` you've joined; on tap, reload the first
page.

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
      "contentWarning": "string or null",
      "commentsOpen": true,
      "reactionsOpen": true,
      "reactions": {
        "set": "vent",
        "counts": { "vent.heard": 1, "vent.hug": 2, "vent.same": 0, "vent.strength": 0 },
        "viewerReaction": null
      },
      "commentCount": 1,
      "viewerCommented": false,
      "mutedTags": [],
      "postType": "vent",
      "story": null,
      "threadTitle": null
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

### `GET /api/feed/tab` and `PUT /api/feed/tab`

The tab to open. `GET` returns `{ "tab": "following" | "discover" }`: the
last tab the user picked, or, if they've never picked one, `following` once
they follow at least 5 people or have joined a community and `discover`
otherwise. When the user switches tabs, send
`PUT /api/feed/tab` with `{ "tab": "following" }` or `{ "tab": "discover" }`
(`200`: `{ "tab": ... }`; anything else is `400`). It's stored in
`profile_private.feed_tab`, which apps may also read directly.

## Messages

### `POST /api/conversations/:id/messages`

Send a message. You must be an accepted member of the conversation, and
neither side may have blocked the other.

| Field | Type | Notes |
| --- | --- | --- |
| `content` | string \| null | Up to 4,000 characters. Required for text messages. |
| `messageType` | string | `text` (default), `image`, `voice` or `gif`. |
| `mediaUrl` | string | Required for `image` and `voice` (your own upload in our storage) and `gif` (a Giphy URL). |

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

### `DELETE /api/messages/:id`

Delete (hide) a message you sent. `200`: `{ "deleted": true }`

### Message reactions (all clients)

Four reactions, the Vent set's icons: `heard` (ear), `hug` (heart), `same`
(users), `strength` (shield). No emoji. They're stored by key in
`message_reactions.emojis` (one row per person and message); older rows hold
emoji, which read as the nearest reaction (see
`src/lib/messages/message-reactions.ts`). Only accepted members of the
conversation can react (`can_react_to_message()`).

## Reports

### `POST /api/reports`

| Field | Type | Notes |
| --- | --- | --- |
| `type` | string | `post`, `comment`, `user`, `message`, `image` or `community`. |
| `targetId` | string | The post, comment, user, message or community id; for `image`, the image URL. |
| `reason` | string | Posts and comments: one of the flag reasons in `src/lib/reports.ts` (`worried`, `self_harm`, `nsfw`, `violence`, `harassment`, `personal_info`, `impersonation`, `illegal_content`, `spam`). Messages: one of `MESSAGE_REPORT_REASONS` in `src/lib/messages/message-rules.ts`. Users, images and communities: free text, up to 300 characters. |
| `details` | string | Posts and comments: at least 15 words, except `worried` and `self_harm` (optional). Up to 2,000 characters. |

`201`: `{ "reported": true }`

Community reports (migration 011) go to `community_reports`, one open report
per person and community (`409` for a second). Staff see them in the queue.

`worried` and `self_harm` reports go to the top of the staff queue and alert
staff straight away; the app should show the reporter the crisis panel.

## Warnings

When staff warn a user, a `user_warnings` row records the rule that was broken
(`rule`, with `rule_source` `site` or `community` and `community_id`) and the
moderator's optional `note`. Users read their own warnings directly; show the
latest one with `acknowledged_at` null until they dismiss it.

### `POST /api/warnings/:id/acknowledge`

Mark one of your warnings as seen. `200`: `{ "acknowledged": true }`;
`404` if it isn't yours.

## Profiles and communities

### Display names

`profiles.display_name` (migration 011) is optional: 1–40 characters, one
line, trimmed. Show **"Name · @handle"**, or just "@handle" without one, and
never on anonymous posts or "Anonymous · author" comments. Users can't write
it directly: set it with the profile setup and edit forms (server actions),
which run it through the text moderation and refuse anything it flags.

### Followers and following

Read `follows` directly (row-level security lets anyone read it). Show
"Follows you" when the person follows the viewer, and "Follow back" on their
Follow button. Supporter badges: an active or past-due row in
`subscriptions` (the web reads it with the service role; the badge is public,
the subscription isn't).

### Communities

- `communities.category` is `venting`, `stories`, `small_wins` or null:
  Connect's Venting, Stories and Small wins chips filter on it; Yours is the
  communities you're a member of; New is newest first. Community admins set
  it in community settings (`PATCH /api/communities/:name` with `category`,
  `null` to clear; also accepted by `POST /api/communities`).
- `POST /api/communities/:name/join` joins an open community
  (`{ "status": "joined" }`) or asks to join one that needs approval
  (`{ "status": "requested" }`).
- `DELETE /api/communities/:name/join` withdraws a pending request, or leaves
  (`{ "status": "none" }`). Whoever created the community can't leave (`400`).
- Moderators for the About tab: `community_members` with `role` `admin` or
  `moderator`; `communities.created_by` is the owner.
- The composer opens with a community picked from
  `/post/new?community=<id>` (members only; communities set to "mods only"
  need a moderator).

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

## Not covered here

Apart from the feeds and stories, reads still go straight to Supabase with the user's token (row-level security
decides what they can see). Follows, blocks, saves, comment likes and profile
edits are unchanged: they aren't locked down yet.
