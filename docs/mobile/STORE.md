# Ostracon in the App Store and Google Play

Drafts for Richard to check and paste in. The description uses the same
words as the landing page and /info (`apps/web/src/lib/about.ts`;
`apps/web/src/lib/about.test.mjs` checks they match). App version 0.6.0, bundle id /
package `app.ostracon`. Character limits are noted; the drafts fit them.

## Listing text

### App Store

- **Name** (30): `Ostracon`
- **Subtitle** (30): `Put it down somewhere`
- **Promotional text** (170):
  > Write what's on your mind: how your day went, a rant about nothing, the
  > thing you can't say out loud, or a story told one post at a time. 21+.
- **Description** (4,000):
  > Ostracon is a quiet place to write what's on your mind: how your day
  > went, a rant about nothing, the thing you can't say out loud, or a story
  > told one post at a time. Ostracon is for adults 21 and over.
  >
  > SAY IT, THEN LET IT GO
  > Share an update or vent. Write under your username or flip a post to
  > anonymous. Add a content warning when it's heavy. People can comment or
  > react.
  >
  > TELL IT IN PARTS
  > String posts into a thread, or start a Story with a cover, chapters and a
  > contents page. Readers follow it, pick up where they left off, and hear
  > when the next chapter lands.
  >
  > FIND THE ONES WHO GET IT
  > Follow writers, join communities around what you're going through or what
  > you love to write, and message each other. People you follow can message
  > you without a request. Choose Everyone in Settings and anyone else's
  > first message waits as a request you can accept or decline.
  >
  > LOOKED AFTER
  > • Report posts, comments, messages and people; block and mute anyone.
  > • Mute or block tags so you don't see what you don't want to.
  > • If something you write sounds like you're in danger, Ostracon shows
  >   support lines straight away. "Need help now?" is always one tap from the
  >   menu, even on the lock screen.
  > • PIN lock, and up to five accounts on one phone, each with its own PIN.
  >
  > Ostracon is for adults 21 and over. Only signed-in members can read
  > posts. Public posts can reach any member. Each post can be Public, for
  > Followers, for Mutuals, or Link only (anyone with the link who is signed
  > in can read it, and links can be forwarded).
- **Keywords** (100): `journal,vent,diary,anonymous,writing,stories,serial fiction,community,support,feelings`
- **Support URL**: `https://ostracon.app/support`
- **Marketing URL**: `https://ostracon.app`
- **Privacy policy URL**: `https://ostracon.app/privacy-policy`
- **Category**: Social Networking (secondary: Lifestyle)
- **Copyright**: `© 2026 Ostracon`

### Google Play

- **App name** (30): `Ostracon`
- **Short description** (80): `Write what's on your mind: everyday posts, vents and stories. Find your people`
- **Full description** (4,000): the App Store description above.
- **Category**: Social. **Tags**: Social networking, Journaling, Writing.
- **Contact**: `support@ostracon.app`, website `https://ostracon.app`,
  privacy policy `https://ostracon.app/privacy-policy`.

### Screenshots to take (on a dev build, day and night)

1. Home feed (Following) with an everyday post, a vent and a story chapter,
   reactions shown.
2. Write: Post mode ("Share an update or vent") with the "posting as" chip.
3. A story's contents page, then the reader (Night, Large text).
4. A conversation with a reaction and a voice message.
5. Settings with "Need help now?" at the top.

Sizes: iPhone 6.9" (1320 × 2868) is enough for the App Store now; Play needs
2–8 phone screenshots plus a 1024 × 500 feature graphic (to be designed:
the coral symbol on paper, `assets/store-icon-512.png` for the Play icon).
No iPad build (`supportsTablet: false`).

## Age rating

Ostracon is 21+ (date of birth checked at sign-up, as on the web), with
user-generated posts and private messages about difficult things, including
self-harm and suicide (with crisis resources), and, depending on the web
server's `APP_NSFW` (`follow_web` or `off`), opt-in adult content.

### App Store (age rating questionnaire)

| Question | Answer |
| --- | --- |
| Parental controls | No |
| Age assurance | Yes (date of birth at sign-up; 21+) |
| Unrestricted web access | No (there is no browser to type an address into; links people put in posts and bios open in an in-app browser sheet, and the app's own pages are all native) |
| User-generated content | Yes |
| Messaging and chat | Yes |
| Advertising | No |
| Health or wellness topics | Yes (people write about mental health; Ostracon gives no medical advice) |
| Profanity or crude humour | Frequent / intense (user content) |
| Horror / fear themes | Infrequent / mild |
| Mature or suggestive themes | Frequent / intense |
| Medical or treatment information | Infrequent / mild (crisis line numbers only) |
| Alcohol, tobacco or drug use or references | Frequent / intense (user content) |
| Simulated gambling | None |
| Sexual content or nudity | Option A in #14: Infrequent / mild. Option B: Frequent / intense |
| Graphic sexual content and nudity | Option A: None. Option B: Infrequent (opt-in only) |
| Cartoon / realistic violence | Infrequent / mild (user content) |
| Contests | None |
| Suicide or self-harm themes (if asked) | Frequent / intense, with resources shown |

Expected rating: **18+**. Also set **Age Restriction: 18+** in the app's
availability and say "21+" in the description.

### Google Play (IARC questionnaire, category "Social Networking")

| Question | Answer |
| --- | --- |
| Violence | No depictions by the app; user content may describe it |
| Sexuality | Option A: No. Option B: Yes, user-generated, opt-in only |
| Language | Yes, user-generated |
| Controlled substances | References in user content |
| Gambling | No |
| Users can interact or exchange content | Yes |
| Shares user-provided personal information with others | Yes (profile, posts, messages, as the user chooses) |
| Shares location | No |
| Digital purchases | No (Ostracon+ isn't sold in the app; see below) |
| Unrestricted internet | No |

**Target audience** (App content › Target audience): **18 and over only**.
Not designed for children; no Families programme.

## Privacy

Ostracon collects only what the service needs and doesn't track anyone. No
ads, no analytics SDK, no crash reporter in the app.

### App Store privacy label ("Data linked to you"; none used for tracking)

| Data type | Collected | Why |
| --- | --- | --- |
| Contact info › Email address | Yes | Sign-in (one-time codes), account |
| User content › Photos or videos | Yes (optional) | Photos sent in messages; profile photos, avatar and banner; story covers |
| User content › Audio data | Yes (optional) | Voice messages |
| User content › Other user content | Yes | Posts, stories, comments, messages, reactions |
| Identifiers › User ID | Yes | The account |
| Identifiers › Device ID | Yes | Random install id for account safety (staff see accounts sharing a phone; only a keyed hash is stored) |
| Search history | Yes | Searches run on our server; GIF searches go to GIPHY |
| Other data | Yes | Date of birth (age check) |
| Location, health, financial, contacts, browsing, purchases, diagnostics, usage data | No | |

"Data used to track you": **none**. The same answers are in the app's
privacy manifest (`app.json` › `ios.privacyManifests`).

### Google Play Data safety

- **Is data encrypted in transit?** Yes.
- **Can users ask for their data to be deleted?** Yes: in the app (Settings
  › Delete my account) and on the website.
- **Collected** (all for App functionality and Account management; not
  shared except where noted; none optional unless noted):
  - Personal info: Email address; User IDs; Other info (date of birth).
  - Messages: Other in-app messages.
  - Photos and videos: Photos (optional).
  - Audio: Voice or sound recordings (optional).
  - App activity: Other user-generated content; In-app search history
    (GIF searches are **shared** with GIPHY to show GIFs).
  - Device or other IDs: Device or other IDs (random install id).
- **Not collected**: location, financial info, health and fitness,
  contacts, calendar, files and docs, web browsing, app info and
  performance.
- **Ads**: No. **Data used for advertising or tracking**: No.

## Review notes (paste into App Review / Play review)

> Ostracon is a journaling and community app for adults 21+. Sign-in is by
> a one-time code sent to the email address. Demo account:
> `<review email>` (the code is `<fixed code>`: the web server's
> `REVIEW_ACCOUNT_EMAIL` and `REVIEW_ACCOUNT_CODE`).
>
> Safety features: report (posts, comments, messages, people, communities),
> block and mute people, block and mute tags, moderators and staff review
> every report; self-harm language shows crisis resources; "Need help now?"
> is in the menu, settings and the lock screen. The terms (accepted at
> sign-up) forbid objectionable content and abusive users.
>
> Adult content: <`APP_NSFW=off`: "none is shown in the apps"> /
> <`follow_web`: "off by default. Only accounts with a date of birth of 21
> or over can turn it on, in Settings › Privacy & content › Show NSFW
> posts, after a confirmation, and it's blurred by default">.
>
> Everything works in the app: settings, the Terms and Privacy Policy,
> help, contacting us, appeals and deleting the account (Settings › Delete
> my account).
>
> Ostracon+ isn't on sale yet. When it opens it will be sold on the
> website only. The app has no price, purchase or link to buy it: Settings ›
> Ostracon+ says "Coming soon", or lists the perks an account already has.

### If a review objects to the NSFW switch

Set `APP_WEB_ONLY_SETTINGS_IOS=nsfw` (or `APP_WEB_ONLY_SETTINGS_ANDROID=nsfw`)
on the web server and restart it. No new build: the next time the app opens
or comes back to the front, "Show NSFW posts" says "Change this on the
website" and opens it. Then change the adult content line above to: "only for
21+ accounts that opt in on the website; it can't be turned on in the app and
is blurred by default". Keys: `docs/api.md` › App configuration.

## Selling Ostracon+

Not on sale until Phase G (F.31): the website shows no prices, plans or buy
buttons, only "Ostracon+ is coming.", and `POST /api/stripe/checkout`
refuses (`403 not_on_sale`). Story covers are free for everyone.

The app has no purchase screens and no links to buy Ostracon+ (App Store
3.1.1 / 3.1.3, Play payments policy). Supporter features bought on the web
still work in the app (the app reads `GET /api/me/entitlements`; Schedule
shows only for supporters). Supporter badges read "Supporter" in the app
(no product name, no link). Since G.2 Settings › Ostracon+ names it: "Coming
soon" for most people, the list of perks (no prices, no links to buy) for
supporters. If a review objects to a "Coming soon" row (App Store 2.1 and 2.2
are about unfinished features), hide the row for non-supporters in
`apps/mobile/src/app/(app)/settings/index.tsx`. In-app purchases would
mean StoreKit / Play Billing and a server receipt check: a later phase.
