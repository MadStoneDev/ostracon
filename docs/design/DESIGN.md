# Ostracon design (v0.5.0 redesign, updated 11 Dec 2026: design package v5)

The source of truth for the redesign. The live canvas is "Ostracon — Redesign" in Claude Design (owner: Richard). The `screens/*.dc.html` files are reference mock-ups: build the real screens in the app's own components and Tailwind. Do not copy their inline styles or their `DCLogic` scripts.

## Principles

- **A journal you share.** Warm paper and quiet ink carry the words. Coral appears only where the app responds: the logo, the main action, a picked reaction, focus rings, the active tab.
- **Responds to the hand, never performs.** Feedback happens where the pointer or finger is, within 100ms.
- **Quiet for people having a hard time.** If someone notices an animation, it's too much.
- **Only the logo carries over** from the old design.
- Ostracon is **not a Vent copy**. There are no post themes and no mood pickers.

## Tokens

### Day ("paper")
| Token | Value | Use |
| --- | --- | --- |
| paper | #F6F3EE | app background |
| sheet | #FDFCFA | cards, inputs, nav bar |
| sand | #EFE9E1 | chips, segmented controls, the active nav circle |
| rule | #E4DED6 | borders, dividers |
| rule-strong | #968B80 | input and secondary-button borders, switch track off (3:1 against paper) |
| ink | #1F1D1B | text, primary button |
| pencil | #5E5852 | secondary text (passes 4.5:1 on paper) |
| coral | #F29A8D | accent fill (always with ink text on it) |
| coral-tint | #FCE3DE | selected option background |
| coral-ink | #B4473A | coral *text* and links (passes on paper) |

### Night ("lamplight")
| Token | Value |
| --- | --- |
| paper | #171513 |
| sheet | #211E1B |
| rule | #34302C |
| ink | #EDE7DF |
| pencil | #A79E94 |
| coral | #F4A497 |

### Type
- **Newsreader** (Google Fonts, opsz 6–72, weights 400/500/600 plus italic 400) for headings, post bodies, story text and display numbers.
  - Post body: 18–20px, line-height 1.55–1.65.
  - H1 on phone: 26–28px. Landing hero: 76px, letter-spacing −0.025em.
- **Geist** (400/500/600) for all interface text: 13–15px. Labels are 12–13px, weight 600, tracking 0.06–0.08em, uppercase.

### Shape and space
- Radii:
  - cards: 16–18px
  - inputs: 12–14px
  - buttons and chips: fully rounded (999px)
  - story covers: 12px
  - community avatars: 14px
- Touch targets are at least 44px. The main buttons are 44–52px tall.
- **Switches (F.38):** one switch everywhere in the app, the drawer's Night switch: a 44 × 26 track, coral when on and rule-strong when off, with a 20px knob in the sheet colour (`Switch` and `ToggleRow` in `apps/mobile/src/components/ui.tsx`). The whole row toggles; never the platform's own switch.
- Phone screen padding is 16–22px, and the space between cards is 12–14px.
- Shadow on raised cards: `0 8px 24px -18px rgba(31,29,27,.22)`.

## Motion
1. 160–240ms with an ease-out curve. No springs and no bounce.
2. **Press:** cards scale to 0.985 and reaction buttons to 0.96–0.97, with the shadow shrinking.
3. **Pointer light on desktop:** a soft coral radial glow (about 16% alpha) follows the pointer on post cards. See the Main board.
4. **Picked reaction:** fills with coral, settles with a small press, and the count ticks up.
5. With `prefers-reduced-motion`, every effect becomes a plain fade.
6. Haptics arrive with the native apps: light impact on reactions and posting, selection feedback on toggles.

## Icons
Use **Tabler** at stroke 1.5 for icons. Post reactions are the one place emoji appear (F.32, below); message reactions stay Tabler icons.

## Reactions: one set of 31
Every post offers the same curated set of 31 emoji, in six groups, in this order (the picker's order):

| Group | Reactions |
| --- | --- |
| Support | 🫂 ❤️ 🤍 🙏 💪 🌱 |
| Relate | 😔 🥲 😢 😮‍💨 🫠 💯 |
| Agree | 👍 🙌 👏 ✅ |
| Funny | 😂 😅 🤣 🙃 😆 😹 |
| Wow | 😮 🤯 👀 🔥 ✨ |
| Fed up with them | 😤 😠 🙄 😒 |

Each has a stable key (stored, never the emoji) and an accessible label ("Hug", "Sad"): `packages/shared/src/reactions.ts` is the source of truth.

How reactions look and work (F.32 data, F.33 screens):
- **The bar:** one row under every post (web and app) that never wraps, even at 320px wide or at the largest text size. It spans the full width of the post (inside its padding): four equal buttons, 4px apart, each a 44px-tall pill with a faint `rule` border, the emoji and count centred. Counts of 1,000 or more show as 1.2k.
- **Slots 1–3** are the post's top three reactions by count. **Slot 4** is the add button (Tabler *mood-plus*, accessible name "Add a reaction"), which opens the picker.
- **Fewer than three kinds used:** the used ones first with their counts, then the starters (🫂 😔 ❤️) it hasn't got, as faint dashed pills with no count. A post with none shows all three starters. Tapping a starter reacts with it.
- **Your reaction:** in the top three, that pill fills `coral-tint` (#FCE3DE) with a coral border. Not in the top three: you (only you) get a fifth pill for it, coral-tint with its count, just before the add button; everyone else still sees four.
- **One reaction per person per post.** Tap your coral pill to remove it; tap another pill to switch to it. The app gives a light haptic on react. Both clients update at once and roll back if the server refuses.
- **Long-press the bar** (right-click on the web) to open **Who reacted**; the post menu's "Who reacted" opens it too.
- The labels are the accessible names ("Hug, 3", "Hug, 3, your reaction"); they never show as visible text on a post.
- A thin `rule` line separates the post's content from the reactions.
- Comments are a text line on their own below the reactions ("9 comments", "Comments off"), with no icon.
- **Notifications (F.34)** group by post, not by emoji: one row per post, "Priya and 4 others reacted to your post", never the post's text. The row's circle holds up to three of the emoji used, most used first (one fills the circle; two sit side by side; three make a small triangle). The push is unchanged: "Priya reacted 🫂 to your post", no post text.

**The picker** (a bottom sheet in the app; a bottom sheet on a phone-width web page, a centred card from 640px up): the title "React", then the six groups with small `label` headings and 48px cells. Your current reaction is highlighted (coral-tint, coral border); tapping it removes it. On a sensitive post only Support and Relate show, with a note at the top: "<name> marked this post sensitive, so only support reactions are shown." (anonymous author: "This post is marked sensitive, so only support reactions are shown.").

**Who reacted** (a sheet): tabs All, then each emoji used (most used first, emoji and count), then Comments, then Reposts; swipe between them in the app, tap them on the web. People rows: avatar, name, and their emoji at the right (on All and the emoji tabs).

## Sensitive posts
The writer can mark any post, thread post or story chapter **sensitive**, when posting or later.
- Only **Support and Relate** reactions can be left on it; the picker shows just those two groups, with a note saying why.
- Its meta line says "· Sensitive" with a small Tabler *heart*. There's no repost button on it.
- **Write and the chapter editor:** a "Sensitive" switch row directly under Content warning (on chapters, which take their story's content warning, where that row would be), on every post type. Off by default. Description: "Support reactions only, kept out of Hot, and no reposts or quotes." The apps send `isSensitive` every time.
- It **can't be reposted or quoted**, and it never appears in **Hot**.
- Marked after it went up: reactions from the other groups are removed (with their notifications), reposts are removed, and quotes of it show "This post isn't available". Turning it off later brings none of them back.
- **Crisis wording asks first.** When a post or chapter with crisis wording, not marked sensitive, is about to go up (posted, published from a draft, edited, or scheduled), the server answers `409 confirm_sensitive` and the composer opens a bottom sheet before anything is posted:
  - Title: "This sounds like a heavy one". Text: "You don't have to carry it alone. If you're not safe right now, talk to someone tonight."
  - A "Need help now?" row in the crisis style (soft coral background, `coral-ink` #B4473A text) that opens Help with the crisis lines first (web: the crisis dialog; app: the Help screen, and the sheet comes back after).
  - A divider, then: "Want to mark it sensitive? People can only send support reactions, it stays out of Hot, and it can't be reposted."
  - Buttons: "Mark sensitive and post" (coral, primary), "Post as is" (outlined), "Keep writing" (text button: closes the sheet, the text kept).
  - This replaces the crisis panel after posting, for posts only (comments and messages still show the panel). Staff are alerted whenever such a post is published, whichever the answer.

## Badges
- **Supporter (Ostracon+):** the filled Tabler *rosette-discount-check* in the user's profile colour (coral by default). Shown next to their name everywhere.
- **Verified (staff and confirmed accounts only, never sold):** the filled Tabler *shield-check*, always in ink.

## Ostracon+ (A$2.49/month or A$24.99/year, from Phase G)

**Not on sale before Phase G (F.31).** No page or screen shows a price, a
plan, a buy button or an upsell; where Ostracon+ would be sold the website
says only "Ostracon+ is coming." (Settings › Ostracon+ reads "Coming soon"
unless you're a supporter, on the website and in the app). The drawer and account menu don't list it. The
supporter badge, existing subscriptions and Ostracon+ granted by staff in
`/admin` keep working. **Story covers are free for everyone.** Perks and the
ways into them show only to supporters, and the server checks each one. The
perks below are the same on the website and, since G.2, in the app.

- Profile colour schemes:

  | Scheme | Main | Light |
  | --- | --- | --- |
  | Coral | #F29A8D | #F7C9B8 |
  | Sea glass | #8FB8B0 | #C9DDD6 |
  | Dusk | #8E86B5 | #C8C2E0 |
  | Moss | #9AAE7E | #CCD8B8 |
  | Ink | #3A3632 | #6E665E |

  The colour is the profile's cover (when there's no banner photo), the ring round the photo, the badge everywhere and the "Pinned" label. The main and light colours are never text: each scheme also has a day and a night text colour that holds 4.5:1 (`packages/shared/src/profile-colours.ts`, tested). Picked in Edit profile: 44px round swatches, half light and half main, the chosen one ringed in ink; "None" is the ordinary profile.
- **Pinned posts:** up to 3, first on the profile, each under a small filled pin and "Pinned" in the profile's text colour. Pinned and unpinned from the post's menu.
- **Scheduled posts:** the split Post button opens the schedule sheet. Drafts starts with its own section, "Scheduled · 2": title, time, then kind and community, with Edit, Change time and Cancel schedule in the row's menu. It isn't there when nothing is scheduled.
- **Story stats** (it replaces Your stats; posts outside stories have none, and nothing suggests a "best time to post"): three figures, Readers, Following and Read every chapter, then a coral bar per chapter. Anything under 5 is "Fewer than 5" with no bar. Never who.
- **Collections:** at the top of Saved, a row each (44px bookmark tile in a profile colour, name, count) and a dashed "New collection" button. "Add to collection" in a post's menu opens a checklist sheet. When Ostracon+ has ended they stay, with "Read-only" wording and no controls.
- **Reader style:** a palette button in the chapter header opens a sheet with the themes (Paper, Sepia, Sage, Dusk) and fonts (Newsreader, Literata, Geist). Each theme has a day and a night set, so the night button works in all of them; contrast is tested like the main tokens. The theme covers the chapter page only. Text size, night and progress stay free.
- **Settings › Ostracon+** lists a supporter's perks and where each one is, linked where there's a page. Everyone else sees only "Coming soon". The app has the same page (G.2), each perk opening its own screen; there are no prices and no links to buy.
- **When it ends:** hidden, not erased, on both: the ordinary profile, nothing pinned, collections read-only, no stats, the Paper theme. Scheduled posts still go up and can be edited or cancelled, not moved.
- Not built yet: offline stories.

## Screens
| Screen | File | Status |
| --- | --- | --- |
| Direction & system | Main.dc.html | Designed |
| Landing page | Landing.dc.html | Designed |
| Feed: top bar, Following / Hot / Discover, reposts, quote posts, community and visibility labels | Feed.dc.html | Designed |
| Splash screen (app) | Splash.dc.html | Designed |
| Side drawer | Drawer.dc.html | Designed |
| New message modal | NewMessage.dc.html | Designed |
| First run (fill your feed) | Welcome.dc.html | Designed |
| Muted words | MutedWords.dc.html | Designed |
| Write (Post / Story, send icon, Drafts link, Add to a thread, save-draft sheet on close; F.39 changes not yet on the board) | Write.dc.html | Designed |
| Ostracon+ profile, colours and badges | PlusProfile.dc.html | Designed |
| Schedule a post | PlusSchedule.dc.html | Designed |
| Story stats and collections | PlusStories.dc.html | Designed |
| Connect (Joined / Discover, topics sheet) | Connect.dc.html | Designed |
| Community page | Community.dc.html | Designed |
| Profile: banner, visitor view and your own view (pencil; tabs Posts · Stories · Reacted since F.39, not yet on the board) | Profile.dc.html | Designed |
| Profile photos: a strip of up to six under the bio, viewer, add / reorder / delete / alt text (option A) | ProfilePhotos.dc.html | Designed (v5; the board file isn't in `screens/` yet, built from the brief) |
| Followers and following | Followers.dc.html | Designed |
| Post and comments (reply box shows who you're replying as; long-press the reaction bar for Who reacted) | PostDetail.dc.html | Designed |
| Story contents page | StoryContents.dc.html | Designed |
| Chapter reader (text size, night) | Reader.dc.html | Designed |
| Desktop: left rail, feed column, side column, account switcher | Desktop.dc.html | Designed |
| Messages inbox with Requests tab; main button becomes New message | Inbox.dc.html | Designed |
| Conversation (your avatar on the message box) | Conversation.dc.html | Designed |
| Notifications (filters, unread, mark all read) | Notifications.dc.html | Designed |
| Search (All, People, Posts, Stories, Communities, Tags) | Search.dc.html | Designed |
| Settings (help card first, appearance, privacy and content, account, data) | Settings.dc.html | Designed |
| Ostracon+ subscribe page | — | Being designed |
| Sign in and Add another account (email code, Turnstile) | SignIn.dc.html | Designed |
| Profile setup (username check, display name, DOB, 21+ and terms tick) | Setup.dc.html | Designed |
| Account switcher on phone (bottom sheet from the TopBar avatar) | Accounts.dc.html | Designed |
| System pages: PIN lock, temporarily unavailable, suspended (with reason, appeal), under 21 | System.dc.html | Designed |
| Admin dashboard | — | Restyle with the existing components and tokens; no board |

Screens not designed yet follow this system. New board files will be added to `screens/` as they're finished.

## Names
- One name per person: the display name if they've set one, otherwise the @handle. This applies to posts, comments, notifications, pushes, messages, lists, search, stories and community pages.
- The exceptions: the profile page header, which shows the @handle small under the display name, and your own account labels ("Reply as @handle", "Posting as @handle", the account switcher), which use the handle so you never post from the wrong account.
- Usernames are 3–30 letters, numbers or underscores. Sign-in codes last 1 hour. Setup is one step, with no progress bar.

## Words vs icons
Use an icon where the meaning is clear, with an accessible label: send (not "Post"), a pencil (not "Edit profile"), new message. Keep words for anything destructive or ambiguous.

## Who am I posting as (multiple accounts)
- Up to 5 signed-in accounts on web and in the apps, switched from the avatar menu (bottom of the desktop rail; avatar in the phone TopBar).
- The current account's avatar and username always show:
  - in the composer, as a chip above the text. In the app (F.38) it's one chip for who and who can see it: "MadStone · Public ▾" ("Anonymous · Public ▾"), which opens one sheet with the account to post as (other signed-in accounts and Add another account; not while posting anonymously) and Who can see it. The website's chip still reads "Sal Marin · @saltandsignal · tap to switch account" (or "Anonymous · only you and staff know")
  - on the comment and DM reply boxes ("Reply as @handle")
  - in the rail or nav
- The Post button's accessible name is "Post as @handle" or "Post anonymously".
- **Beside Send (F.30, website):** one short line under the send icon says who the post is from and who can see it: "Anonymous · Public", "@saltandsignal · Followers" (`postingSummary`, `packages/shared/src/post-rules.ts`). The app has no line there since F.38: its composer chip says both.
- **Ask before widening or naming (F.30):** a change that shows a post to more people or puts your name on it waits for an answer; narrowing never asks.
  - Turning on Anonymous while the audience is Followers or Mutuals: a sheet, "Anonymous posts can be Public or Link only", with Public / Link only / Cancel. Nothing changes until they pick.
  - Switching an anonymous post to Story, or picking a thread for it in "Add to a thread" (F.39): "Threads and stories show your name. Post as @handle?" with Switch / Cancel. The name never comes back silently (in the app this includes opening Write from a story with anonymous words in progress). Turning Anonymous on takes the post out of its thread.
  - The server refuses anonymous posts for Followers or Mutuals and anonymous threads or chapters with a clear error, whatever a client sends.
- Unread counts for the other accounts show in the switcher.
- Staff can see which accounts share a device (admin only).

## Layout
- **Splash (app only):** night charcoal `#171513` in both themes, the logo with "Ostracon" under it, centred. The website shows no splash.
- **Top bar, every screen, app and mobile web:** the Ostracon logo as a button on the left (opens the side drawer), then the page heading (Feed, Connect, Notifications, Messages…), then search and Notifications (with an unread dot) on the right. Tabs sit directly under it; the bar and tabs stay put while scrolling. No second heading inside the page.
  - **Active state (F.37):** on Notifications the bell, and on Search the search icon, has the bottom nav's sand circle (`aria-current="page"` on the web, `accessibilityState.selected` in the app). The bell stays on Notifications; tapping the active one does nothing.
  - **Notifications in the app (F.38):** "Mark all read" is an icon button (two ticks, accessible name "Mark all read") in the top bar, left of search, dimmed while nothing is unread; the filter chips have their own row under the bar and scroll sideways. Nothing overlaps or is cut off at 320px (the heading shrinks a little rather than cut a word).
- **Bars on every screen (app, F.37):** the top bar and the bottom nav stay on every screen, Settings and all its pages, profiles, posts, communities, search, follower lists, story contents and notifications included. Pushed screens show Back and their title in the top bar, and the tab underneath stays highlighted (a conversation: Messages; Search: none, its icon in the top bar is). No floating Back over a banner or a cover. The bars hide only for Write, New message, sheets and modals, the chapter reader, the splash, the lock screen and sign-in, and the bottom nav also while the keyboard is open. One list decides: `apps/mobile/src/lib/shell.ts`.
- **Post page (board decision, v5):** Back in place of the logo, then the page title "Post", in the app and on the web (on desktop, where the top bar steps aside for the left rail, the same Back and title head the column).
- **Side drawer:** your avatar, display name and @handle; your other signed-in accounts with unread counts (tap to switch); Add another account; a line; Your profile, Saved, Drafts (F.39), Settings, Help, Lock Ostracon (only with a PIN), a Night switch, Admin (staff only, website only); at the bottom Need help now?, Sign out of @handle and the app version.
- **Bottom nav:** Home, Connect, the main button, Messages, then your avatar (your profile). Notifications live in the top bar.
  - **Your profile is a tab in the app (F.37):** opened from the avatar (or the drawer) it has the logo, "Profile" and no Back, and the avatar sits on the sand circle. Tapping the avatar again scrolls to the top. Your profile opened from a post or a list is a pushed screen like anyone's, with Back.
  - **Active tab:** the icon (or your avatar) on a soft sand circle, 48px, never a rounded square; the icon turns from pencil to ink.
  - The main button, as the app has it: a 64px coral circle that rises 26px above the top of the nav, ringed with a 4px border in the nav's colour (sheet) where it breaks through, with a soft coral-ink shadow below (30%, 10px blur, 6px down). The icon is 26px in ink. It's its own element, not a nav tab, centred with a gap in the row for it. Pressing it scales it slightly in place (0.965) with a light haptic; it never moves.
  - It changes with context: Write (pencil) everywhere, **New message** (message-plus) while in Messages. Messages has no other new-message button.
- **New message:** a full-screen modal like Write: X, "New message" (or "New group" with 2+ people), send. "To" with chips, suggested people, group name when 2+, the first message at the bottom.
- **Feed tabs:** Following (people you follow and communities you've joined), Hot (most reacted to and commented on in about the last 24 hours, with decay; posts flagged by safety filters or under review stay out until cleared), Discover.
- **Posts:** a community post says "· in Night Shift" in its meta line; a non-public post shows a lock and who can see it ("Followers"); an edited post says "· edited"; @mentions are links in coral-ink. Under the reactions: "9 comments · Reply" on the left, then repost and share icon buttons on the right. Reposts are for public, non-anonymous posts only; the repost button opens Repost / Quote post / Cancel. A repost shows "Juno reposted" above the post; a quote post embeds the original in a quiet card.
- **First run:** a new account lands on "Welcome": a few communities to join and active people to follow, then "Go to your feed" (or Skip).
- **Muted words:** Settings › Muted words: add a word or phrase, mute forever / 24 hours / 7 days; hidden from feeds, Hot, search and notifications.
- **Images:** tap any image for a full-screen viewer; uploads take alt text.
- **Write screen:** X on the left, the Post / Story switcher in the centre of the header (F.39: there's no Thread mode), and a coral send icon on the right (accessible name "Post as @handle" or "Post anonymously"); on the website the who-and-audience line sits under it, in the app the composer chip says it (F.38). Under the bar on the left, **Drafts** with how many you have in a small sand count (F.39); with unsaved words it asks Save draft / Discard / Keep writing first. There's no "Write" title. Under the header, one pencil line says what the picked mode is for: "Share an update or vent" under Post (F.31: Post was called Vent; the database value is still `vent`). The Post placeholder is "What's on your mind?". A chapter's title sits above its text; a post's title is in More options (below). Closing with unsaved text asks Save draft / Discard / Keep writing.
- **Threads in Write (F.39):** under a post's text, an **"Add to a thread"** chip, dashed while empty. It opens a sheet:
  - **Start a new thread** asks only for a name.
  - **Your threads**, newest first, each with "N parts · last <time> · Part N next" (`threadPickerLine`).
  - **Not in a thread** clears it.
  - Once picked, the chip is coral: "<Thread name> · Part N". Under it a collapsed **More options** holds Title (optional) and Part number (filled in with the thread's next part, editable).
  - Joining a thread is always this pick: a post never joins a thread because its name matches an old one. A new thread with an old thread's name is a new thread (the server gives it a slug of its own: `night-shifts-2`).
  - A draft saved in the old Thread mode opens as a Post with its thread picked; editing a post in a thread opens with it picked.
- **Add part N (F.39):** on your own latest part of a thread, a coral "Add part N" button, only for you: in the post page's thread box and under the last part on the thread page. It opens Write with the thread picked and the part set (`/post/new?thread=<slug>&part=N`, the app's `/write?thread=…&part=…`).
- **Who can see it (F.30):** Public ("Any signed-in member, in feeds and search"), Followers, Mutuals and Link only ("Not in feeds or search"), the same words on web and in the app (`VISIBILITY_OPTIONS`). Never "Unlisted" or "Everyone". Wherever Link only is chosen, one line under it: "Anyone with the link who is signed in can read it, and links can be forwarded." Marketing and store copy says "Only signed-in members can read posts. Public posts can reach any member." and never "private by default".
- **Drafts keep their sharing choices (F.30):** a resumed draft keeps its "Allow reposts" setting and its quote (the quoted post shows again under the text, with "Don't quote"). A new chapter's "Allow reposts" switch starts at the previous chapter's setting in both composers (on for a first chapter: F.31); left out of the request, the server does the same. A scheduled quote post whose original has gone by the time it's due goes back to drafts instead, with a notification ("Your scheduled post wasn't published because the post it quotes is no longer available"); the push never has the post's text. Publishing a quote draft whose original has gone asks: "The post you're quoting isn't available any more" with Post without the quote / Cancel.
- **Reply boxes:** the send button is a coral circle.
- **Keyboard:** fields and the reply box always move above the keyboard, app-wide; nothing is ever covered.
- **Connect:** two tabs, Joined and Discover. Discover has one "All topics" filter that opens a sheet of categories. There is no "New" topic (board decision, v5).
- **Usernames (board decision, v5):** the hint and every error under a username field use the shared wording (`packages/shared/src/usernames.ts`: "Letters, numbers and underscores…", "At least 3 characters.", "@name is taken. Try another."), on web and app alike.
- **Profile:** a banner across the top with the avatar overlapping it. Your own profile shows a pencil button (Edit profile). The counts row reads "12 followers · 8 following · 3 communities"; the communities count opens the list of communities they're in (what the Communities tab showed before F.39: `/profile/<handle>/communities`). Three tabs, **Posts · Stories · Reacted** (F.39), in equal widths across the row: no tab row on a profile (or its follower lists) scrolls or cuts a label off, at 320px wide and the largest text size (the web wraps a label; the app shrinks it to fit). Drafts isn't a tab: it's in the drawer, under Saved, and in Write's header (its own page: `/profile/drafts`, the app's Drafts screen, with Scheduled first). The Reacted tab shows to everyone by default; Settings › Privacy › "Show posts I've reacted to" (on by default) turned off leaves it to you alone, and the server enforces it. On the board, tap the avatar to switch between your view and a visitor's.
- **"Photos and reactions for mutuals only" (F.34; was "Make my profile private", F.30):** with it on, only people you follow back see your photos and your Reacted tab; everyone else sees neither, followers included. Nothing else changes: name, bio, avatar, banner, posts, stories, communities and follow lists still show, and anyone can follow without approval. The line under the switch, on web and in the app: "Only people you follow back can see your photos and the posts you've reacted to." (`PRIVATE_PROFILE_HINT`; checked from a mutual, a follower and a stranger in `supabase/tests/profile_privacy.test.sql`).
- **Two-step sign-in (F.34):** set up and turned off in Settings › Security, the same steps on web and in the app. Turn on shows the QR code and the setup key (with Copy key), then asks for a 6-digit code. Turn off asks for a current code first. The app no longer sends anyone to the website for this.
- **Show NSFW posts (F.37; the website asks too since G.2):** a switch in Settings › Privacy & content, with the website's rules (21 or over by date of birth, checked by the server). Turning it on opens a sheet, "Show NSFW posts?", with Show NSFW posts / Cancel; turning it off doesn't ask. Without a date of birth the row says to add one and opens Display name & profile.
- **The app stands on its own (F.37):** it never sends a signed-in user to the website. Admin is the one web-only area: staff's report pushes and links open the matching `/admin` page in the browser (G.2), and everyone else gets "This page isn't in the app" for an admin link. Terms, Privacy and Contact us are the app's own screens. If a store review needs it, the server can mark a setting as web only: its row says "Change this on the website" and opens the website (docs/api.md › App configuration).
- **Blocked & muted tags in the app (F.34):** any tag can be added, changed or removed, explicit ones included, without the adult-content setting. Explicit tags (adult categories and the blocked terms) are never listed to pick from; on the list they read "Hidden tag" (pencil, italic) with "Tap to show" under it, so their words never appear unasked.
- **Small numbers on stories (G.2):** a story's reader and follower counts under 5, none included, read "Fewer than 5" to everyone, on its public page as in Story stats. The exact number never leaves the server.
- **Deleting a community (G.2):** the warning says "Posts in this community will only be visible to the people who wrote them. This can't be undone." Its published posts, whoever could see them before, stay on their writer's own profile with a lock and "Archived · community deleted". They can be deleted, not edited, shared, reposted or pinned.
- **Moderator warnings in the app (F.34):** the website's warning banners (a moderator's warning with "I understand"; an open age check with "Contact support") show in the app as a sheet over the signed-in screens.
- **Tags** suggest existing ones as you type, on the web and in the app (the app never suggests explicit tags). Threads: see Threads in Write (F.39).
- **Describing Ostracon (F.31):** the landing page, /info and the store listing use the same words (`apps/web/src/lib/about.ts`): "a quiet place to write what's on your mind: how your day went, a rant about nothing, the thing you can't say out loud, or a story told one post at a time." The examples are an everyday post, a vent and a serial story. Never "fragments".
- **Reports (F.31):** spam and personal-information reports need no written detail (the reporter points at the content; a line under the reason says "We see what you're reporting. No need to repeat it."). Other reasons still ask for 15 words, except the worried and self-harm ones.
- **Who can message me:** the line under it says "Unless you choose No one, people you follow can message you without a request. With Everyone, other people's messages arrive as requests."
- **Profile photos (ProfilePhotos.dc.html, option A):** up to six, free for everyone. A strip of tall thumbnails (112 × 150, 12px corners) under the bio that scrolls sideways; tap one for the full-screen viewer, which swipes through them all ("Photo 2 of 5"). On your own profile "Add photo" (a dashed tile) sits at the end of the strip, and the strip shows even with no photos; visitors see nothing at all until there are photos, never an empty tile (`photoStripShown`, `packages/shared/src/profile-photos.ts`, F.38), and "Edit photos" reorders, deletes and adds alt text. Others can report a photo from the viewer. Swimwear, bikinis, lingerie and underwear are fine; nudity, sexual content, gore, self-harm, weapons aimed at people, hate symbols and any photo with a child in it are refused, and the refusal names the rule.
- **Community picture (F.38):** with no picture yet, Start a community and Edit community show a dashed tile with the photo-plus icon (as Add photo on a profile) beside "Add a picture", never a letter or "?".
- **Leaving a group:** "Leave group" in the conversation's menu, after a confirm; the others see a quiet centred line, "<name> left". 1:1 chats keep Delete.
- **Desktop** (see Desktop.dc.html): a 260px left rail (logo, Home, Communities, Search, Notifications, Messages, Profile, a coral Write button, and the account button at the bottom); a 640px feed column; a 300px side column (your communities, help lines).

## Assets
The images in `assets/` are placeholders for illustration, except the logo. Real covers, avatars and banners come from users. In the screen files, `/_blob/<id>` refers to these:
| Blob id | File |
| --- | --- |
| 58546c8d4ff3592a1b9bfd451097c247 | logo.png |
| 8353a0e1948d5c1e7a1e1cb3adb0dad3 | cover-lighthouse.jpg |
| 346e0857470fb6d7794b5d8d204b7b08 | cover-salt.jpg |
| 9db6b3ea25493c9a1ce47fc724381e9c | banner-night.jpg |
| 32dac01b9bd9c869d4aa945f8d3674b0 | comm-night.jpg |
| eb3cc81ba82dd7bd41c0c4eddc46c0c7 | comm-grief.jpg |
| 2cbf57d4c8a68a8c8e4026dbbf577a8a | comm-serial.jpg |
| c7206f216db804360fbafa1e77154d61 | comm-work.jpg |
| 7dbdd19bdfbd8bd0680e4d76892c1e23 | comm-comfort.jpg |
