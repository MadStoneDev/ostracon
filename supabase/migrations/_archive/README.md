# Archived migrations — DO NOT RUN

These are the original pre-baseline migrations (001–017). Every one of them is
already folded into `supabase/baseline/000_baseline.sql`, sometimes with fixes
or deliberate omissions (see the baseline's header comment).

They are kept for history only. **Never run them** against any database: on a
database built from the baseline they would duplicate triggers, policies and
constraints, and some would re-add things that were removed on purpose (for
example post themes in `archive_006_post_themes.sql`).

New schema changes go in `supabase/migrations/` (starting from
`001_remove_post_themes.sql`), applied after the baseline.
