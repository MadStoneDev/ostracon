# Richard's checklist

Things only you can do: database runs, secrets, device testing and product
decisions. Tick them off as you go and add new sections at the top.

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

- [ ] **Groups of 3+ still skip the Requests tray and the recipient's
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

- `images_moderation` has no INSERT policy for users, so the flags that
  `/api/moderation/check-image` and `updateProfile` write with the user's
  session (avatars, covers, photos) are silently dropped. DM images use the
  service role, so they're logged. Worth a small follow-up.
