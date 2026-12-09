# Ostracon for iOS and Android

The native app for [Ostracon](https://ostracon.app), Phase F (v0.6.0). Expo
(SDK 58) + React Native + TypeScript, Expo Router, Supabase JS.

- **Reads** go straight to Supabase with the signed-in account's token;
  row-level security decides what it sees (NSFW, blocks, visibility).
- **Writes** go through the web app's JSON API (`docs/api.md` at the repo
  root) with `Authorization: Bearer <access token>`.
- **Design** follows `docs/design/DESIGN.md` (repo root): the tokens
  are in `src/theme/tokens.ts`, the shared components in `src/components/`.
- **Rules shared with the web** come from `packages/shared` (`@ostracon/shared`:
  reaction sets, feeds, notifications, post, story, community and message
  rules, legal versions, search, inbox wording, settings keys, username
  rules, API types and more). Nothing is copied from the web any more: change
  a rule there and run both apps' checks. Never import
  `@ostracon/shared/dm-safety-terms` (server only; the app uses
  `crisis-resources`).

## Setup

This app is `apps/mobile` in the Ostracon monorepo. Install from the repo
root (npm workspaces; the root `.npmrc` sets legacy-peer-deps for
expo-router's peers), then work in this folder:

```bash
npm ci                 # at the repo root: installs the web, the app and packages/shared
cd apps/mobile
cp .env.example .env   # fill in the Supabase URL and key
npx expo start         # needs a development build, not Expo Go (see below)
```

The app keeps its own React (Expo's pinned version) in
`apps/mobile/node_modules`; the web's React is at the root. Add packages
with `npx expo install <package>` from this folder.

The app uses native modules Expo Go doesn't have the same versions of
(SecureStore options, notifications), so use a development build.

## Builds (eas.json)

| Profile | For | Notes |
| --- | --- | --- |
| `development` | Your phones | Dev client, internal |
| `development-simulator` | iOS Simulator | As development (no push in the simulator) |
| `preview` | Testers | Internal distribution, release build |
| `production` | The stores | App bundle / IPA, build numbers bumped by EAS |

Run EAS from `apps/mobile` (it uploads the whole repo and installs at the
root):

```bash
npx eas-cli@latest build --profile development --platform ios
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --profile production --platform ios
```

Set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`EXPO_PUBLIC_GIPHY_API_KEY` and `EXPO_PUBLIC_EAS_PROJECT_ID` as EAS
environment variables (`eas env:create`) for each environment.

Icons and the splash mark are made from the web's `apps/web/public/ostracon-symbol.svg`
(see the F.8 commit); `assets/logo.png` is the design package's logo.

## Checks

```bash
npm run typecheck
npm run lint
npm test               # node --test on src/**/*.test.ts (pure logic only)
npm run check:native   # every imported package and native module is in package.json and autolinked
npm run check          # all four
npx expo export --platform ios --platform android   # both bundles, into dist/
```

## Docs

In the repo's `docs/`:

- `docs/mobile/WEB-CHANGES-NEEDED.md`: what the app needed from the server
  (all shipped by the web's F.9, F.10, E.7 and F.12) and anything new.
- `docs/RICHARD-CHECKLIST.md` (Mobile part): what only a person with
  devices and store accounts can do, by step.
- `docs/mobile/STORE.md`: store listing text, age rating, privacy answers.

## Layout

```
src/app/            routes (Expo Router). (app)/ is everything behind sign-in.
src/components/     shared UI (ui.tsx mirrors the web's components/ui)
src/lib/            pure logic (tested) and small native wrappers
src/api/            Supabase clients (one per account) and the JSON API
src/state/          accounts, unread counts, pending links
src/push/           push registration, taps, device id
src/theme/          tokens and the day/night theme
```
