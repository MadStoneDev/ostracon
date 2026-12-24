# Richard's checklist

Things only you can do: database runs, secrets, devices, store accounts and
product decisions, for the website (`apps/web`) and the app (`apps/mobile`).
One list since F.15 (the web's and the app's checklists merged). Done items
are taken out, not ticked: delete a line when you've done it. New sections go
at the top of their part.

What was taken out when the lists were merged (2026-12-09): everything ticked
or struck through, the "Fixed along the way" notes, findings fixed in a later
phase, the tags already on GitHub (v0.4.0, v0.5.0), the app's work for E.7
(the app reads `removed_at` since F.11), and the steps already on GitHub
`main` (E.7, `f9c2d94`) whose migrations show up in the generated
`database.types.ts` (002–011, 013–018; regenerated in "Types after 18").

Taken out when Phase F closed (F.26, 2026-12-11), as done: the Coolify
change and the F.15 push (GitHub `main` is at F.22 and has the `v0.6.0`
tag), every web deploy up to F.22, migrations 012 and 018–022 and the type
regenerations after them (they're in the `database.types.ts` you generated
on 2026-12-11, now in `apps/web/`), the app's `.env`, and decisions later
phases settled (the profile photo carousel and the Reacted tab's name, the
F.24 board questions, editing posts in the app), plus two "found, not
fixed" notes fixed since (the `posts_moderation` insert policy went in 006;
the comment box's `handleSubmitComment` is the live one now).

Taken out after the F.26 push (2026-12-14), as done: migrations 023, 024
and 025 (run before the push), the types regeneration
(`apps/web/database.types.ts` has 023–025), the push of `main` and the
moved `v0.6.0` tag (both at `d90dbb9` on GitHub), and the web deploys for
F.23–F.26 that push started.

## First: the monorepo (F.15)

The website moved to `apps/web`, the app to `apps/mobile`, the rules and
types both use to `packages/shared`; `supabase/` and `docs/` stay at the
root. One `npm ci` at the root installs everything (npm workspaces).

### Do, in this order

- [ ] **After the deploy**: open the site, sign in, like a comment (F.14),
      and check a mobile-only commit later doesn't start a deploy.
- [ ] **Local copies**: in any other clone of `ostracon`, pull, delete the
      old `node_modules` and `.next`, run `npm ci` at the root, and move the
      web's `.env`, `.env.local` and `.supatypes.json` into `apps/web/`. The
      app's `.env` goes in `apps/mobile/`. `npm run dev:web` and
      `npm run start:mobile` work from the root.
- [ ] **The old `ostracon-app` folder** is now only history (its last commit
      moves everything into `apps/mobile`; it was never on GitHub). Keep it
      until you're happy, then delete it.
- [ ] **EAS from the monorepo**: run `npx eas-cli@latest build` from
      `apps/mobile` (where `eas.json` and `app.json` are). EAS uploads the
      whole repo and installs at the root. Do one development build to check
      before the store builds.

## Web (apps/web)

### Phase G.2: Ostracon+ in the app, four fixes (2026-12-24)

One migration. Nothing is for sale. The commit is local.

Deploy, in this order (migrations 035 and 036 below come first):
- [ ] **1. Migration 037** (`037_archive_deleted_community_posts.sql`), after
      036 and **before** deploying: the new site needs it, the old one keeps
      working. Safe to run twice. If you ever run 033 or 035 again, run 037
      again after it.
- [ ] **2. Check**: `supabase/sql/check-migrations.sql` says 037 "applied".
- [ ] **3. Push and deploy.**
- [ ] **4. Then the new app build** (see Mobile).

Story pages:
- [ ] A new story, from another account: "Fewer than 5" reads and followers.
      One with 5 or more shows the number.

Deleting a community (a test one, with a public, a members-only and an
anonymous post, and a story chapter, by two accounts):
- [ ] The warning (Edit community, and `/admin` › Communities) says "Posts in
      this community will only be visible to the people who wrote them."
- [ ] After it: each writer sees their own posts on their profile, marked
      "Archived · community deleted", with Delete but no Edit or Share.
- [ ] Nobody else finds them: profile, feeds, search, or the post's link.

NSFW:
- [ ] Settings › Show NSFW posts asks "Show NSFW posts?" first. Cancel leaves
      it off; turning it off doesn't ask.

Good to know: posts of communities deleted before 037 can't be told apart, so
they stay as they are.

### Phase F.39: profile tabs and threads (2026-12-24)

No migration (threads are still `fragments.series_slug`; nothing in the data
model changed). The commit is local. Deploy the site before the new app
build: the app needs `GET /api/me/threads` and `seriesSlug`. Old app builds
keep working, except that picking one of "your threads" in an old build
now starts a new thread with the same name instead of joining it.

Then push and deploy, and check on the website:

Profile:
- [ ] Your profile and someone else's: tabs Posts · Stories · Reacted, no
      Drafts, no Communities. Someone who turned off "Show posts I've
      reacted to": Posts · Stories only.
- [ ] The counts read "N followers · N following · N communities"; the
      communities count opens their list (`/profile/<handle>/communities`),
      the same list the tab showed.
- [ ] At 320px wide (DevTools) with the browser's largest text size, the
      tab row and the followers/following tabs don't scroll or cut a label
      off.
- [ ] Old links: `/profile?tab=drafts` opens Drafts;
      `/profile/<handle>?tab=communities` opens the communities list.

Drafts:
- [ ] The phone-width drawer and the account menu list Saved, then Drafts.
      Drafts shows Scheduled first (if any), then your drafts.
- [ ] Write's header shows "Drafts" with your count. With words typed,
      tapping it asks Save draft / Discard / Keep writing first.

Write and threads:
- [ ] The switcher is Post / Story. Under the text, a dashed "Add to a
      thread" chip, then a collapsed "More options" (Title, and Part number
      once a thread is picked).
- [ ] The sheet: Start a new thread (asks only a name), Your threads
      newest first ("N parts · last … · Part N next"), Not in a thread.
- [ ] Pick a thread: the chip turns coral, "<name> · Part N", and Part
      number is filled in. Post it: it's that part of that thread, and its
      followers get the push.
- [ ] Start a new thread with the same name as an old one: the post starts
      a new thread (its own page), the old thread is unchanged.
- [ ] With Post anonymously on, pick a thread: "Threads and stories show
      your name. Post as @you?". Cancel keeps it anonymous and not in a
      thread; Switch picks the thread and turns Anonymous off.
- [ ] A draft saved before F.39 in Thread mode opens as a Post with its
      thread picked; publishing it adds it to that thread.
- [ ] Edit a post in a thread: its thread is picked. "Not in a thread"
      and Save takes it out.

Add part N:
- [ ] On your latest part of a thread (post page, and the thread page
      under the last part): coral "Add part N". It opens Write with the
      thread picked and the part set. Signed in as someone else: no button,
      on either page. On an earlier part: no button.

### Phase F.38: reactions repaired on production, design fixes (2026-12-24)

Reactions failed with 42P10 because the one-reaction-per-post index from
migration 019 was never on production. 029 relies on it, and when 029 dropped
`reaction_set` it took 010's old index with it, so nothing was unique per
person and post any more. 036 adds it back. The F.32-then-F.33 run of 029
didn't cause it. One migration; the commit is local.

Database (Supabase Studio, SQL editor):
- [ ] **1. Check first**: run `supabase/sql/check-migrations.sql` (read-only).
      Expect 019 "partly" (missing: the unique index and the people-sheet
      index), 028–035 "applied", 036 "missing". If any of 028–035 shows
      partly or missing, run that file again before 036 (each is safe to
      run twice; after 033, run 034 and 035 again too).
- [ ] **2. Migration 036** (`036_repair_reactions.sql`), with the site that's
      live now. Safe to run twice.
- [ ] **3. Check again**: every row "applied", 036 included.

Then push and deploy (website: the CSP and menu/toast fix):
- [ ] On the website and in the app: react to a post, switch to another
      reaction, remove it. Reload: it stuck. Who reacted lists you.
- [ ] Turn on reduced motion (Windows: Settings › Accessibility › Visual
      effects › Animation effects off; macOS: Reduce motion), reload: the
      account menu, a toast (save a setting), a sheet (a post's Who reacted)
      and the phone-width side drawer open and stay. Turn it back on and
      check them again.
- [ ] The browser console no longer warns "img-src contains an invalid
      source". Send a GIF in a message: it shows.

### Phase F.37: the app stands on its own (2026-12-19)

No migration. The commit is local. Deploy the site before the new app build:
the app needs its new routes.

- [ ] **1. Push and deploy.**
- [ ] **2. Env vars** (web server): `APP_WEB_ONLY_SETTINGS_IOS` and
      `APP_WEB_ONLY_SETTINGS_ANDROID`. Leave both empty, or don't set them.
      Keys: `docs/api.md` › App configuration.
- [ ] /terms-of-service and /privacy-policy read as before (the text now
      comes from `packages/shared/src/legal-docs.ts`; your TODO-RICHARD notes
      are there).
- [ ] On a phone-sized window: the bell has a sand circle on Notifications,
      the search icon on Search.
- [ ] Settings › Show NSFW posts still turns on and off.

### Phase G.1: Ostracon+ perks (2026-12-19)

The server and the website; the app gets them in G.2. Nothing is for sale
(`PLUS_ON_SALE` is off). One migration. The G.1 commit is local.

Deploy:
- [ ] **1. Migration 035** (`035_plus_perks.sql`, after 034), **before**
      deploying: the new site needs it, the old one keeps working. Safe to
      run twice. If you ever run 033 again, run 034 and 035 again after it.
- [ ] **2. Push and deploy.**
- [ ] **3. Types**: `npm run types` (I edited `database.types.ts` by hand).

Admin (as an admin):
- [ ] `/admin` › a user › Grant Ostracon+ with an end date: the badge shows,
      and `/admin/subscribers` says "Given by staff · until …".
- [ ] Change end date to No end, then Remove: the badge goes.
- [ ] All three are in the audit log. A moderator doesn't see the buttons.

Profile (grant yourself Ostracon+ first):
- [ ] Edit profile › Profile colour: try each by day and night; the cover,
      ring and badge change, for another account too.
- [ ] Pin 3 posts from their menus; a 4th is refused; a followers-only or
      anonymous post has no Pin. Another account sees them first.
- [ ] Make a pinned post followers-only: it's unpinned.

Saved:
- [ ] Make a collection, add a post from its menu, rename it, take the post
      out, delete the collection: the post is still in Saved.
- [ ] Another account opening the collection's link gets "not found".

Stories:
- [ ] Your profile › Story stats, and the button on your story: small numbers
      say "Fewer than 5". Open the same link from another account: it isn't
      your story there.
- [ ] In a chapter, the palette button: each theme and font, by day and
      night, on a phone and a computer. Reload: it stuck.
- [ ] From an account without Ostracon+: no palette button; text size, night
      and progress still work.

Scheduled posts:
- [ ] Schedule a post, a thread and a chapter: all three are under Drafts ›
      Scheduled. Change one's time, edit one, cancel one.
- [ ] Schedule a post in a test community and delete the community: it's in
      Drafts, with a notification.
- [ ] Suspend a test account with a post due: it doesn't go up. Lift it: it
      goes up on the next run. Again, with "Move to drafts" on its admin page.

When it ends:
- [ ] Remove a test account's Ostracon+ while it has a colour, pins, a
      collection and a scheduled post: plain profile, nothing pinned, the
      collection opens but can't be changed, no stats, and the scheduled post
      still goes up.

Settings › Ostracon+:
- [ ] A supporter sees the perks, and each link opens the right place.
      Anyone else sees "Coming soon" and no perks.

### Phase F.36: robustness fixes (2026-12-18)

From `docs/audits/f30-f33-review.md`, after F.35's steps below (031 and 032
come first). Two migrations, one on each side of the deploy. The F.36 commit
is local.

- [ ] **1. Migration 033** (`033_scheduled_posts.sql`), **just before**
      deploying: posts already scheduled are converted. The old site's job
      doesn't release them, so deploy straight after.
- [ ] **2. Push and deploy.**
- [ ] **3. Migration 034** (`034_write_lockdown.sql`), **after** the deploy is
      live: run earlier, it breaks following, saving, settings and messages on
      the old site. If you ever run 033 again, run 034 again after it.
- [ ] **4. Types**: `npm run types` (I edited `database.types.ts` by hand).
- [ ] **5. The scheduled-publishing task**: posts now go up at the first run
      after their time, not up to 6 minutes early. In Coolify, run
      `/api/cron/publish-scheduled` every minute (`* * * * *`) instead of
      every 5.
- [ ] **The app**: installed builds from before F.36 write settings, read
      marks and "sign out everywhere" directly, so after 034 those stop saving
      there until updated. Ship a build soon after.

Scheduled posts:
- [ ] Schedule a post a few minutes ahead: it's in no feed, profile, tag or
      search from another account; then it goes up, dated when it went up.
- [ ] Schedule a quote, delete the original: it returns to Drafts with the
      notification.
- [ ] Schedule a community post, leave the community: the same.
- [ ] Edit a post that's up: there's no schedule picker.

Reactions and Hot:
- [ ] React, switch and remove quickly on a slow connection: the bar settles
      on the right reaction and counts.
- [ ] With Hot open, mark one of its posts sensitive: it's gone from Hot.

Everything that moved behind the server (after 034):
- [ ] Follow, unfollow, block, mute, save and unsave.
- [ ] Message reactions; start a 1:1 and a group; accept and decline a request.
- [ ] Open a chat and Notifications: the unread counts clear.
- [ ] Change a setting and reload: it stuck. Edit your bio.
- [ ] Join and leave a community; as its admin, change a role, ban and unban.
- [ ] As staff: change a role, issue and resolve an age warning, review an
      appeal, delete a test community.
- [ ] With the public key and a signed-in token, a direct insert into
      `follows` is refused.

Version:
- [ ] The drawer, account menu and foot of Settings show
      "Ostracon 0.6.0 · <commit>", matching the deployed commit.

### Phase F.35: security and privacy fixes (2026-12-18)

From `docs/audits/f30-f33-review.md`. Two migrations, one on each side of
the deploy. The F.35 commit is local.

- [ ] **1. Migration 031** (`031_server_writes_revisions.sql`, after 030),
      **before** deploying: the new site needs it, the old one keeps working.
- [ ] **2. Push and deploy.**
- [ ] **3. Migration 032** (`032_activity_lockdown.sql`), **after** the deploy
      is live: run earlier, it breaks reactions, likes, follow lists and
      sign-up on the old site. Until it runs, reactions are still readable by
      anyone. Both are safe to run twice.
- [ ] **4. Types**: `npm run types` (I edited `database.types.ts` by hand).
- [ ] **The app**: installed builds from before F.35 read follow counts,
      follow lists and comment likes directly, so after 032 they show only
      your own part of them until updated. Ship a build soon after.

Reactions and activity:
- [ ] React, switch and remove on a post; like and unlike a comment; counts,
      Who reacted and both Reacted tabs still work.
- [ ] Someone else's profile: follower and following counts, both lists and
      the Communities tab still show.
- [ ] Signed out or from another account, with the public key:
      `GET <supabase>/rest/v1/fragment_reactions?select=*` is refused.

Anonymous after publishing:
- [ ] From A, publish a named post mentioning B. Edit it, turn on Anonymous:
      the question ends "People who were already notified may have seen your
      name." Save: B's notification now says Anonymous.
- [ ] Open a post's edit page in two tabs. Save one, then the other: "This
      post changed. Reload to see the latest.", and your words are still there.

Communities:
- [ ] Save a draft in a community, ban that account, publish: refused, still
      a draft. A typo fix on their live post there still saves.
- [ ] Schedule a community post 15 minutes ahead (Ostracon+), then ban the
      account: it goes back to Drafts with a notification that says why.
- [ ] Edit a community draft with membership loading blocked (devtools: block
      `community_members`): the community still shows, and is kept on save.
- [ ] The phone nav's write button on a community page starts in that
      community (it used to post publicly).

Accounts and groups:
- [ ] A new account can finish sign-up (Terms), reply to a comment, leave a
      group, add someone to a group, and report a message.

### Phase F.34: app parity and profile privacy (2026-12-18)

Run migration 030 (`030_mutuals_only_profile_extras.sql`, after 029; safe
to run twice), then push and deploy. Until 030 runs, followers can still
see what the new Settings line says they can't.

- [ ] **Mutuals only:** with "Photos and reactions for mutuals only" on,
      look at your profile from a mutual (sees photos and Reacted), a
      follower you don't follow back and a stranger (neither sees them).
- [ ] Someone who had "Make my profile private" on still has it on.
- [ ] **Two-step:** Settings › Security: turn on, cancel, turn on again
      (works), finish; Turn off asks for a code, and a wrong one is refused.
- [ ] **Notifications:** different reactions to one post make one row with
      up to three emoji, readable in day and night.

### Phase F.33: reactions rework, part 2: the screens (2026-12-16)

Ships with F.32: run migration 029 (it changed in F.33: the All tab and
each person's reaction in Who reacted, and your own reaction's count),
then push F.32 and F.33 together and deploy. If you ran an earlier 029
locally, run it again (safe to run twice).

Reaction bar:
- [ ] A post nobody reacted to: 🫂 😔 ❤️ as faint dashed pills with no
      count, then the add button. Tap 😔: it fills coral-tint with a
      coral border and shows 1.
- [ ] One or two kinds used: those first with counts, then the starters.
- [ ] Four or more kinds: the top three, then the add button. React with
      a fourth kind from the picker: a fifth coral pill with its count
      appears before the add button; another account still sees four.
- [ ] Tap your coral pill: removed. Tap another pill: it switches.
- [ ] At 320px wide (devtools) and with the browser's text at its
      largest, five pills with "1.2k" stay on one line
      (/admin/design-showcase "1.2k" sample shows the counts).

Picker:
- [ ] The add button opens "React": six groups with headings, your
      current one highlighted; tapping it removes it. On a phone-width
      window it's a bottom sheet, wider it's a centred card.
- [ ] On a sensitive post only Support and Relate show, with
      "<name> marked this post sensitive, so only support reactions are
      shown." An anonymous sensitive post says "This post is marked
      sensitive, ...".

Who reacted:
- [ ] Right-click the bar (desktop), long-press it (phone), or the post
      menu's "Who reacted": opens on All, then each emoji with its count,
      Comments, Reposts. Rows show the person's emoji at the right.
- [ ] Clicking in the sheet, or closing it, doesn't open the post behind.

Sensitive and the "heavy one" sheet:
- [ ] Write: "Sensitive" is directly under Content warning (Post and
      Thread) and on chapters, off by default; editing a sensitive post
      shows it on.
- [ ] A sensitive post shows "· ♡ Sensitive" in its meta line and no
      repost button.
- [ ] Post "honestly might just kms" with Sensitive off: the sheet "This
      sounds like a heavy one" opens and nothing is posted. "Need help
      now?" opens the crisis lines; close them and the sheet is back.
- [ ] "Keep writing" closes it with the text kept. "Mark sensitive and
      post" posts it as sensitive. "Post as is" posts it unmarked. No
      crisis panel after posting either way.
- [ ] The same sheet for: editing a live post's words to crisis wording,
      publishing a draft, scheduling (Ostracon+), and a new chapter.
- [ ] A comment and a message with "kms" still show the crisis panel.
- [ ] With Sensitive switched on before posting, crisis wording posts
      without the sheet.

Notifications:
- [ ] "<name> reacted 🫂 to your post", with 🫂 in the circle; two people
      with 🫂 on one post are one row, a 😔 on it is another.

### Phase F.32: reactions rework, part 1: server and data (2026-12-16)

**Migration 029** (`supabase/migrations/029_reactions_sensitive.sql`): one
set of 31 emoji reactions stored by key, `fragments.is_sensitive` and
`quote_hidden`, and new shapes for `fragment_reaction_summaries()` and the
people sheet. **Its first run deletes every existing post reaction and
reaction notification** (test data). Run it, then deploy straight away:
the old site and app can't read the new reaction summaries, and the new
code needs the migration. The F.32 and F.33 commits are local: push them
together (F.33 has the screens; its checks are above).

- [ ] **Migration 029**: run it in Supabase Studio (safe to run twice; the
      second run deletes nothing).
- [ ] **Deploy**: push, then check the site loads feeds and posts.
- [ ] **Notification**: the post's author sees "<name> reacted 🫂 to your
      post", and the push says the same with none of the post's words.
- [ ] **Distances**: "ran 10 kms today" posts without the sheet.
- [ ] **Sensitive, by API**: with an app
      token, `POST /api/posts` `{ "content": "<p>kms</p>", "isSensitive":
      true }` posts it; /admin/reports shows the top-priority self-harm
      flag and staff get the push. Then from another account: 😂 on it is
      refused, 🫂 works, Repost is refused, and it never shows in Hot.
- [ ] **Marked later**: on a normal post with 😂 and 🫂 reactions, a
      repost and a quote, `PATCH /api/posts/:id` `{ "isSensitive": true }`:
      the 😂 (and its notification) and the repost are gone, 🫂 stays, and
      the quote's card says the post isn't available. `{ "isSensitive":
      false }` brings none of them back.

### Phase F.31: small fixes before v0.8.0 (2026-12-16)

**Migration 028** (`supabase/migrations/028_scheduled_quote_unpublished.sql`):
adds the `scheduled_unpublished` notification type and the `post_status`
push category. Run it in Supabase Studio **before** deploying (the cron
writes both). The F.31 commit is local: push it when you're ready.

- [ ] **Migration 028**: run it in Supabase Studio (safe to run twice).
- [ ] **Deploy**: the push deploys the site. The app's F.31 changes need
      it (`lastChapterAllowsReposts`, the new notification).
- [ ] **Post, not Vent**: Write shows Post / Thread / Story, with "Share
      an update or vent" under the header on Post (and a line for Thread
      and Story). The Post placeholder is "What's on your mind?". The
      story form says "To share something anonymously, use Post."
- [ ] **Story covers are free**: from an account without Ostracon+, make
      a story and add a cover: it saves.
- [ ] **Your stats**: as a non-supporter, Settings has no "Your stats"
      row, and `/profile/analytics` says only "Ostracon+ is coming." As a
      supporter (a `subscriptions` row), the row shows and the page opens.
- [ ] **Nothing for sale**: the landing page has no prices and no
      Ostracon+ link in the top bar (one line: "Ostracon+ is coming.
      Posting, messages and safety are always free."). Settings ›
      Ostracon+ reads "Coming soon" (no price); its page shows no plans or
      buttons. The account menu and the phone drawer have no Ostracon+
      item. Supporter badges still show.
- [ ] **Reports**: report a post as Spam with no details: it's accepted
      (the line under the reason says "We see what you're reporting. No
      need to repeat it."). Same for Personal information sharing.
      Harassment still asks for 15 words.
- [ ] **Landing and /info**: no "fragments" anywhere; the hero and /info
      show an everyday post, a vent and a serial story; both use the same
      description as `docs/mobile/STORE.md`.
- [ ] **Chapter reposts**: in a story whose last chapter has reposts off,
      Add chapter (web): the switch starts off. A story with no chapters
      starts on.
- [ ] **Scheduled quote**: as a supporter, quote a post and schedule it
      15 minutes ahead. From the quoted post's account, delete it (or turn
      off its reposts). After the time (the cron runs every 5 minutes) the
      quote is in your Drafts, not in any feed, with a notification "Your
      scheduled post wasn't published because the post it quotes is no
      longer available" (tap: it opens the draft). The push says the same
      and has none of the post's words.
- [ ] **Store listing**: paste the new promotional text, description and
      Play short description from `docs/mobile/STORE.md` when you next
      edit the listings; the screenshot list now asks for Post mode and an
      everyday post.
- [ ] **Decision: an admin "grant"**: I found no grant button in Admin;
      support given by hand (a `subscriptions` row) works as before and
      shows the badge. If you meant a button, that's new work.

### Phase F.30: privacy and sharing fixes (2026-12-16)

No migration. A new database test (`supabase/tests/profile_privacy.test.sql`,
in `npm run test:db`) pins down what "Make my profile private" hides.
The F.30 commit is local: push it with the F.29 push above.

- [ ] **Deploy**: the push deploys the site. The app's F.30 changes need
      it (draft `allowReposts`/`quoteOf`, the chapters switch,
      `quote_unavailable`).
- [ ] **Anonymous from Followers** (web): Write, set Followers, turn on
      Post anonymously. A sheet asks "Anonymous posts can be Public or
      Link only" (Public / Link only / Cancel). Cancel: still Followers,
      still named. Pick Link only: anonymous, Link only, and the line
      under Send reads "Anonymous · Link only".
- [ ] **Anonymous to Thread** (web): an anonymous vent, tap Thread. It
      asks "Threads and stories show your name. Post as @you?". Cancel
      keeps it anonymous; Switch names it ("@you · Public").
- [ ] **Reposts off survives a draft and the app**: on the web, save a
      public named draft with Allow reposts off. Open it in the app
      (Profile › Drafts): the switch is off. Publish from the app. From a
      second account, the post offers no Repost or Quote post.
- [ ] **New chapter keeps it**: add a chapter with reposts off (web, then
      app). From the second account it can't be reposted or quoted.
- [ ] **Quote draft**: on the web, quote a post and save the draft. Reopen
      it: the quoted card shows with "Don't quote". From the quoted
      post's account, turn off its reposts (edit it). Publish the draft: a
      sheet says "The post you're quoting isn't available any more";
      "Post without the quote" publishes it without the card, Cancel
      leaves the draft as it was.
- [ ] **Wording**: the landing page says "Members only. Looked after." and
      "Only signed-in members can read posts. Public posts can reach any
      member."; /info has "Who Can Read Your Posts"; the audience picker
      says Link only (never Unlisted) with the forwarding line; Settings
      has the lines under "Who can message me" and "Make my profile
      private".
- [ ] **Store listing**: paste the updated description from
      `docs/mobile/STORE.md` (message requests, who can read posts) and
      the photos line in the App Store privacy label, when you next edit
      the listings.

### Phase F.29: audit clean-up, CI (2026-12-16)

No migration. Saved's count and empty state, the types path, the CI
workflow, and the orphan `/post/[id]/report` and `/explore/trending` pages
deleted.

- [ ] **Push**: `git push origin main` and `git push --force origin v0.6.0`
      (the local tag moved to the F.29 commit, so GitHub's copy needs the
      force). The push starts the first CI run
      (`.github/workflows/ci.yml`, the repo's Actions tab): three jobs,
      checks, app bundle and database. Check all three go green. If
      Actions is turned off for the repo, turn it on (Settings › Actions ›
      General) and push again (or re-run). No secrets needed.
- [ ] **Branch protection** (optional): to make the checks required before
      merging, add the three jobs as required status checks on `main`. Only
      worth it if you start using pull requests; CI runs on pushes to `main`.
- [ ] **Deploy the web**, then: `/profile/saved` with more than 100 saved
      posts shows the full count on every page ("105 posts bookmarked", not
      "5+ saved"); a page whose saved posts were all deleted says so instead
      of "You haven't saved anything yet". `/explore/trending` and
      `/post/<id>/report` are 404 now; Report post and Report user in the
      post menu still work.
- [ ] **Your root `.supatypes.json`**: its `output` now points at
      `./apps/web/database.types.ts` (changed here, it isn't committed). In
      any other clone, use `npm run types` from the root (or `apps/web`), or
      fix that clone's config the same way.
- [ ] **Lint debt**: `apps/web/eslint-suppressions.json` records the web's
      48 lint errors from before CI (24 files: `any`s, unescaped quotes,
      React hooks rules). New ones fail CI. When you fix some, run
      `npx eslint . --prune-suppressions` in `apps/web` and commit the file.

### Phase F.28: communities, moderation, appeals and threads (2026-12-15)

- [ ] **Run migration 027** (`supabase/migrations/027_community_tools_appeals.sql`)
      in Supabase Studio's SQL editor, then deploy the web. It's safe to
      run twice. It makes only the server set a community's picture and
      banner (so they've always passed the image check), only the server
      write appeals, and allows one appeal per decision of 20 to 1,000
      characters. Existing rows aren't touched.
- [ ] **Start a community** (Connect › Start a community): add a banner and
      a picture (an image the check refuses says so), name, web address,
      description, topic, open or approval needed, two rules. It opens on
      the new community with all of it, and you're its owner.
- [ ] **Settings as a moderator** (not the owner): `/connect/:name/settings`
      saves name, description, join type, who can post, picture and banner.
      Before F.28 this failed for moderators.
- [ ] **Moderation queue** (`/connect/:name/moderation`): report a post and
      a comment in your community from another account, then Resolve one
      with a note and Remove the other: it's gone, its report closes, and
      the author gets "A moderator took action on your content". Before
      F.28 "Delete post" here didn't work for community moderators.
- [ ] **Remove from community**: as a community moderator, a post's menu in
      your community has "Remove from community" and its comments' menus
      "Remove comment". Neither shows for a community you don't run.
- [ ] **One post report**: the post menu's "Report post" now opens the
      Report post page (the shared reasons: "I'm worried about this person"
      first, the crisis panel after). The old quick reasons are gone.
- [ ] **Appeals** (`/appeal`): as a suspended test account, appeal a
      decision with a short reason (refused under 20 characters), then a
      proper one: "Appeal submitted"; a second appeal of it is refused.
- [ ] **Threads**: open a post in a thread: the box above it shows "Part 2 ·
      5 posts", Previous and Next, and Follow thread; View thread lists
      the parts in order.

### Phase F.27: app parity for writing and reading (2026-12-14)

- [ ] **Run migration 026** (`supabase/migrations/026_saved_posts.sql`) in
      Supabase Studio's SQL editor, then deploy the web. It's safe to run
      twice. It only tightens saving: a direct insert must name a post that
      exists and you can see; signed-out visitors can't touch saves.
- [ ] **Strikethrough** in the post editor: select text, press the new S
      button (or type `~~like this~~`): it posts struck through, and the
      saved HTML keeps it after a reload and an edit. Bold, italic and
      spoiler buttons work as before; a spoiler still hides until clicked.
- [ ] **Saved** (Profile › Saved): newest saved first; a post with a
      content warning shows the warning, not its text; with more than 100
      saves, "Older saved posts" pages on. Unsave one from its menu: gone on
      reload.
- [ ] **Date of birth** (Settings › Display name & profile): an account
      without one can set it once (an under-21 date is refused with the
      reason); afterwards it shows the date and "To change it, contact
      support." A second save with another date is refused.
- [ ] **Support page**: the questions and answers read as before (they now
      come from `packages/shared/src/help.ts`); the contact form still sends.
- [ ] **Decision: links in posts.** The editor has no links, and the
      sanitiser strips `href`, so neither web nor app offers them. Headings
      and lists aren't offered either. Say if you want any of these; it's a
      change to both editors and the sanitiser together.

### Phase F.26: add people to a group chat; Phase F closed (2026-12-11)

- [ ] **Add people** (accounts A, B in a group; C follows A; D takes
      messages from everyone; E only from people they follow): the
      conversation menu › Add people opens the New message picker headed
      "Add people", without the group name or first message, and the group's
      members aren't offered. Pick C and D, send: "2 invites sent…". C and D
      each get a Group invite under Requests ("Group invite from A"), even C
      who follows A. C accepts: everyone sees "A added C" in the chat ("You
      added C" for A, "A added you" for C) and in the inbox. Try E: the error
      names them and says why; nobody else is affected. B (not only A) can
      add people too.
- [ ] **Full**: a group with 50 people (members and pending invites) has
      Add people greyed out, and the database refuses a 51st.

### Phase F.25: profile photos, leave group, Reacted for everyone (2026-12-11)

- [ ] **Add the v5 design files to the repo.** The prompt said `docs/design`
      was updated to v5, but `ProfilePhotos.dc.html` and the other v5 files
      weren't in the repo. Profile photos were built from the brief
      (option A as described: a strip of tall thumbnails under the bio).
      Drop the files into `docs/design/screens/` and check the strip
      against them.
- [ ] **Sightengine models**: profile photos use `nudity-2.1`, `gore-2.0`,
      `self-harm`, `violence`, `weapon`, `offensive-2.0` and
      `face-attributes` (the under-18 check). Make sure the plan includes
      `weapon`, `offensive-2.0` and `face-attributes`; if a model isn't on
      the plan the check fails and uploads say "try again" (nothing is
      stored unchecked).
- [ ] **Profile photos**: on your profile, "Add photo" at the end of the
      strip: pick a beach photo, add alt text, Add photo. Add a few; the
      count says "3 of 6"; the seventh is refused. Edit photos: move one
      earlier, add alt text, delete one (asks first). Tap a thumbnail: the
      viewer shows "Photo 2 of 3" and swipes (or arrow keys) through them.
- [ ] **Refusals**: try a photo with a child in it, or a weapon pointed at
      the camera: the message names the rule ("It breaks our rule: …") and
      nothing is added; the attempt shows in the admin image queue as
      rejected.
- [ ] **Report a photo** (from another account): open their photo, Report
      photo, pick a reason, Send: it shows in Admin › image queue as
      "Profile photo: …"; Remove deletes it from their profile. Blocked
      people and suspended accounts show no photos; a private profile shows
      them to followers only.
- [ ] **Reacted for everyone**: another account sees your Reacted tab. Turn
      off Settings › Privacy › "Show posts I've reacted to": the tab
      disappears for them (and `/api/users/<id>/reacted` says `403
      hidden`); you still see yours. Note: who reacted to a single post is
      still public in its "Who reacted" sheet; the switch hides the list,
      not each reaction.
- [ ] **Leave group**: in a group, the conversation menu › Leave group ›
      Leave. The others see "<name> left" in the chat and the inbox. You
      get no more messages or pushes and the group leaves your inbox. To
      come back you need a new invite (Add people, F.26), which you accept.
- [ ] **Post page**: on a phone the top bar has Back and "Post" instead of
      the logo; on desktop the column starts with Back and "Post".
- [ ] **Decided (board)**: the F.24 questions are settled in DESIGN.md: the
      post page has Back and its title on web and app, Connect has no "New"
      topic, and username hints use the shared wording. Update the boards
      to match if they still differ.

### Phase F.24: first run, muted words, app gaps, parity pass (2026-12-11)

- [ ] **First run**: sign up with a new email, finish setup: you land on
      "Welcome, <name>." with up to 3 communities (most active; no NSFW ones
      unless you've opted in) and 3 people "Active this week". The button
      says "Go to Discover" until you join or follow something, then "Go to
      your feed". "Skip for now" goes to the feed. Open /welcome again: it
      sends you to the feed (once per account).
- [ ] **Muted words**: Settings › Muted words. Add "election" (Forever) and
      a phrase for 24 hours: they list with "Forever" / "For 24 more hours";
      the X unmutes. Posts with the word leave Following, Hot, Discover and
      search (your own posts stay); a comment with it on your post leaves
      Notifications and sends no push. Unmute: they come back. The list
      shows the same on the website and in the app.
- [ ] **Parity pass**: the website on a phone now matches the app and the
      boards (wording, icons, order, states). Spot-check: a conversation
      opens full screen on a phone; a message request you haven't accepted
      shows Accept / Decline instead of the message box; tags in search open
      the new `/tag/<slug>` page; the reader has a night toggle; the post
      menu's "Who reacted" opens the sheet; "Reply" on a feed card opens the
      post with the reply box focused; Settings › Blocked & muted tags has
      "Other tags" with "Add a tag"; two-step sign-in asks before turning
      off; the updated-Terms and two-step code pages use the new layout.

### Phase F.23: Hot tab, reposts and quotes, mentions, images (2026-12-11)

- [ ] **Coolify Scheduled Task** (app container) to keep Hot fresh:

      | Name | Frequency | Command |
      | --- | --- | --- |
      | Refresh Hot | `*/5 * * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/hot-refresh` |

      Valkey (`REDIS_URL`) must be reachable, as for the rate limits.
- [ ] **Hot tab**: Following / Hot / Discover. Hot shows "Most reacted to
      and talked about in the last 24 hours" and posts with recent reactions
      and comments. Report a post (or let the filter flag one): it leaves
      Hot within 5 minutes and comes back once you dismiss the report in
      /admin. A post you've blocked or muted the author of never shows.
- [ ] **Following**: a community you've joined shows its posts here; every
      community post says "· in <community>" (feed, post page, profile).
- [ ] **Lock**: a followers-only post shows a lock and "Followers"; public
      posts show nothing.
- [ ] **Edited**: change the words of a live post or comment: "· edited"
      appears. Changing only the settings doesn't.
- [ ] **Mentions**: type "@" then a few letters in Write, a comment, a
      reply or a comment edit: people appear (people you follow first);
      arrows and Enter pick. The posted @handle is a coral link to their
      profile, and they get "mentioned you". Someone who blocked you, or
      can't see the post (followers-only), gets nothing. Mention someone in
      an anonymous vent: they get it from "Anonymous".
- [ ] **Reposts**: the repost button (two arrows) on someone's public post:
      Repost / Quote post / Cancel. Repost, then check a follower's
      Following: "<you> reposted" above the post. Press again: Undo repost.
      The author gets "reposted your post". Long-press a reaction: the
      people sheet has a Reposts tab. Turn "Allow reposts" off in Write
      (public, named posts only): the button disappears for others.
- [ ] **Quote post**: Quote post opens Write with the original under the
      text; post it: the original sits in a quiet card, and its author
      gets "quoted your post". Delete the original: the card says "This
      post isn't available".
- [ ] **Share**: the share button on a phone opens the share sheet; on a
      desktop it copies `https://ostracon.app/post/<id>` ("Link copied").
- [ ] **Images**: tap a message photo, a story cover, a profile banner or
      photo, a community cover: full screen; pinch or wheel to zoom,
      double-tap, swipe down or Escape to close. Send a photo in Messages
      with alt text, and give a story cover alt text: an "ALT" badge shows,
      and VoiceOver reads the description.

### Phase F.22: app shell: top bar, side drawer, new message (2026-12-11)

No migration. Deploy the web, then check on a phone browser (iPhone
Safari and Chrome on Android) and a desktop.

- [ ] **Top bar** (phone width, every page): the logo on the left, the
      page's name (Feed, Connect, Notifications, Messages, Settings…),
      then search and a bell with a coral dot when something's unread (no
      bell on Notifications itself). No second heading inside the page.
      Scroll: the bar and the tabs under it stay put.
- [ ] **Home tabs**: Following / Discover sit right under the bar and no
      longer drop over the first post (pull to refresh too).
- [ ] **Side drawer**: tap the logo. Your avatar, name and @handle; your
      other accounts with unread counts (tap one to switch); Add another
      account; a line; Your profile, Ostracon+, Settings, Help, Lock
      Ostracon (only with a PIN), Night (switches the theme), Admin (staff
      only); at the bottom Need help now?, Sign out of @handle and the
      version. It closes with a tap outside, the browser's back button,
      Escape and a swipe left. Back closes only the drawer, not the page.
- [ ] **Bottom nav**: Home, Connect, the main button, Messages, your
      avatar (your profile). Notifications is only in the top bar now.
- [ ] **Main button**: press and hold it: it shrinks slightly in place and
      doesn't jump sideways or down.
- [ ] **Desktop**: the rail is as before; its account menu now also has
      Ostracon+, Help, Lock Ostracon (with a PIN), Night, Admin (staff),
      Need help now?, Sign out and the version.
- [ ] **New message** (main button in Messages): full screen like Write.
      X, "New message" (or "New group" once two people are picked), send.
      To with chips (tap one to take it off), suggested people (who you
      follow) with ticks, a search, Group name from two people, and the
      first message at the bottom as @handle. Send opens the conversation
      with your first message in it.
- [ ] **Write**: on a phone the header (X / Vent / Thread / Story / send)
      is at the very top of the screen, with no gap above it; no top bar
      or bottom nav while writing. Same on tablet and desktop widths.
- [ ] **Reactions**: the row spans the post's width: four equal pills,
      4px apart, each with a faint border; yours fills coral. Check at
      320px wide (no wrapping).

### Phase F.21: app shell, composer header, keyboard, Connect tabs (2026-12-10)

No migration. Deploy the web (the app's draft tags and profile Communities
tab need these routes), then check on a phone browser and a desktop.

- [ ] **Main button** (phone width): a 64px coral circle breaking through
      the top of the bottom nav, ringed in the nav's colour. It writes; in
      Messages it becomes New message (a message-plus icon) and opens
      /messages/new. The inbox has no pencil and no "New message" buttons
      any more. On desktop the rail's coral button does the same ("New
      message" in Messages).
- [ ] **Composer header**: X on the left, Vent / Thread / Story in the
      middle, a coral send circle on the right. No "Write" title, no "Save
      draft" or "Post" words. Its name (VoiceOver / a screen reader): "Post
      as @handle", "Post anonymously", "Schedule as @handle" or, editing a
      published post, "Save as @handle".
- [ ] **Closing with words**: type something, press X: a sheet with Save
      draft / Discard / Keep writing. Save draft lands on your Drafts tab;
      Discard leaves; Keep writing stays. With nothing typed, X just closes.
- [ ] **Draft tags**: open a draft from Drafts. Its tags show (they didn't
      before: the draft view asked for a column that doesn't exist). Remove
      one, add one, Save draft, open it again: the new tags. An explicit tag
      is refused and nothing is saved.
- [ ] **Send buttons**: the comment box, the quick-reply sheet and the chat
      box all end in a coral circle with the send icon.
- [ ] **Keyboard (iPhone Safari and Chrome on Android)**: on a post, tap the
      comment box: the bottom nav steps aside and the box sits right on the
      keyboard. In a chat, the conversation fills what's left above the
      keyboard and the message box stays visible. In the composer, turn on
      Content warning and type in it, then in Tags: each stays in view. The
      quick-reply sheet and profile setup's Continue bar sit above the
      keyboard.
- [ ] **Connect**: two tabs, Joined and Discover. Discover has one "All
      topics" button that opens a sheet of the categories; picking one
      filters (and shows in the URL); no pill row.

### Phase F.20: speed: cached screens, new-posts pill, fewer round trips (2026-12-10)

What changed: screens you've seen open from a copy at once and refresh
behind it; the feed never moves on its own ("N new posts" pill instead);
tabs and lists keep their scroll position; the post page shows the feed's
copy of the post while it loads. On the server, the signed-in user is asked
of Supabase Auth once per request (it was once per helper), the app layout
and the post and profile pages read side by side instead of one after
another, and comment counts come from one database row per post instead of
every comment row.

- [ ] **Try it on the web** (DevTools → Network, "Fast 4G" to see it):
      1. Home: scroll Following, switch to Discover and back: both tabs
         appear at once and Following is where you left it.
      2. Open a post from the feed: the post shows straight away with
         "Loading comments…", then the comments. Press Back: the feed is
         where you were (also with the browser's Back and Forward buttons).
      3. With the feed open, post from another account you follow: a
         "1 new post" pill appears and nothing moves; tap it and the post is
         at the top. Pull to refresh (phone width) does the same.
      4. A profile: scroll Posts, open Reacted, go back to Posts: same place.
         Reload with `?tab=reacted` in the address: Reacted opens.
      5. Messages and Notifications: open, go elsewhere, come back: they
         appear at once and update in place.
      6. Sign out: open DevTools → Application → Session Storage: no
         `ostracon.view-cache.<your id>` entry is left.

### Phase F.19: profiles: uploads, banner, bio, drafts, reacted (2026-12-10)

Why avatar uploads failed: the app sent the photo as React Native's
`{ uri }` form part, which Expo SDK 58's `fetch` can't send ("Unsupported
FormDataPart implementation"), shown as "Something went wrong". On the
server, `NEXT_PUBLIC_R2_PUBLIC_URL` is the **avatars bucket's own r2.dev
address**, but URLs were built as `<that>/<bucket>/<key>`, so no stored
image could ever load (both buckets are empty in Cloudflare today, so no
upload has been stored yet either). Uploads are now checked by their bytes,
moderated before storing, and every refusal says what went wrong.

- [ ] **Set two build-time environment variables in Coolify** (the website),
      then redeploy (they're `NEXT_PUBLIC_`, so they're read at build):
      - `NEXT_PUBLIC_R2_AVATARS_URL=https://pub-09f05aa059e545b7a2c79d6cd1635647.r2.dev`
        (bucket `ostracon-avatars`)
      - `NEXT_PUBLIC_R2_IMAGES_URL=https://pub-1509cd21b88a488ca706d1079741c4fd.r2.dev`
        (bucket `ostracon-images`)
      - Then **empty `NEXT_PUBLIC_R2_PUBLIC_URL`** (it's only for a proxy in
        front of both buckets that takes the bucket name in the path).
        Uploads to a bucket with no address are refused rather than stored
        unreachable.
- [ ] **Check the R2 and Sightengine secrets in Coolify**: `R2_ENDPOINT`,
      `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (a token with write access to
      both buckets), `SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET`. In
      production an image that can't be checked is refused ("We couldn't
      check this image right now"); a failed R2 write says "We couldn't save
      your photo" and logs `[upload] R2 write failed` in Coolify's logs.
- [ ] **Later, for production**: give both buckets a custom domain (R2 →
      bucket → Settings → Custom Domains, e.g. `avatars.ostracon.app`,
      `images.ostracon.app`); r2.dev addresses are rate-limited and meant for
      development. Then change the two variables and redeploy. Images
      uploaded before keep their r2.dev URLs (they keep working while r2.dev
      access stays on).
- [ ] **Try it on the web**: change your photo, add a banner, try a
      HEIC photo and a file over 10 MB (both refused, saying why), write a
      bio with **bold**, *italic*, ~~strike~~, a link and an empty line;
      save and see it on your profile at once. Save a post as a draft, open
      it from the Drafts tab, publish it (it leaves Drafts). React to a post
      and find it first in Reacted.

Why the bio took hours to show: nothing on the server caches profiles
(the live site sends `private, no-store`, and there's no CDN in front). The
copies were in the clients. The app's profile screen loaded once and kept
its copy while it stayed in the navigation stack, and the edit screen never
told it about a change. The web revalidated `/profile` (the redirect)
instead of `/profile/<username>`. Saving now returns the saved profile:
the app updates the open screen at once and reloads on focus, and the web
revalidates the right page and refreshes it.

### Phase F.18: one reaction per post, who reacted, one name (2026-12-10)

Migration **019_one_reaction_per_post.sql**: one reaction per person per post
(unique on post and user; existing duplicates keep each person's most recent
reaction), and `fragment_people()` / `fragment_people_counts()` for the new
`GET /api/posts/:id/people` (docs/api.md). Reactions are icon and count only,
under a thin rule; comments are a text line ("9 comments", "Comments off").
A person is shown by one name everywhere (display name, else @handle),
except the profile header.

- [ ] **On the website** (accounts A and B, a post by A):
  - [ ] B picks Hug, then Same: only Same is lit and Hug's count goes back
        down; tap Same again: none. Reload: it stuck.
  - [ ] At 320px wide (devtools), the four reactions sit on one line with
        counts and no labels; a thin line separates them from the post; the
        comments line underneath reads "N comments" (no icon), or "Comments
        off".
  - [ ] Right-click a reaction (and long-press it in a phone emulator): a
        sheet opens on that reaction's tab. Tabs: Comments, then Heard,
        Hug, Same, Strength (or the post's set) with counts. Tap tabs;
        "Show more" after 30 people. Block or mute someone who reacted:
        they're gone from the list and the count.
  - [ ] Names: set a display name on B. B's posts, comments, notifications,
        messages (header, requests, group senders), followers lists,
        blocked/muted list, search results and story bylines show only the
        display name; B's profile header still shows the @handle small
        under it. Clear the display name: everything shows @handle.

### Phase F.14: comment likes and settings locked down (2026-12-09)

Migration **018_comment_likes_settings.sql**. Comment likes go only through
the server (`PUT`/`DELETE /api/comments/:id/reactions`, and the web's like
button, same code: blocks, anonymous authors, rate limit, notification);
signed-in clients can't insert or delete `comment_reactions` any more. In
`profile_private.settings`, a database trigger refuses adding or changing
server-only keys (NSFW opt-in, date of birth/age, moderation, billing,
Ostracon+); ordinary preferences are unchanged. No data moves.

- [ ] **Check nothing in prod already holds a server-only key** you'd want
      to keep changing from a client (they'd stay as they are, but can't be
      changed by the user any more):
      `select user_id, settings from profile_private where exists (select 1 from jsonb_object_keys(settings) k where settings_key_is_server_only(k));`
- [ ] **On the website**: like and unlike a comment (count and heart stay
      right after a reload; the author gets "liked your comment" once); like
      a comment by someone who has blocked you (refused, the heart springs
      back); change a few settings (blur, who can message, push switches,
      digest) and reload: they stick.

### Phase E.7: the last four boards, reaction removals (2026-12-09)

Sign-in, add account, profile setup, the phone account switcher and the
system pages follow the SignIn, Setup, Accounts and System boards
(`docs/design/screens/`). Removing a message reaction marks the row removed
(`removed_at`, migration 017) instead of deleting it.

- [ ] **Reactions in a chat** (A and B in a conversation, C not in it):
  - [ ] A adds Hug to B's message, then taps it again to take it back: both
        show on B's screen (the app updates live), and the count is right
        after a reload.
  - [ ] In Studio, `message_reactions` still has A's row, with `emojis` `[]`
        and `removed_at` set. Reacting again clears `removed_at`.
  - [ ] With C signed in to the app on another phone, C gets nothing when A
        takes a reaction back.
- [ ] **Screens on a phone, day and night**: sign in ("Welcome in." → "Check
      your email.", one code field that fills from the email on iOS/Android),
      Add another account (the "Still signed in as" strip), profile setup
      (Continue stays in a bar at the foot), the avatar sheet in the TopBar,
      the lock screen, `/unavailable`, a suspended test account (`/error?reason=suspended`)
      and an under-21 account.

Decide:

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

### Phase E.6: admin restyle, push accounts, sign out everywhere (2026-12-09)

- [ ] **Hard-refresh once** after the deploy: the service worker cache name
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
- [ ] **Both themes**: walk the admin pages, `/admin/design` (shows the
      pill tones and the four timer states) and a few older screens
      (communities settings, story editor, support, 2FA setup) in day and night.
- [ ] **Reduce motion** (OS setting): presses fade instead of scaling; pulsing
      skeletons hold still; spinners turn slowly.

Decide:

- [ ] Filter tabs in the admin (queue, subscribers, age warnings) use the
      shared filter chips, which *replace* the history entry instead of adding
      one (same as Notifications and Search). Say if you want back-button
      history for them.

### Phase E.5: Landing, sign-in, multiple accounts, setup and system pages (2026-12-08)

Migration **012_account_devices.sql** (device linking, staff only).

- [ ] **Set `ACCOUNT_VAULT_SECRET`** in production (and preview): 32+ random
      characters, e.g. `openssl rand -base64 48`. It seals the other accounts'
      sessions (httpOnly cookie) and keys the device hashes. Without it,
      production runs with one account per browser and records no devices.
      Changing it later signs people out of their *other* accounts only.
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
      other (after they've signed in on one browser; needs 012).
- [ ] **Setup** (a brand-new email): live username check (taken, reserved,
      available), display name, date of birth (private), bio, and one tick for
      "21 or older + Terms and Privacy". Under 21 → the under-21 page with
      Kids Helpline 1800 55 1800.
- [ ] **System pages**: `/locked` (keypad; keyboard digits work; 5 wrong tries
      stays locked; "Sign out of this account"), `/unavailable`, a suspension
      from the admin queue (pick a rule and write a note: both show on the
      suspended page with the end time, Appeal, Support, Sign out), a 404
      (`/nope`).

Decide:

- [ ] **Suspension notes are shown to the person.** The suspend panel
      says so ("they see it on the suspension page"). Older suspensions' notes
      were written as audit-log notes and will show too. Say if you'd rather
      keep the note staff-only and show just the rule.
- [ ] **Push notifications follow the browser, not the active account**: if A
      and B both turned on push on this browser, both keep getting pushes.
      Fine by me for now (it's how the unread counts behave); say if pushes
      should stop for accounts that aren't active.
- [ ] **Setup and the lock screen are outside the app shell**
      (`apps/web/src/app/(standalone)/`): no rail or bottom nav there, so the
      lock screen never shows account names or the switcher.

### Phase E.4: Messages, notifications, search and settings (2026-12-08)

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
  - [ ] Old emoji reactions from before E.4 show as the nearest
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
      & PIN lock, Ostracon+, Your stats, Signed-in accounts),
      Your data (download, delete). Switches save as you flip them ("Saved"
      under the section); reload to confirm. Unblock and unmute someone from
      Blocked & muted people. Set and remove a PIN under Security.

Decide:

- [ ] **Notification rows have no mark-read and delete buttons.**
      Opening a row marks it (or its group) read, and Mark all read clears
      everything. Say if you want swipe-to-delete or a "…" menu back.
- [ ] **Chats and Other are one list** (the board has Chats and Requests
      only). Accepted chats with people you don't follow sit with the rest.

Found, not fixed:

- The "Show my reading stats to me" switch on the board has no setting
  behind it; the row links to your stats page instead.
- Ostracon+ shows "A$2.49/month" from DESIGN.md, not from the
  `subscription_packages` table.

### Phase E.3: Profiles, followers, Connect and communities (2026-12-08)

- [ ] **Test** (accounts A and B):
  - [ ] Settings → Profile: set a display name ("Ada L."), save. Your profile
        and posts show "Ada L." (one name); clear it and they show the @handle.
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
  - [ ] Connect (tabs Joined and Discover since F.21); search;
        each row has the avatar, description, "N members · Open to join" or
        "Approval needed", and Join / Request / Joined / Requested. Joined →
        asks, then leaves. Set a community's category in its Settings to see
        it under that topic (existing communities have none until you do).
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

### Phase D.4: Reaction sets (2026-12-08)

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
  - [ ] Settings → Push: the "Reactions to my posts" switch stops them.
  - [ ] Comments still have a single like.

Decide:

- [ ] **Old likes became the heart of each set** (Hug / Loved it / Into
      it). Say if you'd rather drop them and start counts from zero.
- [ ] **Switching notifies again** (the notification is replaced, so the
      author sees the latest one), but only the first reaction pushes.

### Phase D.3: Stories (2026-12-08)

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

Decide:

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
- [ ] **Chapters appear in Following/Discover** like any post, with a
      "Chapter n of N · <story>" box on the post page linking to the reader.
- [ ] **Covers are open to everyone** until Phase F decides otherwise
      (`storyCoversAllowed()` in `apps/web/src/lib/server/stories.ts`).

### Phase C.4 (prompt 4): admin dashboard and write lockdown (2026-12-08)

- [ ] **Coolify Scheduled Tasks** (if not set up yet):

      | Task | Schedule | Command |
      | --- | --- | --- |
      | Lift ended suspensions | `*/15 * * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/lift-suspensions` |
      | Moderation summary email | `0 8 * * *` (8am) | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/moderation-summary` |

      Coolify runs these in the container's timezone; set the hour to suit.
      They return `{"lifted":N}` and `{"overdue":N,"sent":true|false}`.
- [ ] **Resend** must be working for the alert emails (`RESEND_API_KEY`,
      verified `RESEND_FROM_EMAIL`). Without it they're logged as
      `[alerts] RESEND_API_KEY not set` and only the push goes out.
- [ ] **Test on a phone** (one staff account, two members):
  - [ ] As a member: post, edit, comment, edit a comment, send a DM, delete
        a DM. All work as before. Comment on a post with comments closed:
        refused.
  - [ ] Report a post (flag form and the quick flag icon), a comment (flag
        icon on a comment), a user, a DM and a profile photo. Each shows up
        in `/admin/reports`.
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
  - [ ] `/admin`: headline stats for today, 7 days, 30 days.
  - [ ] Moderation summary: run the cron command by hand with an item older
        than 20 hours: one email lists it; a second run the same day sends
        nothing.

Decide:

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

### Phase C.4: crisis care, push and follow-ups (2026-12-08)

- [ ] **VAPID keys** in production: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
      `VAPID_PRIVATE_KEY` and optionally `VAPID_EMAIL` (defaults to
      support@ostracon.app). Generate with `npx web-push generate-vapid-keys`.
      The public key is baked in at build time, so rebuild after setting it.
      Without them pushes are queued but never sent (logged once:
      `[push] VAPID keys not set`).
- [ ] **Coolify Scheduled Tasks** (app container; `CRON_SECRET` must be set
      in the app's environment), if not set up yet:

      | Task | Schedule | Command |
      | --- | --- | --- |
      | Purge blocked DM text | `15 3 * * *` (daily) | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/purge-blocked-dms` |
      | Push flush (batched pushes) | `* * * * *` (every minute) | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/push-flush` |
      | Publish scheduled (also pushes new chapters) | `* * * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/publish-scheduled` |
      | Age warnings expire | `0 3 * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/age-warnings-expire` |
      | Email digest | `0 9 * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/email-digest` |

      If the image has no `curl`, use
      `wget -qO- --header="Authorization: Bearer $CRON_SECRET" http://localhost:3000/...`,
      or run the task from another container against the public URL. Each
      returns JSON (`{"purged":N}`, `{"users":N,"pushed":N,"dropped":N}`); a
      401 means the secret doesn't match.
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
        push. Follow a story, post a new chapter from the author: followers
        get "New chapter: ...". Schedule one: pushed when it goes live.
  - [ ] Suspend a test account (`/admin/users`): it lands on "Your account
        is suspended" with Appeal / Contact support / Sign out; `/appeal`
        and `/support` open, `/explore` and `/settings` don't. Same for
        banned.
  - [ ] Old posts with inline styles render without them (check a post
        that had `style="..."` in its HTML).

Decide:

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
      `apps/web/src/lib/push/push-policy.ts`). Top-priority staff pushes have
      their own 60-second slot so they're never held behind ordinary ones.

### Phase C.3: support, terms and hardening (2026-12-08)

- [ ] **Turnstile keys in production**: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and
      `TURNSTILE_SECRET_KEY`. Production refuses sign-in, signup and the
      contact form without a token, and refuses everything if the secret is
      missing (fail closed). Check `/auth` and `/support` show the widget.
- [ ] **Resend**: `RESEND_API_KEY` set and the `RESEND_FROM_EMAIL` domain
      verified. Contact messages go to `support@ostracon.app` with Reply-To
      set to the sender, so replying from Chatwoot reaches them. Check that
      inbox is connected to Chatwoot.
- [ ] **R2 key can delete.** "Remove image" deletes from R2 with
      `R2_ACCESS_KEY_ID`; make sure that token has Object Write/Delete on
      `ostracon-images` and `ostracon-avatars`.
- [ ] **Review the legal text.** Search for `TODO-RICHARD` in
      `apps/web/src/app/(policies)/`: the operating entity/ABN, DMCA wording,
      section 10 (disclaimers, which the Australian Consumer Law limits),
      dispute resolution, a notice address, and the APP 1.4 items in the
      Privacy Policy. Section 12 (Queensland law, non-exclusive jurisdiction,
      an Australian Consumer Law carve-out, "contact us first") and section
      13 (support@ostracon.app) need checking too.
- [ ] **When you change the Terms or Privacy Policy materially**, bump
      `TERMS_VERSION` / `PRIVACY_VERSION` and the "last updated" dates in
      `packages/shared/src/legal.ts` (the website and the app both read
      it). Everyone is asked to accept again.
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

Decide:

- [ ] **Remove image keeps the flag rows** (closed as `rejected`, with your
      note) and logs what it cleared in `moderation_audit_log`; it deletes the
      file and every record that uses it (avatar, cover, profile photo,
      community image; a DM attachment becomes a deleted message). Say if you
      also want the flag rows deleted.

Found, not fixed:

- `verifyOTP` (typed six-digit code sign-in) has no Turnstile check. It is
  rate limited per email.
- `docs/OSTRACON-OVERVIEW.md` still describes the old 16+ findings (it's a
  snapshot); the minimum age is 21 everywhere in code and the database.

### Phase C.2: group invites, DM tiers, image flags (2026-12-08)

- [ ] **Review the word lists** in `packages/shared/src/dm-safety-terms.ts`
      (slurs, threats, self-harm, the block explanations) and the crisis
      resources in `packages/shared/src/crisis-resources.ts`. They're a
      starter set. Left out on purpose, add them if you want: reclaimed or
      ambiguous terms (queer, dyke, "shemale"), "nigga", "fag" (cigarette in
      AU/UK), ableist words, plain "suicide" (too many news and film
      mentions) and "kms" (mostly joking; would flood /admin).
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

### Phase C.1: DM safety (2026-12-08)

- [ ] **Check that the Sightengine keys are set in production**
      (`SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET`). DM image uploads
      fail closed: without keys, or when Sightengine is down, production
      refuses DM images ("We couldn't check this image right now"). Avatars
      still fail open.
- [ ] **Check that `SUPABASE_SERVICE_ROLE_KEY` is set in the app's environment.**
      Auto-flagged DMs and the DM image moderation log are written with the
      service role. If the key is missing, messages still send but those queue
      rows are skipped (and logged as errors).
- [ ] **Test on a phone**:
  - [ ] Long-press a message from someone else, then Report. Or tap the ⋮ next
        to the bubble.
  - [ ] Submit a report and check it appears in `/admin/reports` with the
        message text, the conversation id, the sender and the reporter. Resolve it.
  - [ ] Send a DM image that Sightengine should block. You should get an error
        toast, and no new object under `ostracon-images/messages/` in R2.
  - [ ] Start a "group" with just one other person. It should open as a normal
        1:1 (or reuse the existing one) and respect their message settings.
  - [ ] Decline a message request: it disappears.
  - [ ] Delete one of your own messages: it stays deleted after a reload.

Decide:

- [ ] **Harmful DMs are sent and then flagged, not blocked** (threats and
      slurs aside, which C.2 blocks). This matches how posts and comments
      work (the text moderation only flags). Flagged DMs land in
      `/admin/reports` as "DM auto-flag". Say if you want DMs held back
      instead.

## Mobile (apps/mobile)

Run `eas` and `expo` commands from `apps/mobile`; `npm ci` once at the repo
root installs the app's packages too.

### Phase G.2: Ostracon+ perks and staff links (2026-12-24)

Needs migration 037, the G.2 website deploy, then a new build (it adds the
Literata font files; no new native module). On iOS and Android. Grant a test
account Ostracon+ from `/admin` first.

Settings › Ostracon+:
- [ ] Supporter: "Active", the perks, and each row opens its screen.
- [ ] Anyone else: "Coming soon" and nothing more. No price or link anywhere.

Profile:
- [ ] Edit profile › Profile colour: the banner, ring and badge change, by day
      and night, and on the website.
- [ ] Pin 3 posts from their menus: first on the profile, "Pinned". A 4th is
      refused. Unpin one.

Saved:
- [ ] Make a collection, rename it, add a post from its menu, take it out,
      delete the collection: the post is still in Saved.

Stories:
- [ ] Story stats, from your profile and your story: small numbers say "Fewer
      than 5".
- [ ] A chapter's palette button: each theme and font, day and night, bold and
      italic text too. Close and reopen the app: it stuck, and your place in
      the chapter is kept.

Drafts › Scheduled:
- [ ] Schedule a post, a thread part and a chapter: all three are listed. Edit
      one (its time stays), change one's time, cancel one (it's a draft now).

When it ends (remove the test account's Ostracon+, reopen the app):
- [ ] Plain profile, nothing pinned, collections read-only, no stats or
      palette button; text size and night still work. A scheduled post can be
      edited and cancelled, but not moved. Grant it again: it's all back.

Threads (fixed on the way):
- [ ] Edit a published part of a thread and save: it's still in its thread.

Staff links:
- [ ] As staff, tap a priority report push: the matching `/admin` page opens
      in the browser.
- [ ] From an ordinary account, tap an `/admin` link in a message: "This page
      isn't in the app".

### Phase F.39: profile tabs and threads (2026-12-24)

Needs a new build (no new native module) and the F.39 website deploy
first. On iOS and Android, at 320px wide and at the largest text size:

Profile:
- [ ] Tabs Posts · Stories · Reacted, equal widths, no sideways scrolling,
      no label cut off (a long one shrinks a little). Followers/Following
      tabs the same.
- [ ] "N communities" beside followers and following opens the list.
- [ ] The drawer has Drafts under Saved; it lists your drafts, and tapping
      one opens it in Write.

Write:
- [ ] Post / Story in the header; "Drafts" with your count under it (with
      words typed it asks first, and Save draft goes on to Drafts).
- [ ] "Add to a thread" (dashed) opens the sheet: Start a new thread, Your
      threads ("N parts · last … · Part N next"), Not in a thread. Picked,
      the chip is coral "<name> · Part N".
- [ ] More options: Title, and Part number (the next number, editable).
- [ ] Anonymous on, pick a thread: the same "Post as @you?" question.
- [ ] A Thread-mode draft from before F.39 opens as a Post with its thread
      picked.
- [ ] On your latest part (post screen, and the thread screen's last
      row): coral "Add part N" opens Write with the thread and part set.
      Not shown to others, or on earlier parts.
- [ ] A link to `/post/new?thread=…&part=…` (e.g. from the website) opens
      Write the same way.

### Phase F.38: design fixes (2026-12-24)

Needs a new build (no new native module) and migration 036 for reactions.
On iOS and Android, at 320px wide (an iPhone SE, or Android's smallest
display size) and at the largest text size:

Notifications:
- [ ] The filter chips sit on their own row and scroll sideways; the
      two-ticks button in the top bar says "Mark all read" to VoiceOver /
      TalkBack, is dimmed with nothing unread, and marks all read with a
      toast. The heading isn't cut off, and nothing overlaps.

Write:
- [ ] Every switch (Allow comments, reposts, reactions, Content warning,
      Sensitive, NSFW, Post anonymously) looks like Night in the drawer:
      coral when on, a knob that moves across. Tapping the row's words
      toggles it too; a disabled one is dimmed.
- [ ] One chip above the text, "<your name> · Public ▾", and no line under
      Send. It opens "Post as" (switch account, Add another account) and
      "Who can see it" together; picking an audience changes the chip.
      Anonymous: "Anonymous · Public ▾", no other accounts, Followers and
      Mutuals unavailable.
- [ ] Settings switches (notifications, privacy) and the drawer's Night
      switch look the same.

Elsewhere:
- [ ] Bottom nav: the current tab's highlight is a circle, not a rounded
      square (Android especially). The main button is unchanged.
- [ ] Start a community: the picture spot is a dashed tile with a photo
      icon (no "?"); tapping it or "Add a picture" picks one.
- [ ] Your profile with no photos: the dashed Add photo tile shows. Another
      account with no photos: nothing at all between the bio and the tabs.

### Phase F.37: the app stands on its own (2026-12-19)

Needs a new build (no new native module, so a development build just
reloads) and the F.37 site. On iOS and Android:

Bars:
- [ ] Open Settings and each of its pages, a profile, a post, a community,
      search, followers, a story's contents, Help and Appeals: Back and a
      title on top, the bottom nav below, nothing hidden behind it.
- [ ] Gone in Write, New message, Report, Add account, a chapter and the lock
      screen; back when you leave.
- [ ] Tap a field (a comment, a message, search, Edit profile): the nav goes,
      the field sits right on the keyboard, and the nav comes back after.
- [ ] From a post, tap Home, Connect and Messages: each opens its tab once
      (Android's Back doesn't return to the post).
- [ ] Open a conversation: Messages is highlighted and the main button is New
      message.
- [ ] With VoiceOver or TalkBack, the current tab, bell and search say
      "selected".

Your profile:
- [ ] Tap the avatar: no Back, the avatar highlighted. Scroll down in each of
      your tabs and tap it again: back to the top.
- [ ] Open your profile from one of your posts: Back is there.

Show NSFW posts:
- [ ] Turn it on: the question comes first; Cancel leaves it off. Turn it on
      and NSFW posts appear; off, and they're gone from Feed, Connect and
      your profile at once. The website's switch agrees.
- [ ] On an account with no date of birth, the row asks for it.
- [ ] `APP_NSFW=off`: the row is gone.

Web-only settings:
- [ ] Set `APP_WEB_ONLY_SETTINGS_IOS=nsfw`, restart the site, leave the app
      and come back: the row says "Change this on the website" and opens it,
      on iOS only. Empty it again: the switch is back.

No website:
- [ ] Settings › Terms of service and Privacy policy; the links in Help, at
      sign-in, in setup and in a community without rules: all in the app.
- [ ] Airplane mode: the Terms still open and say they couldn't be checked.
- [ ] Sign-in › Trouble signing in?: an answer and an email button.
- [ ] A suspended test account: Contact support sends a message, and Appeal
      still works.
- [ ] A link to an ostracon.app post in a post or bio opens in the app; a
      link to another site opens the browser.
- [ ] As staff: the drawer has no Admin. A report push opens "This page isn't
      in the app"; use the website for moderation.

### Phase F.36: robustness fixes (2026-12-18)

Needs a new build, and the F.36 site with migrations 033 and 034.

- [ ] The drawer and the foot of Settings show "Ostracon 0.6.0 · <commit>",
      the commit the build was made from.
- [ ] Change a setting, close and reopen the app: it stuck.
- [ ] Open a chat and Notifications, and Mark all read: the counts clear.
- [ ] React in airplane mode, then again online: the counts come right.
- [ ] Hot, then mark one of its posts sensitive: gone, also after a restart.
- [ ] Scheduled chapter: still says when it's due, and opens for editing.
- [ ] Sign out everywhere: no more pushes for that account on any phone.

### Phase F.35: drafts and anonymity (2026-12-18)

Needs the F.35 site and migration 031.

- [ ] Open a saved chapter draft: "Story" shows with no switcher, and the
      story can't be changed. A saved post draft offers Post and Thread only.
- [ ] A draft in a community you've since left keeps it; publishing says why
      it can't go up.
- [ ] Edit a live named post, turn on Anonymous: the question appears first.
- [ ] Edit a post in the app and on the web at once: the second save says
      "This post changed. Reload to see the latest." and keeps your words.
- [ ] Follower counts, follow lists and comment likes look right after
      migration 032.

### F.34: app parity and profile privacy (2026-12-18)

**Needs a new development build** (`expo-clipboard` is a native module),
migration 030 and the F.34 web deploy.

- [ ] **Two-step on:** Settings › Security: the QR code scans, Copy key
      pastes into an authenticator, a wrong code is refused, the right one
      turns it on. Cancel, then start again: works.
- [ ] **Two-step off:** asks for a current code; a wrong one is refused.
- [ ] **Tags:** with adult content off, add "kink": it lists as "Hidden
      tag"; tap to show, tap to hide; set it to Show and it goes. The
      website shows the same list.
- [ ] **Mutuals only:** the switch and its line read as on the web; photos
      and Reacted from a mutual, a follower and a stranger.
- [ ] **Notifications:** one row per post with one, two and three emoji
      (iOS and Android, largest text). The push still names one reaction.
- [ ] **Warnings:** warn a test account: the sheet shows the rule and
      note; "I understand" clears it here and on the web. An age check
      opens Support with the reason picked.
- [ ] **Write:** Thread's "Part #" fills in from a thread chip, saves and
      reloads on edit; tag suggestions fill in, never explicit ones.
- [ ] **Links:** a tag link and a Settings › Security link open in the app.

### F.33: reactions rework, part 2: the screens (2026-12-16)

No new build (no native changes); runs from Metro on the F.19+ dev build.
Needs migration 029 and the F.32/F.33 web deploy.

Reaction bar:
- [ ] A post with no reactions: 🫂 😔 ❤️ dashed and faint, then the add
      button; tapping a starter reacts (light haptic).
- [ ] One or two kinds: those with counts first, then starters.
- [ ] Your reaction in the top three fills coral-tint; outside it, a fifth
      coral pill with its count before the add button (another account
      sees four).
- [ ] Tap yours: removed; tap another: switched. In airplane mode the
      change rolls back with a toast.
- [ ] On a 320pt-wide device (iPhone SE) at the largest text size
      (iOS and Android), five pills with "1.2k" stay on one line.

Picker:
- [ ] The add button opens "React": six groups, 48pt cells, yours
      highlighted; tapping it removes it.
- [ ] Sensitive post: Support and Relate only, with the "<name> marked
      this post sensitive..." note (anonymous: the generic note).

Who reacted:
- [ ] Long-press the bar (feed, post screen, chapter reader) or the post
      menu's Who reacted: opens on All; rows show the emoji at the right.
- [ ] Swipe All / emojis / Comments / Reposts. From a repost count it
      opens on Reposts and stays there once the tabs load.

Sensitive and the "heavy one" sheet:
- [ ] Write: "Sensitive" under Content warning (Post, Thread) and on
      Story chapters; off by default; a draft or edit reloads it.
- [ ] A sensitive post: "· ♡ Sensitive" in the meta line, no repost
      button.
- [ ] "kms" with Sensitive off: "This sounds like a heavy one". "Need help
      now?" opens Help with the crisis lines first; back from Help, the
      sheet returns.
- [ ] "Keep writing" keeps the text; "Mark sensitive and post" and "Post
      as is" both post (sensitive or not). No crisis panel after.
- [ ] The same for an edit, publishing a draft, scheduling and a chapter.
- [ ] Comments and messages with "kms" still show the crisis panel.

Notifications:
- [ ] "<name> reacted 🫂 to your post" with 🫂 in the circle, grouped by
      post and emoji as before.

### F.32: reactions rework, part 1 (2026-12-16)

No new build (no native changes); runs from Metro on the F.19+ dev build.
Needs migration 029 and the F.32 web deploy first: an app from before F.32
can't read the new reaction summaries. The screens and their checks are
F.33's (above).

### F.31: Post, reports, chapter reposts, scheduled quotes (2026-12-16)

No new build (no native changes); runs from Metro on the F.19+ dev build.
Needs migration 028 and the F.31 web deploy first.

- [ ] **Post, not Vent**: Write shows Post / Thread / Story, with "Share
      an update or vent" under the header on Post.
- [ ] **Reports**: Spam and Personal information sharing need no details
      ("Details (optional)"); Harassment still asks for 15 words.
- [ ] **Chapter reposts**: Add chapter on a story whose last chapter has
      reposts off: Allow reposts starts off. Picking a story from the
      sheet does the same; a story with no chapters starts on.
- [ ] **Scheduled quote**: when a scheduled quote is moved back to drafts
      (see Web), the notification opens the draft in Write, and the push
      shows no post text.
- [ ] **Ostracon+** isn't sold in the app (Settings › Ostracon+ since G.2);
      supporter badges still show.

### F.30: privacy and sharing fixes (2026-12-16)

No new build (no native changes); runs from Metro on the F.19+ dev build.
Needs the F.30 web deploy first.

- [ ] **Anonymous from Followers**: Write, Who can see it › Followers,
      turn on Post anonymously. The sheet offers Public / Link only /
      Cancel; nothing changes until you pick. The line under the send
      icon reads "Anonymous · Public" (tap it: Who can see it opens).
- [ ] **Anonymous to Thread or Story**: an anonymous vent, tap Story:
      "Threads and stories show your name. Post as @you?" Cancel keeps it
      anonymous; Switch names it.
- [ ] **Resumed draft**: a draft saved with reposts off (here or on the
      web) opens with Allow reposts off and publishes that way.
- [ ] **Chapter**: a new chapter with Allow reposts off publishes off
      (check from a second account).
- [ ] **Quote draft**: a saved quote draft opens with the quoted card; X
      takes it off. Publish one whose original stopped allowing reposts:
      the sheet offers "Post without the quote" / Cancel.
- [ ] **Settings**: the lines under "Who can message me" and "Make my
      profile private" match the website's; Link only in Write shows
      "Anyone with the link who is signed in can read it, and links can
      be forwarded."

### F.29: Saved's count and empty state (2026-12-16)

No new build. Needs the F.29 web deploy (for `total`). Saved with more
than 20 saved posts shows the full count straight away ("105 posts
bookmarked", not "20+ saved"); if your newest saved posts were all deleted,
the list skips past them instead of saying you've saved nothing.

### F.28: communities, moderation, appeals and threads (2026-12-15)

No new build (no new native modules or app.json changes), so it runs from
Metro on the F.19+ dev build. Needs migration 027 and the F.28 web deploy
first.

- [ ] **Start a community**: Connect › Start a community (at the end of the
      list). Add a banner and a picture (a refused image says why), name
      (the web address fills in), description, topic, who can join, rules.
      Start community: it opens, you're the owner, and the website shows
      the same.
- [ ] **Manage** (About › Manage community, as owner, admin or moderator;
      members don't see it): Settings saves every field and the images;
      Rules adds, reorders and removes rules; Members and requests:
      approve and decline a request (they're told), make someone a
      moderator, remove someone, ban with a reason, unban; as owner, Make
      owner on a moderator (you stay an admin). A moderator can't change
      an admin's role.
- [ ] **Reports and Analytics**: Reports lists the community's reported
      posts and comments; Resolve (with a note) and Remove post / Remove
      comment work, and the website's queue matches. Analytics shows the
      same numbers as `/connect/:name/analytics`.
- [ ] **Remove from community**: in a community you run, someone else's
      post menu has "Remove from community" and their comments "Remove
      comment".
- [ ] **Delete community**: only the owner can (Manage › Delete community,
      asks first); it goes back to Connect.
- [ ] **Appeals**: suspend a test account. The restricted screen's "Appeal
      this decision" opens Appeals in the app (not the website): the
      decisions, each opening its form; 20 to 1,000 characters; a second
      appeal is refused. Signed in normally, Settings › Appeals opens the
      same; a "moderator took action" notification opens it too.
- [ ] **Threads**: open a post in a thread: the thread box (Part N · M
      posts, Previous, Next, Follow thread); View thread lists the parts
      in order. Links to `/profile/:user/series/:slug` open it in the app.
- [ ] **Decision: Your stats.** The website's `/profile/analytics` (Settings
      › Your stats) is the one signed-in page the app still doesn't have
      (apart from Admin, the NSFW switch and Ostracon+). Say if it should
      be next; it needs a stats route and one screen.

### F.27: writing and reading: formatting, story editor, Saved, Help (2026-12-14)

No new build (no new native modules or app.json changes), so it runs from
Metro on the F.19+ dev build. Needs migration 026 and the F.27 web deploy
first.

- [ ] **Formatting**: in Write, tap into the text: a bar with Bold, Italic,
      Strikethrough and Spoiler sits above the keyboard. Select a word and
      tap Bold: it's wrapped in `**`; tap again to unwrap. Post: the post
      (here and on the web) shows it bold. A `||spoiler||` shows as a dark
      block until tapped. Edit the post: the markers come back as typed.
      Chapters and threads the same; comments stay plain text.
- [ ] **New story**: Profile › New story (or Write › Story › Start a new
      story) opens the full form: cover and its alt text, title, blurb with
      its count, status, content warning, NSFW, community. Create: Write
      opens on chapter 1 with the story picked.
- [ ] **Edit story**: on your story's contents page, Edit story. Change the
      title and blurb, Save story: the contents page shows them. Move a
      chapter up and down with the arrows (the web shows the new order);
      Edit opens it in Write; Delete asks first; Add chapter opens Write;
      Delete story asks first and returns to your profile.
- [ ] **Saved**: Profile › Saved (or Saved in the drawer) lists
      what you've saved, newest first, the same as the website; tap one to
      open it; unsave it from its menu, come back: gone.
- [ ] **Post to… a community**: the entry shows your photo and "Posting as
      @you"; it opens Write with the community picked. In a
      moderators-only community, a member who isn't a moderator doesn't
      see the entry, and the community isn't offered in Write's picker.
- [ ] **Help**: the drawer's Help and Settings › Help and support open the
      app's own Help screen: crisis lines first (tap one to call or text),
      the questions open and close, the Privacy Policy and Terms open the
      website. Send the contact form: the message arrives at
      support@ostracon.app with Reply-To you.
- [ ] **Date of birth**: Settings › Profile. An account without one sees
      day / month / year and can save once (under 21 refused, with the
      reason); afterwards the date shows with "Contact support", which
      opens Help with the reason picked.

### F.26: add people to a group chat (2026-12-11)

No new build (no native modules or app.json changes; version 0.6.0), so it
runs from Metro on the F.19+ dev build. Needs migration 025 and the F.26 web
deploy first.

- [ ] **Add people**: a group's options › Add people opens the New message
      screen as "Add people" (no group name, no first message; people already
      in the group aren't listed). Pick two, send: the toast says the
      invites went, and the screen closes back to the chat. When one
      accepts, "<you> added <name>" appears in the chat (live) and in the
      inbox. Someone who doesn't take messages from you is named with the
      reason. Android's back button and the X close it.

### F.25: profile photos, leave group, Reacted, suspended page (2026-12-11)

No new build: no new native modules (the photo picker is the one the app
already has), so it runs from Metro on the F.19+ dev build. Needs migration
024 and the F.25 web deploy first.

- [ ] **Profile photos**: your profile › Photos › Add photo: pick one, add
      alt text, Add photo ("Checking your photo…"). Edit photos: reorder
      with the arrows, Add alt text, delete (asks first). Tap a thumbnail
      and swipe sideways through them; VoiceOver / TalkBack reads "Photo 2
      of 3" and the alt text. A refused photo says which rule it broke.
- [ ] **Report a photo**: on someone else's profile, open a photo, the flag
      at the top › pick a reason › Send.
- [ ] **Reacted**: someone else's profile has a Reacted tab unless they
      turned off Settings › Privacy › "Show posts I've reacted to" (the
      same switch is in the app's Settings).
- [ ] **Leave group**: a group's options › Leave group › Leave: back to the
      inbox with "You left the group"; the others see "<name> left".
- [ ] **Suspended page**: suspend a test account with a rule and a note in
      Admin: the app's suspended page says "…for breaking a rule: <rule>"
      and shows "Moderator's note: …", as the website does.

### F.24: first run, muted words, app gaps, parity pass (2026-12-11)

No new build: no native modules or app.json changes (version 0.6.0 as
before), so it runs from Metro on the F.19+ dev build. Needs migration 023
and the F.24 web deploy first.

- [ ] **First run**: a new account, after setup, opens Welcome (no swipe
      back; its own buttons leave). Join and Follow work; "Go to your feed"
      opens Following, "Go to Discover" Discover.
- [ ] **Muted words**: Settings › Muted words: add, pick Forever / 24 hours
      / 7 days, remove. The same list as on the website; the feed, search
      and notifications drop matching posts after you come back to them.
- [ ] **Story cover**: Write › Story › Start a new story has Add cover with
      "Cover alt text"; your story's page has Add / Change cover. The image
      goes through the upload check; VoiceOver reads the alt text on the
      cover. Profile › Stories (your own) has "New story".
- [ ] **Edit a comment**: your comment's options › Edit, change it (type @
      for suggestions), Save: "· edited" shows on the website too.
- [ ] **Edit a post**: your post's options › Edit opens Write; Save as
      @handle; closing asks "Discard your changes?".
- [ ] **Parity pass**: settings rows (value and ›, Muted words, Sign out),
      sign-in (code submits itself at 6 digits, 30s resend), setup ("Make it
      yours.", live username check), lock ("Welcome back."), suspended and
      under-21 pages, the community page (banner, Posts / Rules / About),
      profile buttons, story contents and reader, inbox request cards,
      conversation header, notifications (type icons), search (story
      covers, privacy note).

### F.23: Hot tab, reposts and quotes, mentions, images (2026-12-11)

No new build: no native modules or app.json changes, so it runs from Metro
on the F.19+ dev build. Needs migration 022 and the F.23 web deploy first
(the app's repost, mentions and Hot calls go to the new routes).

- [ ] **Feed**: Following / Hot / Discover; Hot has its note and fills
      from recent reactions and comments.
- [ ] **Post cards**: "<name> reposted", "· in <community>", the lock and
      "Followers", "· edited", quote cards, @mentions as coral links.
- [ ] **Repost button**: Repost / Quote post / Cancel; again to undo. On
      your own post only Quote post. Write with a quote shows the original;
      the X takes it off. "Allow reposts" switch (greyed out unless public
      and named).
- [ ] **Share button**: the system share sheet with the ostracon.app link.
- [ ] **@-autocomplete** in Write and the reply box.
- [ ] **Images**: tap a message photo, story cover, banner, profile photo
      or community cover: pinch, double-tap, pan, swipe down, Android back.
      Send a photo with alt text (the sheet before sending): ALT badge,
      TalkBack/VoiceOver read it.

### F.22: app shell: splash, top bar, side drawer, new message (2026-12-11)

**A new build is needed for the splash** (app.json changed: the splash
image and its colour are native). Everything else runs from Metro on the
F.19+ dev build. Needs the F.22 web deploy only for the website pages
the drawer opens (Help, Admin).

- [ ] **Splash**: night charcoal (#171513) with the logo and "Ostracon"
      under it, centred, in both day and night phone settings. It goes as
      soon as the first screen shows (no blank paper in between). On
      Android 12+, check nothing is cut off by the round icon mask.
- [ ] **Top bar** on Home (Feed), Connect, Messages and Notifications: the
      logo (opens the drawer), the page name, search, and the bell with a
      coral dot when unread (no bell on Notifications). Screens opened on
      top (a post, a profile, Settings) keep Back and their title.
- [ ] **Side drawer**: from the logo, or a swipe in from the left edge on
      the four tab screens. Avatar, name and @handle; other accounts with
      unread counts (tap to switch); Add another account; a line; Your
      profile, Settings, Help (the website), Lock Ostracon (only with a
      PIN), Night, Admin (staff only, the website); at the bottom Need
      help now?, Sign out of @handle and "Ostracon 0.6.0". Closes with a
      tap outside, Android's back button and a swipe left. **No Ostracon+
      item in the drawer** (it's in Settings since G.2).
- [ ] **Bottom nav**: Home, Connect, the main button, Messages, your
      avatar (opens your profile). **The main button shows on Android now**
      (it was placed below the bar): tap it at its top edge, its middle
      and its sides; each opens Write (New message in Messages).
- [ ] **Connect**: a "Search communities" field (opens Search on
      Communities), then Joined / Discover with the topic button at the
      end of the tabs on Discover.
- [ ] **Notifications**: the filters with Mark all read at their end,
      under the top bar.
- [ ] **New message** (main button in Messages): a full-screen modal like
      Write: X, "New message" / "New group", send; To with chips,
      suggested people (who you follow), search, Group name from two
      people, the first message at the bottom above the keyboard. Send
      opens the conversation with the message in it. A profile's message
      button opens it with that person already picked.
- [ ] **Reactions**: four equal pills across the post, each with a faint
      border; yours fills coral. Under them "9 comments · Reply"; Reply
      opens the post with the keyboard up in the reply box.

### F.21: app shell, Write header, keyboard, Connect, profile communities (2026-12-10)

**No new native module**: the keyboard handling is plain JavaScript (React
Native's own KeyboardAvoidingView does nothing on edge-to-edge Android, so
fields were going under the keyboard there). The F.19 dev build runs it
from Metro as it is; a store build needs only the usual rebuild. Needs the
F.21 web deploy (draft tags, the Communities tab).

- [ ] **Bottom nav**: Home, Communities, Notifications and Messages as
      icons (the current one on a sand circle, a coral dot for unread), and
      a 64px coral main button breaking through the top, ringed in the
      bar's colour. Tap it anywhere: Write. On the Messages tab its icon is
      message-plus and it opens New message. The Messages top bar has no
      pencil. Check the whole circle is tappable on Android (its top edge
      too).
- [ ] **Write header**: X, then Vent / Thread / Story pills (the picked one
      in ink), then a coral send circle. No "Write" or "Draft" title, no
      text buttons. With VoiceOver/TalkBack the send button says "Post as
      @handle" or "Post anonymously" ("Schedule as…" when scheduled).
- [ ] **Closing with words**: type, then X (and on Android the back
      button): Save draft / Discard / Keep writing. Save draft goes to
      Drafts; Discard closes; Keep writing stays. With nothing typed, X
      closes at once. After posting or saving, nothing asks. On iPhone, a
      swipe down with words in it must not lose them: note whether it shows
      the same sheet or just springs back (both are fine; tell me which).
- [ ] **Locking with words**: with a PIN set, type something and let the
      app lock: the lock screen shows (the composer doesn't hold it up).
      After unlocking, tap the main button: Write still has the words.
- [ ] **Write options**: Post anonymously, Allow comments (People can reply /
      Reactions only), Content warning as a switch (its words appear when
      on), NSFW; a word count under the text.
- [ ] **Draft tags**: carry on with a draft from Drafts: its tags show and
      can be changed (the field used to be locked). Save, open it on the
      website: the same tags.
- [ ] **Keyboard, Android especially**: no field or button goes under the
      keyboard. Try: Write (the text as it grows, Content warning, Tags at
      the bottom), a post's reply box, a chat, Settings › Profile, Settings
      › Muted tags, Delete account, sign-in (email and code), setup, a
      report, New message, the schedule and new-story sheets. Moving from
      one field to another with the keyboard up keeps the new one in view.
- [ ] **Send buttons**: the reply box on posts and the chat box end in a
      44px coral circle (sand while empty).
- [ ] **Tabs**: Home (Following / Discover), Messages (Chats / Requests ·
      N), Connect and profiles use underline tabs with a coral line, as on
      the boards.
- [ ] **Connect**: Joined and Discover. Discover has one "All topics"
      button: a sheet of Venting, Stories, Small wins. Its rows have Join /
      Request (Joined / Requested once done).
- [ ] **Profile › Communities**: on your own profile, every community
      you're in; on someone else's, only what you may see (an NSFW one only
      with the opt-in on the website; nothing when either of you blocked
      the other). Admin / moderator shows on the row.

### F.20: speed: cached screens, new-posts pill, scroll kept (2026-12-10)

Every screen you've seen opens from a copy at once and refreshes behind it.
The copy is kept on the phone across restarts, one file per account in the
app's documents folder (`expo-file-system`, already in the F.19 build: **no
new native module**), except messages and conversations, which stay in
memory only. Signing an account out (or "Sign out everywhere" on the web,
once the app notices the session is gone) deletes that account's copy.

- [ ] **Ship it**: if your installed build already has F.19's
      `expo-file-system`, an OTA update (`eas update`) is enough; otherwise
      build as for F.19.
- [ ] **Try it on a phone** (a slow network makes the difference obvious:
      iOS Settings → Developer → Network Link Conditioner, or Android
      emulator → Cellular → network type):
      1. Home: scroll Following, switch to Discover and back: instant, and
         Following is where you left it.
      2. Tap a post: it's there at once, comments follow. Back: the feed
         hasn't moved.
      3. Post from another account you follow while the feed is open: the
         "N new posts" pill shows and the list doesn't move; tap it (or pull
         to refresh) and it scrolls to the top with the new post.
      4. Open Messages, a chat, a profile (switch its tabs), Notifications,
         a community and a search; leave each and come back: all instant,
         each tab and list where you left it.
      5. Force-quit and reopen the app: the feed shows straight away (no
         spinner), then updates quietly. Messages load fresh after a restart
         (they're never written to the phone).
      6. Sign out of an account and sign back in: nothing from before shows
         until it loads (the copy was deleted).

### F.19: profiles: uploads, banner, bio, drafts, reacted (2026-12-10)

Photo uploads (avatars, banners, DM photos, voice notes) now send the file's
bytes with `expo-file-system`, a **new native module**, so they need a new
build: an OTA update isn't enough. Voice notes from the app (M4A) were also
refused by the server before; they're accepted now.

- [ ] **Do the web's F.19 step first** (the two Coolify variables).
- [ ] **Build** from `apps/mobile`: `npx expo prebuild -p android --clean`
      and `-p ios --clean` (or `eas build --profile development` / your
      release profile). `npm run check:native` lists `expo-file-system` as
      autolinked.
- [ ] **Try it on a phone**: change your photo and banner, try a big or
      unsupported image (the message says why), edit your bio and see it on
      your profile straight away, switch tabs back and forth (no reload),
      save a draft in the composer, finish it from the Drafts tab on the web
      (drafts sync), and send a DM photo and a voice note.

### F.17: release build opened on "Need help now?" (2026-12-09)

Cause: the root layout's guarded screens had no `redirectTo`, so at launch
(signed out, or locked) Expo Router replaced the guarded feed with the first
open root route in its own order (shortest name first): `help`. Nothing was
under it, so its X (`router.back()`) did nothing. It was in every build since
F.1, not only release, and not from a missing native module (prebuild links
all 28). Now every guarded screen redirects to the current gate's screen,
and every modal and sheet closes with its X, Android's back button and a
swipe down (sheets on both platforms; modal screens swipe natively on iOS).

Build it: from `apps/mobile`, `npx expo prebuild -p android --clean`, then
`cd android && ./gradlew assembleRelease`; install
`android/app/build/outputs/apk/release/app-release.apk` (uninstall the old
one first: `adb uninstall app.ostracon`). Release APKs from Gradle are signed
with the debug key: fine to sideload, not for the Play Store (use EAS).

- [ ] **Launch, signed out**: the app opens on "Welcome to Ostracon" (sign
      in), not "Need help now?". "Need help now?" isn't reachable from there
      unless you ask for it.
- [ ] **Launch, signed in, no PIN**: opens on the feed. Kill the app and
      reopen: the feed again.
- [ ] **Launch, signed in, with a PIN**: opens on the PIN screen; its "Need
      help now?" opens the crisis panel, and its X, Android's back button
      and a swipe down on its top bar each return to the PIN screen.
- [ ] **Lock while open** (PIN set, background the app past the timeout):
      the PIN screen shows, not "Need help now?".
- [ ] **"Need help now?" from the avatar menu and from Settings**: opens,
      and closes with the X, Android's back button and a swipe down on the
      top bar.
- [ ] **Sheets close three ways** (X at the top right, back button, drag the
      handle down; a short slow drag springs back): the account menu (tap
      your avatar), a post's ⋯ menu, "Post as", the composer's "Who can see
      it", "Post in" and "Schedule", Settings > Security > Set a PIN, and in
      a chat the GIF and voice sheets.
- [ ] **Modal screens close** with the X, back button and (Android) a swipe
      down on the top bar: Write (the draft is cleared), Report (also its
      "Done" after sending), Add account.
- [ ] **Composer crisis panel**: write a post with self-harm language; the
      panel shows with an X at the top that closes the composer, and "See
      your post" still works.
- [ ] **Two-step and Terms prompts** (a request refused mid-session): the
      prompt has an X at the top; it, "Not now", the back button and a swipe
      down all close it.
- [ ] **Cold-start links**: with the app closed, open a post link and a
      push for a message: Back goes to the feed, not nowhere.

### F.18: reactions, who reacted, one name (2026-12-10)

Needs the web F.18 deploy and migration 019 (see Web). A development build
is enough (no new native modules).

- [ ] **Reactions** on the smallest phone you have (or an iPhone SE / 320pt
      simulator), with large text too: a post's four reactions sit on one
      line as icon and count (no labels), under a thin line; "N comments"
      (or "Comments off") is its own text line below. Pick Hug, then Same:
      only Same stays lit; tap it again to remove it.
- [ ] **Long-press a reaction**: the sheet opens on that tab; swipe left and
      right between Comments and each reaction (tabs follow), and tap a tab
      to jump. Scroll a long list to load more. Tap a person: their
      profile opens. Someone you blocked or muted isn't listed.
- [ ] **One name**: with a display name set on another account, the feed,
      comments ("Replying to" too), notifications, chats (group senders),
      new-message picker, followers lists, blocked/muted list, search,
      story pages, the account switcher and the composer's "posting as"
      chip show only that name; their profile screen still shows the
      @handle small under it.

### F.16: comment likes through the route, shared modules (2026-12-09)

The app likes and unlikes comments with `PUT`/`DELETE
/api/comments/:id/reactions` (WEB-CHANGES #20) and leaves every server-only
settings key out of its saves (#21). The modules it used to copy from the
web now come from `packages/shared`. Needs a web deploy with F.14 (the F.15
push) for `EXPO_PUBLIC_API_URL`; a development build is enough.

- [ ] **Comment likes in the app** (A on the phone, B on the website or a
      second account; a post with comments from both):
  - [ ] A likes B's comment: the heart fills and the count goes up at once
        and stays right after pulling to refresh and after reopening the
        post. B gets "liked your comment" once (on the website's
        notifications); liking, unliking and liking again doesn't send a
        second one.
  - [ ] A unlikes it: the heart empties, the count goes down, and stays so
        after a refresh. The same like on the website matches.
  - [ ] A likes their own comment: allowed, nobody is notified.
  - [ ] B blocks A (or A blocks B), then A taps the like on B's comment: the
        heart springs back and the toast says "You can't like this comment:
        one of you has blocked the other."
  - [ ] B deletes a comment while A has the post open; A taps its like: the
        heart springs back and the toast says "This comment isn't here any
        more, so it can't be liked." (Unliking a removed comment still
        works.)
  - [ ] An anonymous post's "Anonymous · author" comment can be liked even
        with a block between A and its author, and the author is told only
        that someone liked it.
  - [ ] Tap the heart quickly many times: no error, and the count after a
        refresh matches the heart. (More than 20 likes a minute shows "That's
        a lot at once…".)
- [ ] **Settings still save** (Settings: blur, who can message, a push
      switch), and reload: they stick; no "Couldn't save".
- [ ] **Smoke test the moved rules**: the feed, a story chapter (text size
      Aa), search with highlights, the messages inbox, notifications, a
      report, writing a post with a content warning, and the Terms screen
      all look and behave as before.

### Before anything: one-time setup

- [ ] `npx eas-cli@latest login`, then `npx eas-cli@latest init` in
      `apps/mobile`. It writes the EAS project id into `app.json`
      (`extra.eas.projectId`); also put it in `.env` as
      `EXPO_PUBLIC_EAS_PROJECT_ID`.
- [ ] Build and install a development build on a phone:
      `npx eas-cli@latest build --profile development --platform ios`
      (and/or `android`), install it from the link, then `npx expo start`.
- [ ] The app talks to the web server's routes only: delete
      `EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS` from any EAS environment if it's
      still there (your `.env` no longer has it). `EXPO_PUBLIC_API_URL` must point at a
      web deploy with F.10 and E.7 (migrations up to 017) for everything
      below; F.13's checks need F.12 and the comment like needs F.14.

### F.1 Setup and sign-in

- [ ] **Sign in**: enter your email, get the code, type it in. A new email
      goes to Set up your profile; an existing one goes straight in.
- [ ] **Setup**: username (try "ab": too short; "admin": refused by the
      server too; a taken one: "taken"; 30 characters is fine), display name
      (optional; something the moderation refuses shows under the field),
      date of birth, bio, the Terms box. A date of birth under 21 shows
      "Ostracon is for adults 21 and over" (and the database refuses it).
- [ ] **Updated terms**: with an account that accepted an older version,
      the app shows "We've updated our Terms" before anything else.
- [ ] **Two-step**: an account with an authenticator set up on the website is
      asked for the 6-digit code after the email code.
- [ ] **Suspended / banned** accounts see the restricted page with the
      appeal link.
- [ ] **Multiple accounts**: from the avatar (top right) › Add an account,
      sign in to a second and a third. Switch between them from the avatar
      menu; the screen reloads as the other account. The other accounts'
      unread counts show in the menu (and a coral dot on the avatar). A
      sixth account is refused. Sign out of one from Settings › Signed-in
      accounts; the most recently used other account becomes current.
- [ ] Force-quit and reopen: you're still signed in to all of them, on the
      account you last used.
- [ ] **PIN lock**: Settings › Security › Set a PIN (4–6 digits; 1111 and
      1234 are refused). Background the app for 30+ seconds and come back:
      it asks for the PIN. Five wrong tries wait a minute. Switching to an
      account with a PIN asks for that account's PIN. "Forgot PIN? Sign
      out" signs that account out of this phone only.
- [ ] Day and night: switch the phone to dark mode; the app follows
      (lamplight palette). Check the coral accent is only on the logo,
      Write button, picked items and focus rings.
- [ ] Larger text: set the phone's text size to the largest; screens stay
      usable (text wraps, buttons grow).

Decide:

- [ ] **PIN on the app is per device** (web change #4). OK, or do you want
      the server PIN shared with the web?

### F.2 Feed, post and write

- [ ] **Home** opens on the tab you last picked (or Following once you follow
      5+ people or have joined a community, else Discover). Switch tabs, quit,
      reopen: it remembers. Pull to refresh; scroll to the end to load more.
- [ ] **New posts banner** (Following only): with a second account you
      follow, post something. "1 new post" appears; tap it to reload.
- [ ] **Post cards**: author (one name: display name, else @handle; or "Anonymous"), time,
      community, the "Story · Ch. 4" / "Thread · …" line, title, text (long
      posts cut with "Read more"), reactions and the comment count.
- [ ] **Content warning**: a post with a CW shows "Content warning: … · Tap
      to read"; with "Open CWs automatically" on it's open. Your own posts
      are never collapsed.
- [ ] **NSFW**: with Show NSFW posts off, NSFW posts never appear in the
      app. With it on, they appear blurred ("Marked sensitive · Tap
      to show") unless Blur NSFW is off. (The switch is in the app since
      F.37.)
- [ ] **Reactions**: a vent shows Heard/Hug/Same/Strength; a thread or
      chapter Loved it/Gripping/Beautiful/More please; an NSFW post Hot/Into
      it/Wow/Encore. Tap: it fills coral with a light tap feel; tap another:
      it switches; tap yours: it's removed. On a post with reactions off,
      tapping says "Reactions are off". Icons only, no emoji.
- [ ] **Comments**: open a post, comment, reply to a comment (the box says
      "Replying to @x"; replies are indented, one level only; replies have no
      Reply button). The box shows your avatar and "Reply as @you". On your
      own anonymous post it says "Reply as Anonymous · author" and your
      comment shows as "Anonymous · author". Like a comment (needs the F.14
      app change above). Delete your own (its replies go too). A post with
      comments off shows "Comments are off" instead of the box.
- [ ] **Write** (coral button): Vent / Thread / Story. The chip shows
      "@you · tap to switch account" (with 2+ accounts); tapping it and
      picking another account reloads as that account and reopens Write with
      the text kept. Anonymous changes the chip to "Anonymous · only you and
      staff know" and limits "Who can see it" to Everyone / Link only.
      Comments off, a CW, Mark NSFW, a community, tags. The Post button's
      VoiceOver/TalkBack label is "Post as @you" or "Post anonymously".
- [ ] Thread: name it (your recent thread names are chips). Story: pick one
      of your stories or start a new one; the chapter goes at the end.
- [ ] Schedule (Ostracon+ only): with a supporter account, pick a preset or
      a day and time; the button becomes "Schedule". Check it publishes at
      that time (needs the web's publish-scheduled cron). With a free
      account there is no Schedule row at all.
- [ ] Tags: "kink" (or any explicit tag) is refused with the web's message.
- [ ] **Crisis panel**: post a self-harm phrase. The post is published and
      the app shows "You don't have to go through this alone" with Lifeline,
      findahelpline.com and 000 (tap to call). Same after such a comment.
- [ ] **Report / mute / block** from a post's "…": report the post (reasons;
      15 words needed except "I'm worried about this person"), Mute @x (their
      posts disappear from the list), Block @x (asks first), Report @x. A
      "worried" report shows the crisis panel after sending. Anonymous posts
      offer no mute/block/report-user. Your own posts offer Delete.

### F.3 Stories

- [ ] Open a story from a chapter's "Story · Ch. N" line (or a profile's
      Stories). The contents page shows the cover (or a title card),
      author, status, chapter count, reads, followers, the CW, the blurb and
      the chapters with "N min read".
- [ ] "Start reading" on a story you haven't opened; read half a chapter,
      go back: it says "Continue reading · Chapter N", the chapter is
      highlighted "Where you left off", and tapping it reopens at the same
      place. Finish a chapter (scroll to the end): it gets a tick, and
      Continue moves to the next.
- [ ] Reader: the thin coral bar at the top fills as you scroll. "Aa" steps
      Small → Medium → Large and is remembered. The moon/sun switches night
      and day. Reactions (the Story set) and "Comments (N)" at the end; "Next:
      Chapter N" goes on; on the last chapter it says it's the latest.
- [ ] Background the app mid-chapter, then check the website's story page:
      the same place is saved (progress is shared with the web).
- [ ] Follow story / Following: the follower count changes. Your own story
      shows "Add a chapter" instead (opens Write in Story mode on it), and
      your drafts and scheduled chapters appear as "Draft · …" /
      "Scheduled · …".
- [ ] An NSFW story only appears if Show NSFW is on (website).

### F.4 People and communities

- [ ] **Profile** (tap an author, or a follower): cover, avatar, name, a
      verified badge if they have one, @handle, "Follows you", bio, follower
      and following counts (tap each for the lists). A supporter shows the
      coral rosette (Ostracon+); verified accounts the ink shield, as on the
      web. Supporters also show the rosette in follower lists. Follow / Follow back /
      Following. Posts and Stories tabs; anonymous posts never appear on a
      profile. "…" offers Mute, Block (asks first; blocking hides their
      posts and ends follows both ways) and Report.
- [ ] Your own profile shows "Edit profile": change the display name and
      bio, add a photo (a refused photo says so). Clear the display name:
      the profile shows just @handle.
- [ ] Following someone notifies them and sends the new-follower push
      (check with the second account). Following again sends neither.
- [ ] **Connect** tab (Joined / Discover since F.21), a
      community's members, category and "Open to join" / "Approval needed".
- [ ] **Community**: Join on an open community; Request on an approval one
      ("Requested"; tap again to withdraw). Tapping Joined asks "Leave …?"
      first. Once joined, "Post to …" opens Write with the community
      picked. Tabs: Posts, Rules, About (started by, moderators, "Report
      this community"). On Connect, every row has its Join / Joined button.
- [ ] **Search** (magnifier in the top bar): type; results appear after a
      moment with the words highlighted. All shows a few of each kind with
      "See all"; the chips narrow it. No NSFW results in the app, whatever
      the website setting (the server's search leaves them out for apps).
      Search "kink" (or any explicit tag): no tag results, ever.
- [ ] Tap a tag: its latest posts.
- [ ] **Notifications** tab: reactions to one post are grouped ("Nora and 3
      others reacted Heard to your post"), unread rows are tinted with a dot,
      the tab badge counts them. Tapping one marks it read and opens the
      post (scrolled to the comment, highlighted), profile or chat. "Mark all
      read" clears the badge. Filters: All / Replies & mentions / Stories.
      Appeals and moderation notices open the website.

### F.5 Messages

- [ ] **Inbox** (Messages tab): chats newest first, "You: …" on your own
      last message, bold with a coral dot when unread, a muted icon on muted
      chats. The tab badge matches. A message from the second account moves
      the chat to the top without refreshing.
- [ ] **Requests**: from an account you don't follow, start a chat with
      you. It appears under Requests (count in the tab) with Accept /
      Decline / Report / Block. Accept opens it; Decline removes it. A group
      invite shows "Group invite from @x · N people"; accept and you see the
      messages.
- [ ] **Conversation**: messages arrive live; day dividers ("Today",
      "Yesterday"); your messages on the right in coral tint; in a group,
      names over each run. Scroll up to load older ones (50 at a time).
- [ ] The message box shows your avatar and "Message as @you". Switch
      account from the avatar menu: the box changes to the new account.
- [ ] **Text**: send a few messages (light tap feel). Send a self-harm
      phrase: the crisis panel shows after it's sent. Send something the DM
      safety check blocks: the reason appears above the box and the text
      stays in the box.
- [ ] **GIF** (+ › GIF): search, tap one, it sends and animates (needs
      `EXPO_PUBLIC_GIPHY_API_KEY`).
- [ ] **Photo** and **Voice** (+ › Photo / Voice message): pick a photo, it sends;
      record a voice note (asks for the microphone once; stops at 2
      minutes), Send, and it plays back on both devices (web too).
- [ ] **Reactions**: long-press a message: Heard / Hug / Same / Strength
      (icons, no emoji), Report message (others'), Delete message (yours:
      shows "Message deleted" for both). Tap a reaction chip to toggle it.
      With the other account in the same chat, its reactions appear live,
      and taking one back removes it live (an update, since E.7).
      VoiceOver: the message's actions are under the rotor's "Actions".
- [ ] "…" in a chat: View @x, Mute / Unmute conversation, Report @x, Block
      @x (asks first, then leaves the chat).
- [ ] **New message** (the main button in Messages, or the message icon on a
      profile): search people, pick one for a chat or several for a group
      (with an optional name). Starting a 1:1 you already have opens it.
      Someone who doesn't take messages from you is refused with the web's
      wording. A group invite sends the invitee a push.

### F.6 Push

Setup (once):

- [ ] Expo project: `eas init` sets `EXPO_PUBLIC_EAS_PROJECT_ID` (needed for
      push tokens). Push needs a dev build on a real device (not Expo Go,
      not a simulator).
- [ ] iOS: `eas credentials` › Push Notifications: let EAS create the APNs
      key (or upload yours).
- [ ] Android: create a Firebase project for `app.ostracon`, download
      `google-services.json` to `apps/mobile/` (next to `app.json`), add
      `"googleServicesFile": "./google-services.json"` under `android` in
      app.json, and upload the FCM V1 service account key in `eas
      credentials`.
- [ ] Turn on "Enhanced security for push notifications" in the Expo
      project and make an access token for the web (`EXPO_ACCESS_TOKEN` on
      the web server, web change #12).

Tests (the web sends native pushes since F.10, with `EXPO_ACCESS_TOKEN` set
on the web server):

- [ ] First time you reach the feed, iOS/Android asks for notifications
      once. Say yes. Check `push_tokens` has a row with platform `ios` /
      `android` for each signed-in account (same token).
- [ ] With two accounts signed in, send a message to each from a third.
      Both arrive. Tap the one for the account that isn't on screen: the
      app switches to it and opens the chat.
- [ ] Tap a push while the app is closed: it opens there (after the PIN,
      if set). Tap one while locked: it opens after unlocking.
- [ ] Sign out of an account: its `push_tokens` row for this device goes,
      and it gets no more pushes here.
- [ ] Android: Settings › Apps › Ostracon › Notifications shows Messages /
      Replies, reactions and follows / Stories you follow as separate
      switches. Turn off "Stories you follow" and a message still arrives
      (the server's `channelId` matches the app's channels).
- [ ] With two accounts on the phone, pushes start with "@handle ·".
- [ ] The app icon badge shows the account on screen's unread count, and
      clears as you read.

### F.7 Feel and compliance

- [ ] **Haptics** (phone not on silent-haptics): a light tap on reacting,
      posting, commenting and sending a message; a soft click on every
      switch, chip and tab (once, not twice).
- [ ] **Press and motion**: cards and buttons shrink slightly when pressed.
      Turn on Reduce Motion (iOS: Accessibility › Motion; Android: Remove
      animations): screens fade instead of sliding, sheets fade in, nothing
      scales, and "scroll to top" / jump-to-comment don't animate.
- [ ] **Settings**: "Need help now?" resources at the top; Appearance (Match
      phone / Day / Night); Who can message me; Show NSFW posts (F.37);
      Blur NSFW (only when NSFW is on); Open CWs automatically; Private
      profile. Changes say "Saved" and show on the website after a reload.
- [ ] Blocked & muted tags: add "spiders" to Blocked; try "bdsm": "That tag
      can only be managed on the website." Explicit tags already on your
      lists (added on the web) don't show; a line says how many.
- [ ] Blocked & muted people: Unblock / Unmute work.
- [ ] Notifications settings: the five switches save; with notifications off
      for the app, it offers to turn them on or open phone settings.
- [ ] **Delete my account**: the button stays disabled until you type your
      username; then it deletes and signs that account out (other accounts
      stay). An account that still owns a community is refused with the
      community names. **Use a throwaway account.**
- [ ] Download my data (Settings, and on the delete page): "Sent"; the email
      has a link that works for 7 days.
- [ ] "Need help now?" is in the avatar menu, at the top of Settings, and on
      the PIN lock screen (works while locked).
- [ ] The PIN lock screen shows no names, avatars or account switcher, just
      "Ostracon is locked" (api.md).
- [ ] Search for explicit tags, open a link to one (`/tag/kink`): no tag
      names or posts are shown.

Decide:

- [ ] **NSFW in the store apps**: set `APP_NSFW` on the web server
      (`follow_web`, the default, or `off`, safest for review). The app
      needs no change either way.

### F.8 Store readiness

Accounts and setup:

- [ ] Apple Developer Program and Google Play Console accounts (organisation
      accounts if Ostracon is a company: Play needs a D-U-N-S number).
- [ ] EAS environment variables for development, preview and production
      (`eas env:create`): Supabase URL and publishable key, Giphy key, EAS
      project id. `EXPO_PUBLIC_API_URL` / `WEBSITE_URL` default to
      https://ostracon.app (eas.json `base`).
- [ ] App Store Connect: create the app (bundle id `app.ostracon`, SKU
      `ostracon`), then put its Apple ID in eas.json `submit.production.ios
      .ascAppId`.
- [ ] Play Console: create the app (`app.ostracon`), upload the first AAB by
      hand (EAS submit works after that), and add a service account key
      for `eas submit`.

Builds:

- [ ] `eas build --profile development --platform all`, install on your
      phones, run through F.1–F.7 above.
- [ ] `eas build --profile preview --platform all`: the same as production.
- [ ] Icon on the home screen (iOS, Android themed icons on, dark mode) and
      the splash (day and night) look right. The Android notification icon
      is a white silhouette in the status bar.
- [ ] Permissions: the app asks only for notifications, photos (when you
      pick one) and the microphone (when you record). No camera, no
      location, no tracking prompt.

Store listings (text in `docs/mobile/STORE.md`):

- [ ] Paste the listing text; take the screenshots listed there; design the
      Play feature graphic (1024 × 500).
- [ ] Age rating questionnaires: answers in STORE.md (set `APP_NSFW`
      first). Set the App Store age restriction to 18+
      and the Play target audience to 18+ only.
- [ ] App Privacy (Apple) and Data safety (Play): answers in STORE.md. Check
      them against what the web server stores (e.g. whether search queries
      are logged) before submitting.
- [ ] Review account: set `REVIEW_ACCOUNT_EMAIL` and `REVIEW_ACCOUNT_CODE`
      on the web server, sign in with them in a preview build, and put them
      in the review notes (STORE.md). Unset them after review.

### F.11 Connected to the web routes

Run these against a web deploy with F.10 and E.7.

- [ ] **Sign-in in every build**: a preview build signs in with an email
      code (no Supabase email needed). The code box takes exactly 6 digits.
      Asking for codes too fast says "Too many attempts".
- [ ] **Review account**: with `REVIEW_ACCOUNT_*` set on the server, that
      email signs in with the fixed code and no email is sent.
- [ ] **Two-step mid-session**: signed in on the phone, turn on two-step for
      the account on the website. Back in the app, do something (react,
      post): the "Two-step sign-in" sheet opens over the screen. Enter the
      code: the action goes through without starting again. "Not now"
      leaves the action failed with "Enter your two-step code to carry on".
- [ ] **Updated Terms mid-session**: bump `TERMS_VERSION` on a staging web
      server. The next action in the app opens "We've updated our Terms"
      with links to both documents (their versions shown). Accept: the
      action goes through. On a fresh launch the same page shows before
      the feed.
- [ ] **Account status mid-session**: suspend the account from the admin.
      The next action in the app moves it to the restricted page.
- [ ] **Header**: the web's logs (or `app_sessions`) show app requests with
      `X-Ostracon-Client: ios` / `android`.

### F.13 Requests, mutes and search badges through the routes

Run these against a web deploy with F.12 (in the F.15 push).

- [ ] **Accept a 1:1 request**: from a second account you don't follow,
      message this one. In Messages › Requests tap Accept: the toast says
      "Accepted" and the chat opens. The other account can now see read
      state.
- [ ] **Accept a group invite**: from an account you don't follow, start a
      group with this one in it. Accept: the toast says "Joined the group"
      and the group opens.
- [ ] **Decline**: a 1:1 request says "Request declined" and disappears
      (the sender's chat is gone too); a group invite says "Left the group
      invite" and the group carries on for the others.
- [ ] **Block and decline**: Block on a request: "Blocked @name", the
      request goes, and the person shows under Settings › People › Blocked.
- [ ] **Request already gone (404)**: open Requests on the phone, then
      decline the same request on the website. Tap Accept on the phone:
      "This request isn't here any more…" and the card goes.
- [ ] **Already accepted (400)**: open a request on the phone, accept it on
      the website, then tap Decline on the phone: "You've already accepted
      this chat…" and the chat opens.
- [ ] **Mute**: in a chat, ⋯ › Mute conversation: "Muted. You won't be
      notified about this chat." Send a message to it from the other
      account: no push. ⋯ › Unmute conversation: "Unmuted", and pushes come
      again. The website's mute toggle shows the same state.
- [ ] **Supporter badge in search**: search for an Ostracon+ account by
      name: its row under People (in All and in the People tab) has the
      coral rosette; a non-supporter's row has none.
