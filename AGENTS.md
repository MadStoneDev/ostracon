# Ostracon monorepo

npm workspaces: `apps/web` (Next.js website and JSON API), `apps/mobile`
(Expo app), `packages/shared` (`@ostracon/shared`: plain TypeScript shared
by both). `supabase/` (one database for both) and `docs/` are at the root.
Read `README.md` first.

- **Each app has its own instructions**: `apps/web/AGENTS.md` (Next.js: read
  the bundled docs in `node_modules/next/dist/docs/` before writing Next
  code) and `apps/mobile/AGENTS.md` (Expo: check the versioned Expo docs).
  Follow the one for the app you're changing.
- **Install** only at the root (`npm ci` / `npm install <pkg> --workspace
  apps/web`); never run `npm install` inside an app folder (it would make a
  second lockfile). App packages: `npx expo install <pkg>` in `apps/mobile`.
  There is one `package-lock.json`, at the root.
- **React versions differ on purpose**: the web uses Next's (root
  `node_modules`), the app Expo's pinned one (`apps/mobile/node_modules`).
  Don't hoist or align them.
- **Shared rules** live in `packages/shared/src/`: no runtime dependencies,
  no React, no Node or Expo APIs; import siblings with a `.ts` extension.
  Both apps import `@ostracon/shared/<module>`. Change them once there and
  run both apps' checks. The app never imports `dm-safety-terms` (the word
  lists stay on the server); it uses `crisis-resources`. Pure logic both
  apps need goes here, not into a copy; code only one app uses stays in
  that app.
- **Paths** in docs and code comments are from the repo root
  (`apps/web/src/...`, `apps/mobile/src/...`, `packages/shared/src/...`).
- **Native folders** `apps/mobile/android` and `apps/mobile/ios` are
  generated (Continuous Native Generation) and never committed.
- **Checks before you're done** (from the root): `npm test`,
  `npm run build:web` (or `npx tsc --noEmit` in `apps/web`),
  `npm run check:mobile` (includes `check:native`: every package the app
  imports, and every native module, is in `apps/mobile/package.json` and
  autolinked), and `npm run test:db` when SQL changes. After
  `npx expo export --platform ios --platform android` in `apps/mobile`,
  `npm run check:bundle --workspace apps/mobile` checks the word lists
  aren't in the app's bundles.
- **Database**: new migrations go in `supabase/migrations/` (numbered), with
  a test in `supabase/tests/` and a line in `scripts/test-db.sh`.
- Things only Richard can do go in `docs/RICHARD-CHECKLIST.md`, under Web or
  Mobile.
