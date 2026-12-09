# Ostracon design (v0.5.0 redesign)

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
| sand | #EFE9E1 | chips, segmented controls, active nav pill |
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
Use **Tabler** at stroke 1.5 everywhere. No emoji anywhere in the UI.

## Reactions: three sets of four
The set follows the post type automatically; authors never pick it.
| Set | Applies to | Reactions (Tabler icon) |
| --- | --- | --- |
| Vent | normal posts | Heard (ear), Hug (heart), Same (users), Strength (shield) |
| Story | threads and story chapters | Loved it (heart), Gripping (bolt), Beautiful (star), More please (book) |
| After dark | posts flagged NSFW | Hot (flame), Into it (heart), Wow (eye), Encore (repeat) |

## Badges
- **Supporter (Ostracon+):** the filled Tabler *rosette-discount-check* in the user's profile colour (coral by default). Shown next to their name everywhere.
- **Verified (staff and confirmed accounts only, never sold):** the filled Tabler *shield-check*, always in ink.

## Ostracon+ (A$2.49/month or A$24.99/year)
- Profile colour schemes:

  | Scheme | Main | Light |
  | --- | --- | --- |
  | Coral | #F29A8D | #F7C9B8 |
  | Sea glass | #8FB8B0 | #C9DDD6 |
  | Dusk | #8E86B5 | #C8C2E0 |
  | Moss | #9AAE7E | #CCD8B8 |
  | Ink | #3A3632 | #6E665E |

- Pinned post, story covers, scheduled posts (split Post button → schedule sheet), story stats, bookmark collections, reading mode and offline stories.

## Screens
| Screen | File | Status |
| --- | --- | --- |
| Direction & system | Main.dc.html | Designed |
| Landing page | Landing.dc.html | Designed |
| Feed (Following / Discover) | Feed.dc.html | Designed |
| Write (Vent / Thread / Story, with anonymous, comments, CW and NSFW toggles) | Write.dc.html | Designed |
| Ostracon+ profile, colours and badges | PlusProfile.dc.html | Designed |
| Schedule a post | PlusSchedule.dc.html | Designed |
| Story stats and collections | PlusStories.dc.html | Designed |
| Connect (communities) | Connect.dc.html | Designed |
| Community page | Community.dc.html | Designed |
| Someone's profile | Profile.dc.html | Designed |
| Followers and following | Followers.dc.html | Designed |
| Post and comments (reply box shows who you're replying as) | PostDetail.dc.html | Designed |
| Story contents page | StoryContents.dc.html | Designed |
| Chapter reader (text size, night) | Reader.dc.html | Designed |
| Desktop: left rail, feed column, side column, account switcher | Desktop.dc.html | Designed |
| Messages inbox with Requests tab (accept / decline / report) | Inbox.dc.html | Designed |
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

## Who am I posting as (multiple accounts)
- Up to 5 signed-in accounts on web and in the apps, switched from the avatar menu (bottom of the desktop rail; avatar in the phone TopBar).
- The current account's avatar and username always show:
  - in the composer, as a chip above the text ("Sal Marin · tap to switch account" (one name: the display name, else @handle), or "Anonymous · only you and staff know")
  - on the comment and DM reply boxes ("Reply as @handle")
  - in the rail or nav
- The Post button's accessible name is "Post as @handle" or "Post anonymously".
- Unread counts for the other accounts show in the switcher.
- Staff can see which accounts share a device (admin only).

## Layout
- **Phone:** a bottom nav with Home, Communities, Write (raised coral circle), Notifications and Messages. Search sits in the top bar.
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
