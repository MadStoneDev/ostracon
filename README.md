# Ostracon

A text-first social platform for adults (21+): the website at
[ostracon.app](https://ostracon.app) and the native app for iOS and Android,
in one repository with one Supabase database.

| Folder | What | Stack |
| --- | --- | --- |
| `apps/web` | The website, the JSON API the app uses, admin, cron routes | Next.js 16, React 19.3, Tailwind |
| `apps/mobile` | The iOS and Android app | Expo SDK 58, React Native, Expo Router |
| `packages/shared` | Rules and types both use (`@ostracon/shared`) | Plain TypeScript, no runtime dependencies |
| `supabase/` | Baseline schema, migrations and database tests (one database for both) | Postgres |
| `docs/` | API reference, design system and screens, overview, checklist; `docs/mobile/` for the app | Markdown |

## Setup

```bash
npm ci                  # once, at the root: npm workspaces install all three
cp apps/web/.env.example apps/web/.env.local       # fill in (see the file)
cp apps/mobile/.env.example apps/mobile/.env       # fill in (see the file)

npm run dev:web         # the website on http://localhost:3080
npm run start:mobile    # Expo dev server (needs a development build)
```

Each app keeps its own React: the web's (Next's) at the root
`node_modules`, the app's (Expo's pinned version) in
`apps/mobile/node_modules`. The root `.npmrc` sets `legacy-peer-deps`
(expo-router's optional peers). Add web packages with
`npm install <pkg> --workspace apps/web`, app packages with
`npx expo install <pkg>` inside `apps/mobile`.
`npx expo-doctor` reports the two Reacts as a duplicate: that's expected
(Metro resolves only `apps/mobile/node_modules/react`; React has no native
code). It's also why `packages/shared` must never import React.

## Checks

```bash
npm test                              # unit tests: web, app and packages/shared
npm run test:db                       # database tests (Docker): baseline + migrations + supabase/tests
npm run build:web                     # next build (type-checks too)
npm run check:mobile                  # app typecheck, lint, unit tests and native modules (check:native)
(cd apps/mobile && npx expo export --platform ios --platform android)   # both bundles
npm run check:bundle --workspace apps/mobile   # after the export: no DM word lists in the app
```

## Shared code

`packages/shared` is imported as `@ostracon/shared/<module>` by both apps
(Next transpiles it; Metro reads the TypeScript directly; `node --test`
runs it with type stripping). It holds every pure rule both apps use:
reactions and message reactions, feeds, notifications, post, story,
community and message rules, reports, search, inbox wording, legal
versions, age, anonymous posts, display names, settings keys, usernames,
formatting helpers, the view cache and feed refresh (F.20), muted words and
first run (F.24), and the API types (one file each in
`packages/shared/src/`, listed in its `package.json` `exports`). Code only
one app uses stays in that app. `dm-safety-terms` is server only: the app
imports `crisis-resources`, so the word lists never ship in the app
(`npm run check:bundle --workspace apps/mobile` checks the exported
bundle). Keep it plain
TypeScript with no dependencies, and use `.ts` extensions in its own
imports. Its tests: `npm test --workspace packages/shared`.

## Deploying

- **Website**: Coolify builds from the repo root:
  `npm ci --workspace apps/web --include-workspace-root`, then
  `npm run build --workspace apps/web`, started with
  `npm run start --workspace apps/web`. Watch paths: `apps/web/**`,
  `packages/shared/**`, `package.json`, `package-lock.json`, `.npmrc`, so
  app-only commits don't redeploy the site.
- **Database**: run new files in `supabase/migrations/` in order in Supabase
  Studio (see `docs/RICHARD-CHECKLIST.md`). First run
  `supabase/sql/check-migrations.sql` (read-only): it shows which migrations
  the database really has (applied / partly / missing).
- **App**: EAS, from `apps/mobile` (see `apps/mobile/README.md`).

## Docs

- `docs/api.md`: the JSON API (web routes the app calls).
- `docs/design/DESIGN.md` and `docs/design/screens/`: the design system.
- `docs/OSTRACON-OVERVIEW.md`: a repository overview (a dated snapshot).
- `docs/RICHARD-CHECKLIST.md`: what only Richard can do, web and mobile.
- `docs/mobile/`: store listing text and the app's web change log.
- `apps/web/TESTING.md`: the website's manual test plan.
