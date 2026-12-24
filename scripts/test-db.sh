#!/usr/bin/env bash
# Database tests: starts a throwaway Supabase Postgres container, applies the
# baseline and migrations in order, then runs supabase/tests/*.test.sql.
# Needs Docker. Usage: npm run test:db
#
# DB_CONTAINER=<id or name> uses a fresh container that's already running
# instead (CI's Postgres service container, .github/workflows/ci.yml; the
# same image, POSTGRES_PASSWORD=postgres): supabase/ is copied into it, and
# it's left running.
#
# A second database, replay, gets production's actual history (F.38): no
# 019, and 029's F.32 copy then its F.33 copy. It shows the 42P10 reactions
# failure, then 036 must repair it. supabase/sql/check-migrations.sql is
# checked on both.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IMAGE="${SUPABASE_PG_IMAGE:-public.ecr.aws/supabase/postgres:15.8.1.085}"

if [ -n "${DB_CONTAINER:-}" ]; then
  NAME="$DB_CONTAINER"
  docker cp "$ROOT/supabase" "$NAME:/work"
else
  NAME="ostracon-dbtest-$$"
  cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
  trap cleanup EXIT
  docker run -d --name "$NAME" -e POSTGRES_PASSWORD=postgres \
    -v "$ROOT/supabase:/work:ro" "$IMAGE" >/dev/null
fi

echo "Waiting for Postgres..."
for _ in $(seq 1 90); do
  if docker exec "$NAME" pg_isready -U postgres -h localhost >/dev/null 2>&1 \
     && docker exec "$NAME" psql -U postgres -h localhost -tAc "select 1 from pg_roles where rolname='authenticated'" 2>/dev/null | grep -q 1; then
    break
  fi
  sleep 1
done
sleep 2

# The replay database: a copy of the fresh one (auth schema and all), made
# before anything else runs. The image's background workers hold the
# template open, so they're stopped first (they reconnect by themselves).
for attempt in 1 2 3 4 5; do
  if docker exec -e PGPASSWORD=postgres "$NAME" psql -U supabase_admin -h localhost -d template1 -q \
       -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'postgres' AND pid <> pg_backend_pid()" \
       -c "CREATE DATABASE replay TEMPLATE postgres OWNER postgres" >/dev/null 2>&1; then
    break
  fi
  [ "$attempt" = 5 ] && { echo "Couldn't make the replay database"; exit 1; }
  sleep 1
done

run_in() {
  echo "== [$1] $2"
  docker exec -e PGPASSWORD=postgres "$NAME" \
    psql -U postgres -h localhost -d "$1" -v ON_ERROR_STOP=1 -q -f "/work/$2"
}
run() { run_in postgres "$1"; }

# check_migrations <database> <expected>: supabase/sql/check-migrations.sql's
# "migration status" rows, one per line, must be exactly <expected>.
check_migrations() {
  local got
  got="$(docker exec -e PGPASSWORD=postgres "$NAME" \
    psql -U postgres -h localhost -d "$1" -v ON_ERROR_STOP=1 -qAt -F ' ' -f /work/sql/check-migrations.sql \
    | awk '{print $1, $2}')"
  if [ "$got" != "$2" ]; then
    echo "FAIL: check-migrations.sql on $1:"
    docker exec -e PGPASSWORD=postgres "$NAME" \
      psql -U postgres -h localhost -d "$1" -q -f /work/sql/check-migrations.sql
    echo "expected:"; echo "$2"
    exit 1
  fi
  echo "ok - check-migrations.sql on $1"
}

# Runs a migration, adds data (posts, reactions, notifications...), runs it
# again and checks every row of every table is as it was (F.36).
twice() {
  run "$1"
  run tests/rerun.seed.sql
  echo "== re-running $1 (must be a no-op)"
  run "$1"
  run tests/rerun.check.sql
}

run baseline/000_baseline.sql
run migrations/001_remove_post_themes.sql
run tests/002_dm_safety.pre.sql
run migrations/002_dm_safety.sql
echo "== re-running 002 (must be a no-op)"
run migrations/002_dm_safety.sql
run tests/002_dm_safety.test.sql
run tests/003_group_requests.pre.sql
run migrations/003_group_requests.sql
echo "== re-running 003 (must be a no-op)"
run migrations/003_group_requests.sql
run tests/003_group_requests.test.sql
run migrations/004_terms_acceptance.sql
echo "== re-running 004 (must be a no-op)"
run migrations/004_terms_acceptance.sql
run tests/004_terms_acceptance.test.sql
run migrations/005_crisis_push.sql
echo "== re-running 005 (must be a no-op)"
run migrations/005_crisis_push.sql
run tests/005_crisis_push.test.sql
run migrations/006_admin_lockdown.sql
echo "== re-running 006 (must be a no-op)"
run migrations/006_admin_lockdown.sql
run tests/006_admin_lockdown.test.sql
run tests/007_posting.pre.sql
run migrations/007_posting.sql
echo "== re-running 007 (must be a no-op)"
run migrations/007_posting.sql
run tests/007_posting.test.sql
run tests/008_feeds.pre.sql
run migrations/008_feeds.sql
echo "== re-running 008 (must be a no-op)"
run migrations/008_feeds.sql
run tests/008_feeds.test.sql
run tests/009_stories.pre.sql
run migrations/009_stories.sql
echo "== re-running 009 (must be a no-op)"
run migrations/009_stories.sql
run tests/009_stories.test.sql
run tests/010_reactions.pre.sql
run migrations/010_reactions.sql
echo "== re-running 010 (must be a no-op)"
run migrations/010_reactions.sql
run tests/010_reactions.test.sql
run migrations/011_profiles_communities.sql
echo "== re-running 011 (must be a no-op)"
run migrations/011_profiles_communities.sql
run tests/011_profiles_communities.test.sql
run migrations/012_account_devices.sql
echo "== re-running 012 (must be a no-op)"
run migrations/012_account_devices.sql
run tests/012_account_devices.test.sql
run migrations/013_realtime_reactions.sql
echo "== re-running 013 (must be a no-op)"
run migrations/013_realtime_reactions.sql
run tests/013_realtime_reactions.test.sql
run migrations/014_supporter_flag.sql
echo "== re-running 014 (must be a no-op)"
run migrations/014_supporter_flag.sql
run tests/014_supporter_flag.test.sql
run migrations/015_app_nsfw.sql
echo "== re-running 015 (must be a no-op)"
run migrations/015_app_nsfw.sql
run tests/015_app_nsfw.test.sql
run migrations/016_expo_push_tickets.sql
echo "== re-running 016 (must be a no-op)"
run migrations/016_expo_push_tickets.sql
run tests/016_expo_push_tickets.test.sql
run tests/017_message_reaction_removals.pre.sql
run migrations/017_message_reaction_removals.sql
echo "== re-running 017 (must be a no-op)"
run migrations/017_message_reaction_removals.sql
run tests/017_message_reaction_removals.test.sql
run tests/018_comment_likes_settings.pre.sql
run migrations/018_comment_likes_settings.sql
echo "== re-running 018 (must be a no-op)"
run migrations/018_comment_likes_settings.sql
run tests/018_comment_likes_settings.test.sql
run tests/019_one_reaction_per_post.pre.sql
run migrations/019_one_reaction_per_post.sql
echo "== re-running 019 (must be a no-op)"
run migrations/019_one_reaction_per_post.sql
run tests/019_one_reaction_per_post.test.sql
run tests/020_profile_tabs.pre.sql
run migrations/020_profile_tabs.sql
echo "== re-running 020 (must be a no-op)"
run migrations/020_profile_tabs.sql
run tests/020_profile_tabs.test.sql
run migrations/021_comment_stats.sql
echo "== re-running 021 (must be a no-op)"
run migrations/021_comment_stats.sql
run tests/021_comment_stats.test.sql
run migrations/022_posts_feeds.sql
echo "== re-running 022 (must be a no-op)"
run migrations/022_posts_feeds.sql
run tests/022_posts_feeds.test.sql
run migrations/023_first_run_muted_words.sql
echo "== re-running 023 (must be a no-op)"
run migrations/023_first_run_muted_words.sql
run tests/023_first_run_muted_words.test.sql
run migrations/024_profile_photos_leave_group.sql
echo "== re-running 024 (must be a no-op)"
run migrations/024_profile_photos_leave_group.sql
run tests/024_profile_photos_leave_group.test.sql
run migrations/025_add_people_to_groups.sql
echo "== re-running 025 (must be a no-op)"
run migrations/025_add_people_to_groups.sql
run tests/025_add_people_to_groups.test.sql
run migrations/026_saved_posts.sql
echo "== re-running 026 (must be a no-op)"
run migrations/026_saved_posts.sql
run tests/026_saved_posts.test.sql
run migrations/027_community_tools_appeals.sql
echo "== re-running 027 (must be a no-op)"
run migrations/027_community_tools_appeals.sql
run tests/027_community_tools_appeals.test.sql
twice migrations/028_scheduled_quote_unpublished.sql
run tests/028_scheduled_quote_unpublished.test.sql
# As production ran it (F.38): the F.32 copy first, then the F.33 copy.
run tests/history/029_reactions_sensitive.f32.sql
twice migrations/029_reactions_sensitive.sql
run tests/029_reactions_sensitive.test.sql
twice migrations/030_mutuals_only_profile_extras.sql
run tests/030_mutuals_only_profile_extras.test.sql
twice migrations/031_server_writes_revisions.sql
run tests/031_server_writes_revisions.test.sql
twice migrations/032_activity_lockdown.sql
run tests/032_activity_lockdown.test.sql
run tests/033_scheduled_posts.pre.sql
twice migrations/033_scheduled_posts.sql
run tests/033_scheduled_posts.test.sql
twice migrations/034_write_lockdown.sql
run tests/034_write_lockdown.test.sql
twice migrations/035_plus_perks.sql
run tests/035_plus_perks.test.sql
twice migrations/036_repair_reactions.sql
run tests/036_repair_reactions.test.sql
twice migrations/037_archive_deleted_community_posts.sql
run tests/037_archive_deleted_community_posts.test.sql
# What "Photos and reactions for mutuals only" hides, from a mutual, a follower and a stranger (F.30; mutuals since 030).
run tests/profile_privacy.test.sql
ALL_APPLIED="019 applied
028 applied
029 applied
030 applied
031 applied
032 applied
033 applied
034 applied
035 applied
036 applied
037 applied"
check_migrations postgres "$ALL_APPLIED"

# Production's history (F.38): every migration but 019, and 029's F.32 copy
# before its F.33 copy. Migrations only (no per-migration tests).
echo "== replay: production's history"
run_in replay baseline/000_baseline.sql
for f in "$ROOT"/supabase/migrations/0*.sql; do
  b="$(basename "$f")"
  case "$b" in
    019_*) continue ;;
    029_*) run_in replay tests/history/029_reactions_sensitive.f32.sql ;;
    036_* | 037_*) continue ;;
  esac
  run_in replay "migrations/$b"
done
check_migrations replay "019 partly
028 applied
029 applied
030 applied
031 applied
032 applied
033 applied
034 applied
035 applied
036 missing
037 missing"
run_in replay tests/036_repair_reactions.replay.pre.sql
run_in replay migrations/036_repair_reactions.sql
echo "== [replay] re-running 036 (must be a no-op)"
run_in replay migrations/036_repair_reactions.sql
run_in replay tests/036_repair_reactions.test.sql
run_in replay migrations/037_archive_deleted_community_posts.sql
run_in replay tests/037_archive_deleted_community_posts.test.sql
check_migrations replay "$ALL_APPLIED"

echo "All database tests passed."
