# Ostracon website (apps/web)

The website at [ostracon.app](https://ostracon.app), the JSON API the app
uses (`docs/api.md` at the repo root), the admin and the cron routes.
Next.js 16 (App Router, Turbopack), React 19.3, Tailwind 3, Supabase.

Part of the Ostracon monorepo: install once at the repo root (`npm ci`), see
the root `README.md`. Rules shared with the app come from
`@ostracon/shared` (`packages/shared`).

```bash
cp .env.example .env.local   # in apps/web; fill in (see the file)
npm run dev                  # http://localhost:3080 (or npm run dev:web at the root)
npm test                     # unit and route tests (node --test)
npx tsc --noEmit             # typecheck
npm run build                # next build
npm run test:db              # database tests (Docker), from supabase/ at the root
```

- `src/app/`: pages and routes (`src/app/api/` is the JSON API).
- `src/lib/server/`: the code server actions and API routes share.
- `src/proxy.ts`: session, account and age checks (Next 16's middleware).
- `database.types.ts`: generated from the database (supatypes; keep
  `.supatypes.json` in this folder, it is gitignored).
- `TESTING.md`: the manual test plan.

Deployed by Coolify from the repo root (see the root `README.md`).
