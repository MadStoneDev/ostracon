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
- [ ] Until web change #1 (`POST /api/auth/otp`) ships, sign-in only works
      with `EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS=true` **and** Supabase's
      built-in email configured (Auth › SMTP), because the mock uses
      Supabase's own `signInWithOtp`. Its email must include the code
      (`{{ .Token }}` in the Supabase "Magic link" template).

## F.1 Setup and sign-in

- [ ] **Sign in**: enter your email, get the code, type it in. A new email
      goes to Set up your profile; an existing one goes straight in.
- [ ] **Setup**: username (try "admin": refused; try a taken one: refused),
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
- [ ] **Display names** can't be set in the app until web change #3 ships.
- [ ] The template's MIT `LICENSE` (Expo's copyright) was removed: add your
      own if you want one in this repo.
