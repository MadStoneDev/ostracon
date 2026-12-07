# Richard's checklist

Things only you can do: database runs, secrets, device testing and product
decisions. Tick them off as you go and add new sections at the top.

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

- [ ] **How long to keep blocked DM text.** `blocked_dm_attempts` keeps it
      until the sender's account is deleted. Say if you want it purged after,
      say, 90 days.
- [ ] **Suspended users and appeals.** `/appeal` is now a protected route, so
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
- Post HTML allows the `style` attribute, so a post can restyle itself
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
