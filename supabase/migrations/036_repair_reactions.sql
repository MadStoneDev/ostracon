-- ============================================================================
-- 036_repair_reactions
--
-- F.38: reactions fail on production with 42P10 ("there is no unique or
-- exclusion constraint matching the ON CONFLICT specification") from
-- set_fragment_reaction() / set_fragment_reaction_as(), so nothing saves.
--
-- Why: set_fragment_reaction() (029) saves with
-- ON CONFLICT (fragment_id, user_id), which needs a unique index on exactly
-- those two columns. 029 doesn't make one: it relies on
-- fragment_reactions_one_per_post from 019. On production that index was
-- never there (019 didn't run, or its run failed and rolled back), so the
-- only unique index was 010's fragment_reactions_one_per_set
-- (fragment_id, user_id, reaction_set). 029's first run drops the
-- reaction_set column, and Postgres drops every index on a dropped column
-- with it: from then on nothing was unique per person and post. 020-035 all
-- run without 019, so nothing failed until a reaction was saved. Running
-- the F.32 copy of 029 and then the F.33 copy didn't cause it (both copies
-- leave the index alone, and each runs in one transaction).
-- supabase/sql/check-migrations.sql shows 019 as "missing" or "partly" on a
-- database like that.
--
-- This does 019's part 1 again and checks 029's table changes:
--   1. Whatever 029 left undone on the tables: the reaction_set column and
--      the old test reactions (only if reaction_set is somehow still
--      there), the key check, fragments.is_sensitive and quote_hidden. 029
--      never dropped fragment_reactions.type (nullable since 010, unused),
--      so neither does this: fragment_reaction_types stays for comment likes.
--   2. Any unique index or constraint on fragment_reactions that isn't
--      one per person and post (010's, the baseline's) goes.
--   3. Duplicates: each person keeps their latest reaction on a post
--      (latest created_at, then id), as 019 did. Their notifications stay.
--   4. The unique constraint fragment_reactions_one_per_post
--      (fragment_id, user_id), made from 019's index where it's there, and
--      019's index for the people sheet.
--   5. A check that it worked: otherwise nothing is saved.
--
-- Functions are left as 029-035 made them: they're right once the
-- constraint is there. If check-migrations.sql shows another migration as
-- partly applied, run that file again (each is safe to run twice; after 033,
-- run 034 and 035 again too).
--
-- Runs after 035, with the site that's live now (it only adds the
-- constraint the live functions already expect). One transaction; safe to
-- run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. 029's table changes
-- ----------------------------------------------------------------------------

-- As in 029: only while the old shape is still there.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'fragment_reactions'
                AND column_name = 'reaction_set') THEN
    DELETE FROM public.notifications WHERE type IN ('reaction', 'like');
    DELETE FROM public.fragment_reactions;
    ALTER TABLE public.fragment_reactions DROP COLUMN reaction_set;
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.reaction_set_for(text, boolean);

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS is_sensitive boolean DEFAULT false NOT NULL;
ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS quote_hidden boolean DEFAULT false NOT NULL;

-- The key check (029), if it's missing. is_reaction_key() comes from 029.
DO $$
BEGIN
  IF to_regprocedure('public.is_reaction_key(text)') IS NULL THEN
    RAISE EXCEPTION '036 needs 029: run 029_reactions_sensitive.sql (then 030-035) first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.fragment_reactions'::regclass
                    AND conname = 'fragment_reactions_reaction_key_valid') THEN
    DELETE FROM public.fragment_reactions WHERE NOT public.is_reaction_key(reaction_key);
    ALTER TABLE public.fragment_reactions
      ADD CONSTRAINT fragment_reactions_reaction_key_valid
      CHECK (public.is_reaction_key(reaction_key));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Unique rules that aren't one per person and post
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragment_reactions
  DROP CONSTRAINT IF EXISTS fragment_reactions_fragment_id_user_id_type_key;
DROP INDEX IF EXISTS public.fragment_reactions_one_per_set;

-- ----------------------------------------------------------------------------
-- 3. Duplicates: keep each person's latest
-- ----------------------------------------------------------------------------

DELETE FROM public.fragment_reactions r
 USING public.fragment_reactions newer
 WHERE newer.fragment_id = r.fragment_id
   AND newer.user_id = r.user_id
   AND newer.id <> r.id
   AND (COALESCE(newer.created_at, '-infinity'), newer.id)
     > (COALESCE(r.created_at, '-infinity'), r.id);

-- ----------------------------------------------------------------------------
-- 4. One per person and post
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.fragment_reactions'::regclass
                    AND conname = 'fragment_reactions_one_per_post') THEN
    -- 019's index, where it's there, becomes the constraint (same name).
    CREATE UNIQUE INDEX IF NOT EXISTS fragment_reactions_one_per_post
      ON public.fragment_reactions USING btree (fragment_id, user_id);
    ALTER TABLE public.fragment_reactions
      ADD CONSTRAINT fragment_reactions_one_per_post
      UNIQUE USING INDEX fragment_reactions_one_per_post;
  END IF;
END $$;

-- Who reacted with what, newest first (the people sheet; 019).
CREATE INDEX IF NOT EXISTS idx_fragment_reactions_fragment_key_recent
  ON public.fragment_reactions USING btree (fragment_id, reaction_key, created_at DESC, user_id);

-- ----------------------------------------------------------------------------
-- 5. Check
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
      JOIN pg_index i ON i.indexrelid = con.conindid
     WHERE con.conrelid = 'public.fragment_reactions'::regclass
       AND con.conname = 'fragment_reactions_one_per_post'
       AND con.contype = 'u'
       AND i.indnkeyatts = 2
       AND i.indpred IS NULL
       AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
              FROM pg_attribute a
             WHERE a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey))
           = ARRAY['fragment_id', 'user_id']) THEN
    RAISE EXCEPTION '036: fragment_reactions_one_per_post isn''t unique on (fragment_id, user_id)';
  END IF;
END $$;

COMMIT;
