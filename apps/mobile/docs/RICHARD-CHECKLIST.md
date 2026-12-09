# Richard's checklist (app)

Things only you can do: devices, accounts, store setup and product
decisions. Grouped by step; tick them off as you go.

## Before anything: one-time setup

- [ ] Copy `.env.example` to `.env` and fill in the Supabase URL and
      publishable key (the web app's `NEXT_PUBLIC_SUPABASE_URL` and
      `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) and the Giphy key.
- [ ] `npx eas-cli@latest login`, then `npx eas-cli@latest init` in this repo.
      It writes the EAS project id into `app.json` (`extra.eas.projectId`);
      also put it in `.env` as `EXPO_PUBLIC_EAS_PROJECT_ID`.
- [ ] Build and install a development build on a phone:
      `npx eas-cli@latest build --profile development --platform ios`
      (and/or `android`), install it from the link, then `npx expo start`.
- [ ] The app talks to the web server's routes only (F.11: no mocks, no
      `EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS`; delete it from your `.env` and
      any EAS environment). `EXPO_PUBLIC_API_URL` must point at a web
      deploy with F.10 and E.7 (migrations up to 017) for everything below.

## F.1 Setup and sign-in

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

### Decide

- [ ] **PIN on the app is per device** (web change #4). OK, or do you want
      the server PIN shared with the web?
- [x] ~~Display names~~: set in setup and Settings › Display name and
      profile since F.11.
- [x] ~~Licence~~: `LICENSE` is "all rights reserved, MadStoneDev" and
      package.json says `UNLICENSED` (F.11).

## F.2 Feed, post and write

- [ ] **Home** opens on the tab you last picked (or Following once you follow
      5+ people or have joined a community, else Discover). Switch tabs, quit,
      reopen: it remembers. Pull to refresh; scroll to the end to load more.
- [ ] **New posts banner** (Following only): with a second account you
      follow, post something. "1 new post" appears; tap it to reload.
- [ ] **Post cards**: author ("Name · @handle" or "Anonymous"), time,
      community, the "Story · Ch. 4" / "Thread · …" line, title, text (long
      posts cut with "Read more"), reactions and the comment count.
- [ ] **Content warning**: a post with a CW shows "Content warning: … · Tap
      to read"; with "Open CWs automatically" on (website settings for now)
      it's open. Your own posts are never collapsed.
- [ ] **NSFW**: with Show NSFW off on the website, NSFW posts never appear
      in the app. With it on, they appear blurred ("Marked sensitive · Tap
      to show") unless Blur NSFW is off. There is no NSFW switch anywhere in
      the app.
- [ ] **Reactions**: a vent shows Heard/Hug/Same/Strength; a thread or
      chapter Loved it/Gripping/Beautiful/More please; an NSFW post Hot/Into
      it/Wow/Encore. Tap: it fills coral with a light tap feel; tap another:
      it switches; tap yours: it's removed. On a post with reactions off,
      tapping says "Reactions are off". Icons only, no emoji.
- [ ] **Comments**: open a post, comment, reply to a comment (the box says
      "Replying to @x"; replies are indented, one level only; replies have no
      Reply button). The box shows your avatar and "Reply as @you". On your
      own anonymous post it says "Reply as Anonymous · author" and your
      comment shows as "Anonymous · author". Like a comment. Delete your own
      (its replies go too). A post with comments off shows "Comments are
      off" instead of the box.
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

### Decide

- [ ] **Editing posts isn't in the app.** Posts are rich HTML from the web
      editor; the app's composer is plain text, so editing would drop
      formatting. Delete works. Edit on the website for now, or decide on a
      rich-text editor for the app.
- [x] ~~Schedule for everyone?~~ Ostracon+ only (web F.10; the app reads
      `GET /api/me/entitlements` since F.11). Still see STORE.md on selling
      Ostracon+ in the apps.

## F.3 Stories

- [ ] Open a story from a chapter's "Story · Ch. N" line (or a profile's
      Stories in F.4). The contents page shows the cover (or a title card),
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

## F.4 People and communities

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
- [ ] **Connect** tab: Yours / Venting / Stories / Small wins / New chips, a
      community's members, category and "Open to join" / "Approval needed".
- [ ] **Community**: Join on an open community; Request on an approval one
      ("Requested"; tap again to withdraw). Once joined, "Write here" opens
      Write with the community picked. About shows rules and moderators.
      "…" › Report community.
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

## F.5 Messages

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
- [ ] **New message** (pencil in Messages, or the message icon on a
      profile): search people, pick one for a chat or several for a group
      (with an optional name). Starting a 1:1 you already have opens it.
      Someone who doesn't take messages from you is refused with the web's
      wording. A group invite sends the invitee a push.

## F.6 Push

Setup (once):

- [ ] Expo project: `eas init` sets `EXPO_PUBLIC_EAS_PROJECT_ID` (needed for
      push tokens). Push needs a dev build on a real device (not Expo Go,
      not a simulator).
- [ ] iOS: `eas credentials` › Push Notifications: let EAS create the APNs
      key (or upload yours).
- [ ] Android: create a Firebase project for `app.ostracon`, download
      `google-services.json` to the repo root, add
      `"googleServicesFile": "./google-services.json"` under `android` in
      app.json, and upload the FCM V1 service account key in `eas
      credentials`.
- [ ] Turn on "Enhanced security for push notifications" in the Expo
      project and make an access token for the web (`EXPO_ACCESS_TOKEN`,
      web change #12).

Tests (the web sends native pushes since F.10: `EXPO_ACCESS_TOKEN` set on
the web server):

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

## F.7 Feel and compliance

- [ ] **Haptics** (phone not on silent-haptics): a light tap on reacting,
      posting, commenting and sending a message; a soft click on every
      switch, chip and tab (once, not twice).
- [ ] **Press and motion**: cards and buttons shrink slightly when pressed.
      Turn on Reduce Motion (iOS: Accessibility › Motion; Android: Remove
      animations): screens fade instead of sliding, sheets fade in, nothing
      scales, and "scroll to top" / jump-to-comment don't animate.
- [ ] **Settings**: "Need help now?" resources at the top; Appearance (Match
      phone / Day / Night); Who can message me; **Show NSFW posts is
      read-only** ("On/Off · Change this on the website", opens the site);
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

### Decide

- [ ] **NSFW in the store apps**: set `APP_NSFW` on the web server
      (`follow_web`, the default, or `off`, safest for review). The app
      needs no change either way.

## F.8 Store readiness

Accounts and setup:

- [ ] Apple Developer Program and Google Play Console accounts (organisation
      accounts if Ostracon is a company: Play needs a D-U-N-S number).
- [ ] `npx eas-cli@latest login`, then `eas init` (sets the project id; put
      it in `EXPO_PUBLIC_EAS_PROJECT_ID`).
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

Store listings (text in `docs/STORE.md`):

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
- [x] ~~Web changes the app relies on~~: all shipped (web F.9, F.10, E.7).

## F.11 Connected to the web routes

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

## F.13 Requests, mutes and search badges through the routes

Run these against a web deploy with F.12.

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
