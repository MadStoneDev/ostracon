# Ostracon write API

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
| `isAnonymous` | boolean | Default `false`. Shown as "Anonymous" to everyone else. Only with `public` or `ghost` visibility and no series, else `400`. |
| `contentWarning` | string | Optional, up to 60 characters (trimmed; empty means none). Readers see the post collapsed behind it. |
| `seriesTitle` | string | Part of a story. |
| `seriesPosition` | number | Chapter number. |
| `scheduledFor` | ISO time | Publish later. |

`201`:

```json
{ "id": "uuid", "showCrisisResources": false }
```

### `PATCH /api/posts/:id`

Edit your own post (anonymous ones included). Send only the fields to change
(same fields as above, except `tagIds` and `customTags`); the rest keep their
values. Removed posts can't be edited. Turning `isAnonymous` off puts your
name back on the post; turning it on hides it.

`200`: `{ "id": "uuid", "showCrisisResources": false }`

### `DELETE /api/posts/:id`

Delete your own post. `200`: `{ "deleted": true }`

### Post rules (all clients)

- **Anonymous.** A published anonymous post's `fragments.user_id` is the
  Anonymous placeholder, `00000000-0000-4000-a000-00000000a404` (a profile with
  username "Anonymous"). The real author is in `fragment_authors`, which only
  that author can read, so apps should treat a post as "mine" when
  `user_id` is the user or a `fragment_authors` row comes back for it. Show
  "Anonymous" with no profile link, and don't offer follow, block, message or
  "report user" for the placeholder (`POST /api/reports` with `type: "user"`
  refuses it). Anonymous posts never appear on the author's public profile;
  staff see the author in /admin only. Notifications about the post (likes,
  comments) still reach the author; mentions from it arrive with
  `actor_id` = the placeholder.
- **Comments off** (`commentsOpen: false`): new comments are refused, existing
  ones stay visible, reactions still work.
- **Reactions off** (`reactionsOpen: false`): new likes are refused; removing
  an existing like still works.
- **Content warning** (`fragments.content_warning`): show the post collapsed
  ("Content warning: … · Tap to read") unless the reader has
  `profile_private.settings.expand_content_warnings = true`, or it's their own.
- **NSFW.** `fragments.is_nsfw` is set by the author or by the keyword check.
  Row-level security hides NSFW posts from anyone whose
  `profile_private.show_nsfw` is false (the default); authors and staff always
  see their own. `show_nsfw` can only be changed on the website (Settings);
  apps read it but can't write it.

## Comments

### `POST /api/posts/:id/comments`

Comment on a post you can see that has comments open.

| Field | Type | Notes |
| --- | --- | --- |
| `content` | string | Required. Editor HTML, up to 5,000 characters. |

`201`: `{ "id": "uuid", "showCrisisResources": false }`

### `PATCH /api/comments/:id`

Edit your own comment. Body: `{ "content": "..." }`.
`200`: `{ "id": "uuid", "showCrisisResources": false }`

### `DELETE /api/comments/:id`

Delete your own comment. `200`: `{ "deleted": true }`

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

## Reports

### `POST /api/reports`

| Field | Type | Notes |
| --- | --- | --- |
| `type` | string | `post`, `comment`, `user`, `message` or `image`. |
| `targetId` | string | The post, comment, user or message id; for `image`, the image URL. |
| `reason` | string | Posts and comments: one of the flag reasons in `src/lib/reports.ts` (`worried`, `self_harm`, `nsfw`, `violence`, `harassment`, `personal_info`, `impersonation`, `illegal_content`, `spam`). Messages: one of `MESSAGE_REPORT_REASONS` in `src/lib/messages/message-rules.ts`. Users and images: free text, up to 300 characters. |
| `details` | string | Posts and comments: at least 15 words, except `worried` and `self_harm` (optional). Up to 2,000 characters. |

`201`: `{ "reported": true }`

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

## Not covered here

Reads still go straight to Supabase with the user's token (row-level security
decides what they can see). Reactions, follows, blocks, saves and profile
edits are unchanged: they aren't locked down yet.
