# Richard's checklist

Things only you can do: database runs, secrets, device testing and product
decisions. Tick them off as you go and add new sections at the top.

## Phase F.14: comment likes and settings locked down (2026-12-09)

Migration **018_comment_likes_settings.sql**. Comment likes go only through
the server (`PUT`/`DELETE /api/comments/:id/reactions`, and the web's like
button, same code: blocks, anonymous authors, rate limit, notification);
signed-in clients can't insert or delete `comment_reactions` any more. In
`profile_private.settings`, a database trigger refuses adding or changing
server-only keys (NSFW opt-in, date of birth/age, moderation, billing,
Ostracon+); ordinary preferences are unchanged. No data moves.

### Do

- [ ] **Deploy the web first, then run the migration.** The new web code
      works before and after 018; the old web code's like button fails once
      018 is in. In Supabase Studio's SQL editor, paste and run
      `supabase/migrations/018_comment_likes_settings.sql` (after 017). One
      transaction, safe to run twice.
- [ ] **Check nothing in prod already holds a server-only key** you'd want
      to keep changing from a client (they'd stay as they are, but can't be
      changed by the user any more):
      `select user_id, settings from profile_private where exists (select 1 from jsonb_object_keys(settings) k where settings_key_is_server_only(k));`
- [ ] **Regenerate the types** (`database.types.ts`) after 018
      (new function `settings_key_is_server_only`).
- [ ] **On the website**: like and unlike a comment (count and heart stay
      right after a reload; the author gets "liked your comment" once); like
      a comment by someone who has blocked you (refused, the heart springs
      back); change a few settings (blur, who can message, push switches,
      digest) and reload: they stick.
- [ ] **App** (`ostracon-app`): switch `setCommentLike` in `src/api/posts.ts`
      to `PUT`/`DELETE /api/comments/:id/reactions` (docs/api.md → "Native
      app changes" → "F.14"). Until then, liking a comment in the app fails.
      Settings in the app need no change.

## Phase E.7: the last four boards, reaction removals, v0.5.0 (2026-12-09)

Migration **017_message_reaction_removals.sql**. Removing a message reaction
no longer deletes the row (which Realtime sent to every signed-in
subscriber); it's marked removed (`removed_at`), so only the conversation's
members hear about it. Sign-in, add account, profile setup, the phone account
switcher and the system pages now follow the SignIn, Setup, Accounts and
System boards (`docs/design/screens/`, from `ostracon-design-v2.zip`).

### Do

- [ ] **Run the migration, then deploy.** In Supabase Studio's SQL editor,
      paste and run `supabase/migrations/017_message_reaction_removals.sql`
      (after 016). One transaction, safe to run twice. The new web code reads
      `removed_at`, so the column must exist first; the old web code keeps
      working against it (its deletes become removals).
- [ ] **Regenerate the types** (`database.types.ts`) after 017. The file
      already had uncommitted regenerated changes before E.7; they're left
      out of the E.7 commit.
- [ ] **Reactions in a chat** (A and B in a conversation, C not in it):
  - [ ] A adds Hug to B's message, then taps it again to take it back: both
        show on B's screen (the app updates live), and the count is right
        after a reload.
  - [ ] In Studio, `message_reactions` still has A's row, with `emojis` `[]`
        and `removed_at` set. Reacting again clears `removed_at`.
  - [ ] With C signed in to the app on another phone, C gets nothing when A
        takes a reaction back.
- [ ] **App** (`ostracon-app`): make the changes in docs/api.md → "Native app
      changes" → "E.7": read with `.is("removed_at", null)`, remove with
      `DELETE /api/messages/:id/reactions/:key` (or an update) instead of
      `.delete()`, and ignore `DELETE` events. Current app builds keep working
      until then.
- [ ] **Screens on a phone, day and night**: sign in ("Welcome in." → "Check
      your email.", one code field that fills from the email on iOS/Android),
      Add another account (the "Still signed in as" strip), profile setup
      (Continue stays in a bar at the foot), the avatar sheet in the TopBar,
      the lock screen, `/unavailable`, a suspended test account (`/error?reason=suspended`)
      and an under-21 account.
- [ ] **Tag**: `v0.5.0` now points at the E.7 commit (moved from E.6; it
      was never pushed). Push it when happy: `git push origin main --tags`.

### Decide

- [ ] **Setup progress bar.** The Setup board shows step 1 of 2, but setup
      has one step (it goes straight to the app), so the bar is left out. Say
      what step 2 should be (pick communities? set a PIN?) or drop it from the
      board.
- [ ] **Username length.** The Setup board's hint says 3–20 characters; the
      server allows 3–30 (existing names may be longer than 20). Kept 3–30.
- [ ] **Code lifetime.** The SignIn board says codes expire in 10 minutes;
      they last 1 hour (Supabase Auth setting, and the email says so). The
      page says 1 hour. Shorten both in Supabase if you want 10 minutes.
- [ ] **Account sheet links.** The Accounts board has one "Profile &
      settings" link; the sheet keeps E.5's separate "Your profile",
      "Settings", "Help" and "Lock Ostracon" rows, now styled as the board's
      plain text links.

## Phase E.6: admin restyle, push accounts, sign out everywhere, v0.5.0 (2026-12-09)

No migration. The SignIn, Setup, Accounts and System boards still aren't in
`docs/design/screens/` (nor in `ostracon-design.zip`), so the E.5 screens
were **not** compared against them. Drop the boards in and ask for that pass.

### Do

- [ ] **Deploy**, then hard-refresh once: the service worker cache name
      changed (`ostracon-v2`), so the new tap handling installs.
- [ ] **Pushes with two accounts** (A and B on one browser, push turned on for
      both in Settings → Notifications on each account):
  - [ ] Have C reply to A while B is active: the push reads
        "@a · C replied to you". Tapping it switches to A, then opens the post.
  - [ ] Sign out of B (avatar → "Sign out of @b"): the next push to A has no
        "@a ·" prefix.
  - [ ] Turning push off on one account leaves the other getting pushes.
- [ ] **Sign out everywhere** (Settings → Security → Sessions): confirm step;
      afterwards the same account on another browser/phone is signed out on
      its next request, and gets no more pushes. Other accounts on the browser
      you used stay signed in.
- [ ] **Admin on a phone**: the section pills stick under the top bar; the
      queue shows amber at 12h and coral-ink (urgent) at 20h; on an item the
      actions bar sits above the bottom nav and every button is a thumb tap.
      On a 1280px+ screen the admin sections become a rail beside the page.
- [ ] **Both themes**: walk the admin pages, `/admin/design` (now shows the
      pill tones and the four timer states) and a few older screens
      (communities settings, story editor, support, 2FA setup) in day and night.
- [ ] **Reduce motion** (OS setting): presses fade instead of scaling; pulsing
      skeletons hold still; spinners turn slowly.
- [ ] **Tag**: `v0.5.0` is a local tag. Push it when happy:
      `git push origin main --tags`.

### Decide

- [ ] Filter tabs in the admin (queue, subscribers, age warnings) now use the
      shared filter chips, which *replace* the history entry instead of adding
      one (same as Notifications and Search). Say if you want back-button
      history for them.

## Phase E.5: Landing, sign-in, multiple accounts, setup and system pages (2026-12-08)

Migration **012_account_devices.sql** (device linking, staff only). The
SignIn, Setup, Accounts and System boards weren't in `docs/design/screens/`
(DESIGN.md lists them as "being designed"), so those screens follow the
design system, Landing.dc.html and Desktop.dc.html. Check them against the
boards when they land.

### Do

- [ ] **Set `ACCOUNT_VAULT_SECRET`** in production (and preview): 32+ random
      characters, e.g. `openssl rand -base64 48`. It seals the other accounts'
      sessions (httpOnly cookie) and keys the device hashes. Without it,
      production runs with one account per browser and records no devices.
      Changing it later signs people out of their *other* accounts only.
- [ ] **Run the migration** in Supabase Studio: `supabase/migrations/012_account_devices.sql`
      (one transaction, safe to run twice). Then deploy.
- [ ] **Regenerate `database.types.ts`** (new table and two functions). Your
      uncommitted `database.types.ts` was left alone and isn't in my commit.
- [ ] **Landing** (signed out, `/`): hero, How it works, Safety, Ostracon+
      (A$2.49 / A$24.99, "Coming soon"), App Store / Google Play placeholders,
      footer. `/robots.txt` allows only `/`, `/info`, `/support`, the Terms and
      Privacy; `/sitemap.xml` lists just those. Everything else is `noindex`.
- [ ] **Sign in** (`/auth`): email + Turnstile → the email has the 6-digit code
      *and* the sign-in link. Six boxes (paste works, the last digit submits),
      "Resend code" after 30s, "Use a different email". Try an expired link:
      a plain message on `/auth`.
- [ ] **Multiple accounts** (accounts A, B, C):
  - [ ] Signed in as A: avatar → "Add another account" → sign in as B. A stays
        signed in; you land on B's feed.
  - [ ] Desktop rail bottom and phone TopBar avatar (a sheet): both accounts,
        the current one ticked, the other with its unread count (send B a
        message from C while you're on A).
  - [ ] Switch: the page reloads on the home feed, and the composer chip,
        reply box ("Reply as @b") and message box ("Message as @b") all show B.
        Open a second tab first: it reloads to B too.
  - [ ] DevTools → Application → Cookies: `ost_accounts` and `ost_device` are
        HttpOnly; `document.cookie` in the console doesn't show them.
  - [ ] "Sign out of @b": only B goes; A takes over. Sign out of the last one:
        the landing page.
  - [ ] Add accounts until five: "Add another account" turns into "5 accounts
        is the most". Settings → Signed-in accounts lists them all and has
        "Sign out of all accounts".
  - [ ] An account with a PIN: lock it, switch away and back: the lock screen.
- [ ] **Admin → a user**: "Accounts on this device" lists A, B and C for each
      other (after they've signed in on one browser).
- [ ] **Setup** (a brand-new email): live username check (taken, reserved,
      available), display name, date of birth (private), bio, and one tick for
      "21 or older + Terms and Privacy". Under 21 → the under-21 page with
      Kids Helpline 1800 55 1800.
- [ ] **System pages**: `/locked` (keypad; keyboard digits work; 5 wrong tries
      stays locked; "Sign out of this account"), `/unavailable`, a suspension
      from the admin queue (pick a rule and write a note: both show on the
      suspended page with the end time, Appeal, Support, Sign out), a 404
      (`/nope`).

### Decide

- [ ] **Suspension notes are now shown to the person.** The suspend panel
      says so ("they see it on the suspension page"). Older suspensions' notes
      were written as audit-log notes and will show too. Say if you'd rather
      keep the note staff-only and show just the rule.
- [ ] **Push notifications follow the browser, not the active account**: if A
      and B both turned on push on this browser, both keep getting pushes.
      Fine by me for now (it's how the unread counts behave); say if pushes
      should stop for accounts that aren't active.
- [ ] **Setup and the lock screen moved out of the app shell**
      (`src/app/(standalone)/`): no rail or bottom nav there, so the lock screen
      never shows account names or the switcher.

### Fixed along the way (FYI)

- `/api/check-username` was public and cached publicly; it now needs a
  signed-in user, doesn't cache, checks reserved names, and matches case-
  insensitively (setup does too).
- Setup's date of birth came from `toISOString()` (could be a day off by time
  zone, and it can't be changed later); it's now the date field's own value.
- The account menu's sign-out used Supabase's default global scope (signed you
  out on every device); it now signs out this browser only.

## Phase E.4: Messages, notifications, search and settings (2026-12-08)

No migration. Deploy as usual.

### Do

- [ ] **Messages** (accounts A and B, B doesn't follow A):
  - [ ] Phone width: `/messages` shows Chats and Requests. A messages B; B's
        Requests tab shows "Requests · 1" and a card with Accept, Decline and
        the flag menu (Report this message, Report @a, Block @a). Accept opens
        the conversation; Decline asks first.
  - [ ] Invite B to a group of 3+: the card reads "Group invite from @a ·
        N people" and shows no messages until B accepts.
  - [ ] In a chat: theirs on sheet, yours on coral-tint. "+" offers GIF,
        Photo and Voice message (needs `NEXT_PUBLIC_GIPHY_API_KEY` for GIFs).
        The box shows your avatar and "Message as @you".
  - [ ] Hover (or long-press on a phone) a message, open "…": react Heard /
        Hug / Same / Strength (icons, no emoji); pills show counts; tap a pill
        to undo. Report someone else's message; delete one of yours.
  - [ ] Old emoji reactions from before this change show as the nearest
        icon (heart → Hug, thumbs up → Heard).
  - [ ] Send a self-harm phrase: the crisis panel (coral-tint card) shows
        above the box. Send a threat or slur: it isn't sent, the text stays,
        and the explanation shows above the box.
  - [ ] Desktop (1024px+): list left, conversation right, the open chat
        highlighted; at 1280px+ the side column steps aside for the panes.
        Unread dots clear when you open a chat.
- [ ] **Notifications**: have three accounts react Heard to one of A's posts.
      A sees one row, "X and 2 others reacted Heard to your post", unread
      (coral icon, dot). Filters: Replies & mentions (comments, replies,
      mentions), Stories (activity on story chapters and threads). Tapping
      a row opens it (a reply jumps to the comment) and marks it read; Mark
      all read clears them.
- [ ] **Search** (`/search`): chips All, People, Posts,
      Stories, Communities, Tags. All shows up to 3 of each with "See all".
      Matched words are highlighted. Check: a muted or blocked person (and
      their posts and stories) doesn't appear; a post with a tag you've set to
      Hide doesn't; NSFW posts, stories, communities and adult tags only appear
      with Show NSFW on. A post with a CW shows its chips, not its text. A tag
      opens Posts for that tag.
- [ ] **Settings**: help card first (opens the crisis lines), Appearance,
      Privacy & content (who can message me, Show NSFW (needs your date of
      birth), Blur NSFW, Open CWs automatically, private profile, tags,
      people), Account (Display name & profile, Notifications, Security · 2FA
      & PIN lock, Ostracon+, Your stats, Signed-in accounts placeholder),
      Your data (download, delete). Switches save as you flip them ("Saved"
      under the section); reload to confirm. Unblock and unmute someone from
      Blocked & muted people. Set and remove a PIN under Security.

### Decide

- [ ] **Notification rows no longer have mark-read and delete buttons.**
      Opening a row marks it (or its group) read, and Mark all read clears
      everything. Say if you want swipe-to-delete or a "…" menu back.
- [ ] **Chats and Other are one list now** (the board has Chats and Requests
      only). Accepted chats with people you don't follow sit with the rest.

### Found, not fixed

- The "Show my reading stats to me" switch on the board has no setting
  behind it; the row links to your stats page instead.
- Ostracon+ shows "A$2.49/month" from DESIGN.md, not from the
  `subscription_packages` table.

## Phase E.3: Profiles, followers, Connect and communities (2026-12-08)

### Do

- [ ] **Run the migration, then deploy right after.** In Supabase Studio's SQL
      editor, paste and run `supabase/migrations/011_profiles_communities.sql`
      (after 010). One transaction, safe to run twice. The new app selects
      `profiles.display_name`, `fragments.word_count` and
      `communities.category`, so feeds and profiles fail until it has run; the
      old app keeps working with it in place.
- [ ] **Regenerate `database.types.ts`** for 011 (`profiles.display_name`,
      `fragments.word_count`, `communities.category`, the `community_reports`
      table, `html_word_count()`, the `reply` notification type). Your
      uncommitted `database.types.ts` changes were left out of my commit.
- [ ] **Test** (accounts A and B):
  - [ ] Settings → Profile: set a display name ("Ada L."), save. Your profile
        and posts show "Ada L. · @handle"; clear it and they show the handle.
        41 characters is refused, and so is a name the keyword check flags.
        New sign-ups can set one in profile setup.
  - [ ] Post anonymously as A: no display name anywhere on it or on A's
        "Anonymous · author" comments.
  - [ ] B's profile as A: cover (if set), avatar, name, handle, bio, counts.
        Follow → "Following" and the count goes up; B now sees "Follows you"
        on A and a "Follow back" button. "…" → Mute / Unmute, Block (asks,
        then leaves the profile), Report. Message opens a conversation.
  - [ ] Tabs: Posts, Stories, Communities; on your own profile also Reacted
        and Drafts, plus Edit profile, Settings, analytics and Saved links.
  - [ ] Tap "N followers" / "N following": search filters by handle, name or
        bio; Follow / Following buttons work inline.
  - [ ] Connect: chips Yours, Venting, Stories, Small wins, New; search;
        each row has the avatar, description, "N members · Open to join" or
        "Approval needed", and Join / Request / Joined / Requested. Joined →
        asks, then leaves. Set a community's category in its Settings to see
        it under that chip (existing communities have none until you do).
  - [ ] A community: banner, avatar, Join, the Posts tab's "Post to
        [name]…" box shows your avatar and "Posting as @handle" and opens the
        composer with the community picked. Rules and About (owner,
        moderators, Report this community; the report shows in /admin/reports
        as "Community reported").
  - [ ] Comments: Reply under a comment opens the box with "Replying to
        @handle" (× cancels). The reply sits indented under it. The comment's
        author gets "replied to your comment" (and a push); the post's author
        gets the usual comment notification unless it was their comment.
        Replies have no Reply button (one level).
  - [ ] Anonymous post by A; B comments; A replies as "Anonymous · author":
        B's notification says Anonymous · author. B replies to A's anonymous
        comment: A gets it.
  - [ ] A story's contents page shows "N followers" (changes when you follow)
        and "N min read" by each chapter (older chapters were counted by the
        migration).
- [ ] **Decide:** the profile photo carousel isn't in the new design, so it's
      gone from profiles (photos already uploaded stay in `profile_photos`).
      Say if you want it back somewhere.
- [ ] **Native apps:** `docs/api.md` → Comments → Replies (`parentId`), Reports
      (`type: "community"`), Profiles and communities, and the story
      `followerCount` / chapter `wordCount` and `minutesToRead`.

## Phase D.4: Reaction sets, v0.4.0 (2026-12-08)

### Do

- [ ] **Run the migration, then deploy.** In Supabase Studio's SQL editor,
      paste and run `supabase/migrations/010_reactions.sql` (after 009). One
      transaction, safe to run twice. The new app needs it (it calls
      `set_fragment_reaction()` and `fragment_reaction_summaries()`); the old
      app keeps working after it except for liking posts (new rows need a
      reaction key), so run it right before the deploy. Every existing post
      like becomes the heart of the post's set: Hug, Loved it or Into it.
- [ ] **Regenerate `database.types.ts`** for 010 (new `fragment_reactions`
      columns `reaction_key`, `reaction_set`; `notifications.reaction_key`;
      functions `reaction_set_for`, `is_reaction_key`, `set_fragment_reaction`,
      `fragment_reaction_summaries`). Your uncommitted `database.types.ts`
      changes were left out of my commit.
- [ ] **Push the tag when you're ready:** `git push origin main v0.4.0`
      (the `v0.4.0` tag is local only).
- [ ] **Test** (two accounts, A posts, B reacts):
  - [ ] A Vent post shows Heard, Hug, Same, Strength; a thread or chapter
        shows Loved it, Gripping, Beautiful, More please; an NSFW post shows
        Hot, Into it, Wow, Encore. Each has a count.
  - [ ] As B: tap Hug (highlights, count 1), tap Same (switches), tap Same
        again (removed). Reload and check it stuck.
  - [ ] A gets "B reacted Hug to your post" in Notifications with the heart
        icon, and a push saying the same. Switching to Same changes the
        notification to "reacted Same"; no second push.
  - [ ] On an anonymous post the real author still gets it.
  - [ ] Flag a reacted Vent post NSFW: the After dark set shows with zero
        counts. Unflag it: the old reactions are back.
  - [ ] Reactions off on a post: can't react, can remove your own.
  - [ ] Settings → Push: the new "Reactions to my posts" switch stops them.
  - [ ] Comments still have a single like.
- [ ] **Native apps:** `docs/api.md` → Reactions (`GET`/`PUT`/`DELETE
      /api/posts/:id/reaction`). Feed posts now carry `reactions` instead
      of `likeCount`/`viewerLiked`.

### Decide

- [ ] **Old likes became the heart of each set** (Hug / Loved it / Into
      it). Say if you'd rather drop them and start counts from zero.
- [ ] **Switching notifies again** (the notification is replaced, so the
      author sees the latest one), but only the first reaction pushes.
- [ ] **The profile "Likes" tab** now lists posts you've reacted to, with
      any reaction. Say if it should be renamed "Reactions".

## Phase D.3: Stories (2026-12-08)

### Do

- [ ] **Deploy, then run the migration.** In Supabase Studio's SQL editor,
      paste and run `supabase/migrations/009_stories.sql` (after 008). One
      transaction, safe to run twice. The new app needs it: post saves set
      `post_type`, which doesn't exist before 009. Every existing series
      becomes a story (title from its newest post), its posts become chapters
      in part order, and its followers follow the story.
- [ ] **Regenerate `database.types.ts`** for 009 (new tables `stories`,
      `story_follows`, `story_chapter_reads`, `story_progress`; new
      `fragments` columns `post_type`, `story_id`, `chapter_position`). Your
      uncommitted `database.types.ts` changes were left out of my commit.
- [ ] **Test** (two accounts, A writes, B reads):
  - [ ] Write screen: the Vent / Thread / Story switch. Vent is a normal post
        (anonymous allowed). Thread needs a thread name and hides
        "anonymous". Story with no stories shows "New story".
  - [ ] Profile → Stories → New story: title, blurb (counter stops at 300),
        cover (a normal image passes; a nude one is refused with "can't be
        used as a cover"), status, NSFW, content warning, community. Create →
        you land on Write in Story mode for chapter 1.
  - [ ] Post chapter 1, save chapter 2 as a draft, schedule chapter 3 a few
        minutes ahead. `/story/<id>` as A shows all three (Draft /
        Scheduled); as B only chapter 1, until the scheduled one goes live.
  - [ ] As B: Follow story, Start reading. Scroll halfway, leave, come back
        to the contents page: "Continue: chapter 1", and it opens where you
        stopped. Read to the end: the chapter gets a tick and the total
        reads go up by one (A's own reading never counts).
  - [ ] Reader: previous/next, "1 of 2", the progress bar, the end of the
        last chapter says "You're up to date" (or "The end" when Complete).
  - [ ] When chapter 3 goes live, B gets "New chapter: <story>" and it
        opens in the reader.
  - [ ] Edit story → Chapters: drag one, and use the arrows; the order and
        numbers change on the contents page. Edit a chapter from there.
  - [ ] Turn NSFW on for the story: every chapter is NSFW (B without the
        opt-in sees "This story is marked NSFW"). Add a content warning: it
        shows on every chapter in the feed and in the reader.
  - [ ] Delete the story (Edit story → Delete story): its chapters go too.
  - [ ] Open an old series (now a story) and check the chapter order and
        that former followers follow it.
- [ ] **Native apps:** stories, chapters, follows and reading progress are in
      `docs/api.md` → Stories.

### Decide

- [ ] **Old series became stories, all of them.** If some were really
      vent threads, the author can't turn a story back into a thread yet
      (they'd delete the story and repost). Say if you want an admin tool or
      a "convert to thread" button.
- [ ] **Story NSFW, warning and community are copied onto every chapter**
      and chapters don't get their own (the Write screen hides those
      toggles in Story mode). A chapter whose own text trips the NSFW
      keyword check stays NSFW. Carried-over series kept each part's own
      flags; saving the story once applies the story's to all of them.
- [ ] **"Total reads"** = first reads of each chapter by someone other than
      the author (a chapter counts as read at 90% scrolled). Say if you'd
      rather count readers.
- [ ] **Chapters still appear in Following/Discover** like any post, with a
      "Chapter n of N · <story>" box on the post page linking to the reader.
- [ ] **Covers are open to everyone** until Phase F
      (`storyCoversAllowed()` in `src/lib/server/stories.ts`).

### Fixed along the way (FYI)

- Editing a post into a different community didn't check membership or
  bans (only new posts did). It does now, when the community changes.
- New-chapter pushes for NSFW chapters now go only to followers who have
  opted in to NSFW.

## Phase C.4 (prompt 4): admin dashboard and write lockdown (2026-12-08)

### Do

- [ ] **Deploy the app first, then run the migration straight after.** The
      new app writes through the server (service role), so it works on the
      old database: members are unaffected, but the admin queue, stats and
      staff actions don't work until 006 is in (and the proxy logs
      `[proxy] activity record failed`). Then, in Supabase Studio's SQL
      editor, paste and run `supabase/migrations/006_admin_lockdown.sql`
      (after 005). One transaction, safe to run twice. **Don't run 006
      before deploying**: the old app writes posts, comments, messages and
      reports directly, which 006 refuses.
- [ ] **Coolify Scheduled Tasks** (new):

      | Task | Schedule | Command |
      | --- | --- | --- |
      | Lift ended suspensions | `*/15 * * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/lift-suspensions` |
      | Moderation summary email | `0 8 * * *` (8am) | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/moderation-summary` |

      Coolify runs these in the container's timezone; set the hour to suit.
      They return `{"lifted":N}` and `{"overdue":N,"sent":true|false}`.
- [ ] **Resend** must be working for the alert emails (`RESEND_API_KEY`,
      verified `RESEND_FROM_EMAIL`). Without it they're logged as
      `[alerts] RESEND_API_KEY not set` and only the push goes out.
- [ ] **Regenerate `database.types.ts`** for 006. Your uncommitted
      `database.types.ts` / `supatypes` changes and `docs/design/` were left
      out of my commit again.
- [ ] **Test on a phone** (one staff account, two members):
  - [ ] As a member: post, edit, comment, edit a comment, send a DM, delete
        a DM. All work as before. Comment on a post with comments closed:
        refused.
  - [ ] Report a post (flag form and the quick flag icon), a comment (flag
        icon on a comment: this page didn't exist before), a user, a DM and
        a profile photo. Each shows up in `/admin/reports`.
  - [ ] Report something as "I'm worried about this person": top of the
        queue with a red border, a staff push, **and an email to
        support@ostracon.app** (once, however many reports).
  - [ ] Queue timers: grey under 12h, amber from 12h, red from 20h. In SQL
        you can age a test report: `update fragment_flags set created_at =
        now() - interval '21 hours' where id = '...';`.
  - [ ] Open an item: content, thread or conversation around it, reporter,
        the user's history. Try each action: Resolve, Remove post/comment/
        message, Warn (needs a reason), Suspend → 24 hours, Ban, Remove
        image. Each takes you back to the queue and appears in
        `/admin/audit`.
  - [ ] Suspend a test account for 24 hours: `/error` says when it ends. In
        SQL set `suspended_until` to the past: they get straight back in,
        and the cron sets them active.
  - [ ] `/admin/users`: search by part of a username and by part of an
        email; open someone: warnings, reports against and made, Ostracon+,
        recent posts (Remove on each), actions.
  - [ ] `/admin/subscribers`: Active / Cancelled / Failed payment.
  - [ ] `/admin`: headline stats for today, 7 days, 30 days. Daily active
        users start counting from the deploy.
  - [ ] Moderation summary: run the cron command by hand with an item older
        than 20 hours: one email lists it; a second run the same day sends
        nothing.
- [ ] **Native apps:** use the JSON routes in `docs/api.md` with the user's
      access token; direct inserts will be refused.

### Decide

- [ ] **Warnings tell the user very little**: they get a "A moderator took
      action on your content" notification, not the reason. Say if you want
      the reason shown (e.g. a banner like the age warning).
- [ ] **Actions resolve the item.** Warn, suspend, ban and remove all close
      the item they were taken from (with the action as the note). Removing
      a post, comment or message also closes every other open report on it.
- [ ] **Moderators can't act on staff**; admins can act on anyone except
      themselves.
- [ ] **Daily active users** are counted per Brisbane day, at most once a
      day per browser (a cookie). "7 days" shows the average per day, with
      the number of different people in brackets.
- [ ] **Median time to resolve** covers report rows (posts, comments, DMs,
      users, images, keyword flags); repeat blocked-DM senders aren't in it.
- [ ] **Owners can still delete their own posts and comments directly**
      (only insert and update were locked). Say if you want deletes through
      the server too.

### Fixed along the way (FYI)

- The "Report comment" flag icon linked to `/comment/[id]/report`, which
  didn't exist. It does now (same reasons as posts; stored in
  `posts_moderation` with the comment id).
- The quick report icon (`report-button.tsx`) wrote straight to
  `posts_moderation`, `profiles_moderation` and `images_moderation` from the
  browser; profile reports there never reached `/admin/reports`. It now goes
  through the server, and profile reports become user reports.
- Comments could be posted on drafts, hidden posts and posts with comments
  closed (the insert policy only checked the author). Edited comments were
  never checked for harmful text. Both fixed.
- Resolving a post or user report deleted it, so there was no history or
  time-to-resolve. Reports now keep a status (`fragment_flags` and
  `user_reports` gained `status`, `resolved_at`, `resolved_by`,
  `admin_notes`).
- New posts with no community sent `community_id: ""`; they now send null.
- Removed the unused `moderation-dashboard.tsx` and `moderation-api.ts`
  (both wrote moderation tables from the browser).

## Phase C.4: crisis care, push and follow-ups (2026-12-08)

### Do

- [ ] **Run the migration.** In Supabase Studio's SQL editor, paste and run
      `supabase/migrations/005_crisis_push.sql` (after 004). One transaction,
      safe to run twice. It adds `purge_blocked_dm_text()`,
      `posts_moderation.comment_id`, `series_follows`, `push_outbox`,
      `push_delivery_state`, `claim_push_slot()` and `take_pending_pushes()`,
      and lets `blocked_dm_attempts.content` be empty.
- [ ] **Deploy the app after the migration.** If the app goes first, posts
      and comments still save, but self-harm flags, pushes and story follows
      fail (logged) until 005 is in.
- [ ] **VAPID keys** in production: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
      `VAPID_PRIVATE_KEY` and optionally `VAPID_EMAIL` (defaults to
      support@ostracon.app). Generate with `npx web-push generate-vapid-keys`.
      The public key is baked in at build time, so rebuild after setting it.
      Without them pushes are queued but never sent (logged once:
      `[push] VAPID keys not set`).
- [ ] **Coolify Scheduled Tasks** (app container; `CRON_SECRET` must be set
      in the app's environment). New ones marked **new**:

      | Task | Schedule | Command |
      | --- | --- | --- |
      | **new** Purge blocked DM text | `15 3 * * *` (daily) | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/purge-blocked-dms` |
      | **new** Push flush (batched pushes) | `* * * * *` (every minute) | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/push-flush` |
      | Publish scheduled (now also pushes new chapters) | `*/5 * * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/publish-scheduled` |
      | Age warnings expire (if not set up yet) | `0 3 * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/age-warnings-expire` |
      | Email digest (if not set up yet) | `0 9 * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/email-digest` |

      If the image has no `curl`, use
      `wget -qO- --header="Authorization: Bearer $CRON_SECRET" http://localhost:3000/...`,
      or run the task from another container against the public URL. Each
      returns JSON (`{"purged":N}`, `{"users":N,"pushed":N,"dropped":N}`); a
      401 means the secret doesn't match.
- [ ] **Regenerate `database.types.ts`** for 005. Your uncommitted
      `database.types.ts` / `supatypes` changes were left out of my commit
      again.
- [ ] **Test on a phone** (two accounts, push enabled in Settings on the
      receiving one):
  - [ ] Post "some days I want to die": it publishes, you land on the post
        with the crisis panel; `/admin/reports` shows "Self-harm language in
        a post · top priority" at the top; staff get a push. Same for a
        comment (the comment's text is shown in the report).
  - [ ] Report a post with "I'm worried about this person": no text needed,
        the reporter sees the crisis panel, the report is at the top of
        `/admin/reports`, staff get a push.
  - [ ] Menu → "Need help now?" and Settings → Support → "Need help now?"
        open the panel (13 11 14, 000, findahelpline.com).
  - [ ] Send 10 DMs in a few seconds: one push at once, the rest arrive as
        one "(9 new)" push within about a minute. Mute the conversation: no
        pushes. Turn off "Messages" in Settings: no pushes.
  - [ ] A new follower, a comment on your post, and a message request each
        push. Follow a story (button on the series page and the series box
        on a chapter), post a new chapter from the author: followers get
        "New chapter: ...". Schedule one: pushed when it goes live.
  - [ ] Suspend a test account (`/admin/users`): it lands on "Your account
        is suspended" with Appeal / Contact support / Sign out; `/appeal`
        and `/support` open, `/explore` and `/settings` don't. Same for
        banned.
  - [ ] Old posts with inline styles render without them (check a post
        that had `style="..."` in its HTML).

### Decide

- [ ] **Push text is deliberately bland**: no message text or post content
      on the lock screen, only usernames, story titles and post titles. Say
      if you want message previews.
- [ ] **Drafts with self-harm language** show the author the crisis panel
      but aren't queued for staff (staff can't open drafts). They're queued
      when published.
- [ ] **Account suspensions that didn't come from a report** (e.g. the
      age-warning auto-suspend) have nothing to appeal on `/appeal`; the page
      sends those users to the contact form. Say if you want an "appeal my
      suspension" form there instead.
- [ ] **Batching gap** is 60 seconds per user (`PUSH_GAP_SECONDS` in
      `src/lib/push/push-policy.ts`). Top-priority staff pushes have their own
      60-second slot so they're never held behind ordinary ones.

### Fixed along the way (FYI)

- `/api/push/send` read push tokens with the caller's (absent) session, so it
  could never find any, and accepted `Bearer undefined` when `CRON_SECRET`
  was unset. It now queues through the same pipeline and refuses without a
  secret. `publish-scheduled` and `email-digest` had the same `Bearer undefined` hole.
- `flagFragment` accepted any reason string and any length of detail; it now
  takes only the listed reasons (`src/lib/reports.ts`).
- Post and comment HTML was only cleaned on render; it is now cleaned on
  save too, and class names are limited to the editor's own (Tailwind
  classes like `fixed inset-0` could cover the page just like `style`).

### Found, not fixed

- `posts_moderation` still has the old "Anyone can report posts" INSERT
  policy, so a user could write a row with `risk_level = 'critical'` straight
  to the database and land it at the top of `/admin/reports` (no push: pushes
  only come from app code). Worth narrowing to `reported_by = auth.uid()` and
  non-critical once the app's own auto-flags use the service role.
- Comments and posts can still be inserted straight through the API,
  skipping the server actions (so no crisis check or save-time cleaning for
  those); rendering still cleans them.
- The comment composer in `post-comments.tsx` (`handleSubmitComment`) is dead
  code that would insert directly; the live composer uses `addComment`.

## Phase C.3: support, terms and hardening (2026-12-08)

### Do

- [ ] **Run the migration.** In Supabase Studio's SQL editor, paste and run
      `supabase/migrations/004_terms_acceptance.sql` (after 003). One
      transaction, safe to run twice. It adds `terms_acceptances`,
      `blocked_dm_attempts`, `accept_terms()`, `get_repeat_blocked_dm_senders()`,
      `review_blocked_dms()`, `remove_flagged_image()`, `can_react_to_message()`
      and tightens the `message_reactions` policies.
- [ ] **Deploy the app after the migration.** Then every existing user is sent
      to `/accept-terms` on their next visit (new users tick the box at profile
      setup). If the app goes out first, the terms check fails open (logged as
      `[proxy] terms acceptance check failed`), but blocked DMs aren't logged
      and Remove image / reactions fail until 004 is in.
- [ ] **Turnstile keys in production**: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and
      `TURNSTILE_SECRET_KEY`. Production now refuses sign-in, signup and the
      contact form without a token, and refuses everything if the secret is
      missing (fail closed). Check `/auth` and `/support` show the widget
      after deploying.
- [ ] **Resend**: `RESEND_API_KEY` set and the `RESEND_FROM_EMAIL` domain
      verified. Contact messages go to `support@ostracon.app` with Reply-To
      set to the sender, so replying from Chatwoot reaches them. Check that
      inbox is connected to Chatwoot.
- [ ] **R2 key can delete.** "Remove image" deletes from R2 with
      `R2_ACCESS_KEY_ID`; make sure that token has Object Write/Delete on
      `ostracon-images` and `ostracon-avatars`.
- [ ] **Review the legal text.** Search for `TODO-RICHARD` in
      `src/app/(policies)/`: the operating entity/ABN, DMCA wording, section 10
      (disclaimers, which the Australian Consumer Law limits), dispute
      resolution, a notice address, and the APP 1.4 items in the Privacy
      Policy. I wrote section 12 (Queensland law, non-exclusive jurisdiction,
      an Australian Consumer Law carve-out, "contact us first") and section 13
      (support@ostracon.app); have both checked.
- [ ] **When you change the Terms or Privacy Policy materially**, bump
      `TERMS_VERSION` / `PRIVACY_VERSION` and the "last updated" dates in
      `src/lib/legal.ts`. Everyone is asked to accept again.
- [ ] **Regenerate `database.types.ts`** for the new tables and functions.
      Your uncommitted `database.types.ts` / `supatypes` changes were left
      out of my commit again.
- [ ] **Test on a phone**:
  - [ ] Existing account: sign in, land on "We've updated our terms", tick,
        continue to where you were going. A row appears in
        `terms_acceptances`.
  - [ ] New account: profile setup won't submit until the box is ticked.
  - [ ] Send three blocked DMs ("I'll kill you", a slur) within a day:
        `/admin` counts a repeat blocked sender, `/admin/reports` shows them
        with each message's text; Resolve clears them.
  - [ ] On an image flag, "Remove image": the image 404s, the avatar/photo is
        gone from the profile, and `/admin/audit` has an `image.remove` row.
  - [ ] Contact form on `/support`: you get "Message sent", and the email
        arrives in Chatwoot. Send a fourth within 10 minutes: refused.
  - [ ] The age-warning banner's "Contact support" opens `/support` with
        "Age Verification" chosen. The menu's Help goes to `/support`.

### Decide

- [x] *(Done in C.4: text deleted after 90 days.)* **How long to keep blocked DM text.** `blocked_dm_attempts` keeps it
      until the sender's account is deleted. Say if you want it purged after,
      say, 90 days.
- [x] *(Done in C.4: suspended and banned users reach /appeal and /support.)* **Suspended users and appeals.** `/appeal` is now a protected route, so
      a suspended user is sent to `/error?reason=suspended` like everywhere
      else and can't open an appeal page. The support FAQ tells them to use
      the contact form. Say if suspended users should reach `/appeal`.
- [ ] **Remove image keeps the flag rows** (closed as `rejected`, with your
      note) and logs what it cleared in `moderation_audit_log`; it deletes the
      file and every record that uses it (avatar, cover, profile photo,
      community image; a DM attachment becomes a deleted message). Say if you
      also want the flag rows deleted.

### Fixed along the way (FYI)

- "Resend link" on `/auth` reused the spent Turnstile token, so it would
  always have failed once Turnstile is enforced. The widget now re-arms after
  each request.
- The menu's Help linked to `/help`, which doesn't exist. It goes to
  `/support`, and `/help` redirects there.
- Plain dompurify did nothing on the server (no DOM), so server-rendered
  post HTML was unsanitised until hydration. `isomorphic-dompurify` (3.19,
  same dompurify 3.5.1; 4.x needs Node 22.22+) fixes that.

### Found, not fixed

- `verifyOTP` (typed six-digit code sign-in) has no Turnstile check. The UI
  doesn't use it (sign-in is by link), and it is rate limited per email.
  Worth removing if you don't plan to offer codes.
- *(Fixed in C.4.)* Post HTML allows the `style` attribute, so a post can restyle itself
  (e.g. cover the page). Small; consider dropping `style` from
  `POST_HTML_ALLOWED_ATTR` in `src/utils/sanitize-html.ts`.
- The minimum age was already 21 everywhere in code and the database; only
  the ToS text now uses `MIN_AGE`. `docs/OSTRACON-OVERVIEW.md` still
  describes the old 16+ findings (it's a snapshot).

## Phase C.2: group invites, DM tiers, image flags (2026-12-08)

### Do

- [ ] **Run the migration.** In Supabase Studio's SQL editor, paste and run
      `supabase/migrations/003_group_requests.sql` (after 002). One
      transaction, safe to run twice. Don't re-run 002 after it. Note the two
      NOTICEs: `N existing group member(s) moved to pending invites` (members
      who don't follow the creator and never posted will find the group under
      Requests) and `N group conversation(s) set to accepted`.
- [ ] **Deploy the app after the migration.** The new code calls
      `message_permission()` and `get_my_group_requests()`. Until it's deployed,
      the old app still works but doesn't list group invites, so pending
      members won't see their invites (they can't see the group either).
- [ ] **Review the word lists** in `src/lib/messages/dm-safety-terms.ts`
      (slurs, threats, self-harm, the block explanations and the crisis
      resources). They're a starter set. Left out on purpose, add them if you
      want: reclaimed or ambiguous terms (queer, dyke, "shemale"), "nigga",
      "fag" (cigarette in AU/UK), ableist words, plain "suicide" (too many news
      and film mentions) and "kms" (mostly joking; would flood /admin).
- [ ] **Regenerate `database.types.ts`** for `conversation_participants.status`
      and the new functions. Your uncommitted changes there were left alone.
- [ ] **Test on a phone**:
  - [ ] Make a group with someone who follows you and someone who doesn't
        (their setting must be "everyone"). The follower sees it at once; the
        other sees a "Group invite" under Requests with no messages, and
        opening the group's link shows the invite too.
  - [ ] Accept it: the full history appears. Decline another: you leave the group.
  - [ ] Try to add someone set to "nobody" or "followers" who doesn't follow
        you: the error names them.
  - [ ] Send "I'll kill you": not sent, explanation shown, text kept.
  - [ ] Send "I want to die": delivered; a crisis panel (Lifeline 13 11 14,
        findahelpline.com, 000) appears above the input; `/admin/reports`
        shows it at the top with a red border; `/admin` shows "1 self-harm ·
        top priority".
  - [ ] Upload an avatar/cover/photo Sightengine flags: it appears in
        `/admin/reports` (blurred thumbnail) and Resolve marks it reviewed.

### Decide

- [x] *(Done in C.3: every blocked DM is logged.)* **Blocked messages aren't logged**, except ones that also contain
      self-harm language (those reach /admin as "not stored"). Say if you want
      every blocked threat or slur logged too, e.g. to spot repeat offenders.
- [x] *(Done in C.3: "Remove image".)* **Resolve on an image flag keeps the image** (status `approved`).
      There's no "remove image" button yet.

### Fixed along the way (FYI)

- A user could change `conversation_id` on their own participant row and so
  join any conversation whose id they knew. 003 makes that row read-only
  except `last_read_at` and accepting an invite.
- `images_moderation` did have a user INSERT policy, but it let anyone write
  any row (another uploader, status `approved`, made-up Sightengine data).
  Users can now only file a pending report in their own name; automatic flags
  come from the server. And /admin never showed image flags at all (the old
  moderation dashboard isn't mounted); `/admin/reports` now does.
- Reporting someone's photo always failed (`uploaded_by: ""` isn't a uuid).
- `createConversation`'s cleanup after a failed participant insert did
  nothing (no DELETE policy), leaving an empty conversation behind.
- `/api/moderation/check-image` accepted any URL; it now takes only your own
  avatar/cover/photo uploads and is rate limited.

### Found, not fixed

- *(Fixed in C.3.)* `message_reactions` INSERT only checks `user_id = auth.uid()`, so anyone
  who knows a message id can react to it. Small; worth a follow-up.

## Phase C.1: DM safety (2026-12-08)

### Do

- [ ] **Run the migration.** In Supabase Studio's SQL editor, paste and run
      `supabase/migrations/002_dm_safety.sql` (after `001_remove_post_themes.sql`).
      It runs as one transaction and is safe to run twice. Look for the NOTICE
      `002_dm_safety: N group conversation(s) with fewer than 3 participants moved back to requests`:
      N existing 2-person "groups" will show up in the recipient's Requests tray.
- [ ] **Deploy the app after the migration.** The new code needs the
      `message_reports` table and `report_message()` function. The migration on
      its own doesn't break the current app.
- [ ] **Check that the Sightengine keys are set in production**
      (`SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET`). DM image uploads now
      fail closed: without keys, or when Sightengine is down, production refuses
      DM images ("We couldn't check this image right now"). Avatars still fail
      open, as before.
- [ ] **Check that `SUPABASE_SERVICE_ROLE_KEY` is set in the app's environment.**
      Auto-flagged DMs and the DM image moderation log are written with the
      service role. If the key is missing, messages still send but those queue
      rows are skipped (and logged as errors).
- [ ] **Regenerate `database.types.ts`** after the migration, so it includes
      `message_reports`. Your uncommitted `database.types.ts` / `supatypes`
      changes were left as they were and are not in my commit.
- [ ] **Test on a phone**:
  - [ ] Long-press a message from someone else, then Report. Or tap the ⋮ next
        to the bubble.
  - [ ] Submit a report and check it appears in `/admin/reports` with the
        message text, the conversation id, the sender and the reporter. Resolve it.
  - [ ] Send a DM image that Sightengine should block. You should get an error
        toast, and no new object under `ostracon-images/messages/` in R2.
  - [ ] Start a "group" with just one other person. It should open as a normal
        1:1 (or reuse the existing one) and respect their message settings.
  - [ ] Decline a message request. It should now actually disappear (it didn't
        before; see "Fixed along the way" below).
  - [ ] Delete one of your own messages. It should now stay deleted after a
        reload (same reason).

### Decide

- [x] *(Done in C.2: per-person group invites.)* **Groups of 3+ still skip the Requests tray and the recipient's
      "allow messages" setting.** That's what you asked for, but anyone can make
      a third account to get a group past the request rules. Options: send
      groups to the Requests tray unless every member follows the creator, or
      apply `allow_messages = none` to group invites too.
- [ ] **Harmful DMs are sent and then flagged, not blocked.** This matches how
      posts and comments work (the text moderation only flags). Flagged DMs land
      in `/admin/reports` as "DM auto-flag". Say if you want DMs held back instead.

### Fixed along the way (FYI)

- Declining a message request and deleting your own message both silently did
  nothing: `conversations` had no DELETE policy and `messages` had no UPDATE
  policy. Migration 002 adds narrow ones. Only the recipient can delete, and
  only while the conversation is still a request. Senders can only set
  `is_deleted`; they can't edit or undelete.
- `001_remove_post_themes.sql` failed on a second run, or on a fresh baseline:
  `DROP POLICY IF EXISTS ... ON post_themes` errors once the table is gone. I
  removed that line (`DROP TABLE` already drops the policy). If you've already
  run 001, there's nothing to do.

### Found, not fixed

- *(Fixed in C.2.)* `images_moderation` has no INSERT policy for users, so the flags that
  `/api/moderation/check-image` and `updateProfile` write with the user's
  session (avatars, covers, photos) are silently dropped. DM images use the
  service role, so they're logged. Worth a small follow-up.
