# Ostracon for iOS and Android

The native app for [Ostracon](https://ostracon.app), Phase F (v0.6.0). Expo
(SDK 58) + React Native + TypeScript, Expo Router, Supabase JS.

- **Reads** go straight to Supabase with the signed-in account's token;
  row-level security decides what it sees (NSFW, blocks, visibility).
- **Writes** go through the web app's JSON API (`docs/api.md` in the web
  repo) with `Authorization: Bearer <access token>`.
- **Design** follows `docs/design/DESIGN.md` in the web repo: the tokens
  are in `src/theme/tokens.ts`, the shared components in `src/components/`.
- **Rules shared with the web** (reactions, message reactions, notification
  grouping, age, legal versions...) are copied into `src/lib/shared/`, each
  with a header naming its source. Keep them in step with the web.

## Setup

```bash
npm install            # .npmrc sets legacy-peer-deps (expo-router's peers)
cp .env.example .env   # fill in the Supabase URL and key
npx expo start         # needs a development build, not Expo Go (see below)
```

The app uses native modules Expo Go doesn't have the same versions of
(SecureStore options, notifications), so use a development build.

## Builds (eas.json)

| Profile | For | Notes |
| --- | --- | --- |
| `development` | Your phones | Dev client, internal; mocks missing server routes (`EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS=true`) |
| `development-simulator` | iOS Simulator | As development (no push in the simulator) |
| `preview` | Testers | Internal distribution, release build, no mocks |
| `production` | The stores | App bundle / IPA, build numbers bumped by EAS, no mocks |

```bash
npx eas-cli@latest build --profile development --platform ios
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --profile production --platform ios
```

Set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`EXPO_PUBLIC_GIPHY_API_KEY` and `EXPO_PUBLIC_EAS_PROJECT_ID` as EAS
environment variables (`eas env:create`) for each environment.

Icons and the splash mark are made from the web's `public/ostracon-symbol.svg`
(see the F.8 commit); `assets/logo.png` is the design package's logo.

## Checks

```bash
npm run typecheck
npm run lint
npm test               # node --test on src/**/*.test.ts (pure logic only)
npm run check          # all three
```

## Docs

- `docs/WEB-CHANGES-NEEDED.md`: what the server has to add or change for the
  app, and what the app mocks until then.
- `docs/RICHARD-CHECKLIST.md`: what only a person with devices and store
  accounts can do, by step.
- `docs/STORE.md`: store listing text, age rating, privacy answers.

## Layout

```
src/app/            routes (Expo Router). (app)/ is everything behind sign-in.
src/components/     shared UI (ui.tsx mirrors the web's components/ui)
src/lib/            pure logic (tested) and small native wrappers
src/lib/shared/     modules copied from the web app
src/api/            Supabase clients (one per account) and the JSON API
src/state/          accounts, unread counts, pending links
src/push/           push registration, taps, device id
src/theme/          tokens and the day/night theme
```
