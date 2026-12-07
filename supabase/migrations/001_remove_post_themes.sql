-- ============================================================================
-- 001_remove_post_themes
--
-- Removes the post themes feature from a database that already has
-- supabase/baseline/000_baseline.sql applied. Paste into Supabase Studio's SQL
-- editor and run once. It runs in one transaction and every statement is
-- guarded, so a failure applies nothing and a second run changes nothing.
--
-- Removes:
--   * fragments.theme_id and its foreign key fragments_theme_id_fkey
--   * post_themes, with its seed rows, RLS policy "Anyone can view active
--     themes" and grants (all dropped with the table)
--   * themed reaction types (hug, feel-you, stay-strong, love, fire, clap,
--     inspire, agree, disagree, thinking, insightful) if any were ever added
--     to fragment_reaction_types, along with reactions that used them
--
-- Keeps one default reaction set for all posts: the single 'like' type.
-- ============================================================================

BEGIN;

-- 1. fragments.theme_id (dropping the column also drops its foreign key)
ALTER TABLE public.fragments DROP CONSTRAINT IF EXISTS fragments_theme_id_fkey;
ALTER TABLE public.fragments DROP COLUMN IF EXISTS theme_id;

-- 2. post_themes (policy, grants and seed rows go with it). No separate
--    DROP POLICY: it errors when the table is already gone, even with IF EXISTS.
DROP TABLE IF EXISTS public.post_themes;

-- 3. Themed reaction types. The theme emoji sets lived in post_themes.emoji_set;
--    this deletes any of those types that made it into fragment_reaction_types,
--    and the reactions pointing at them (the foreign keys don't cascade).
DELETE FROM public.fragment_reactions
WHERE type IN (
  SELECT id FROM public.fragment_reaction_types
  WHERE type IN ('hug', 'feel-you', 'stay-strong', 'love', 'fire', 'clap',
                 'inspire', 'agree', 'disagree', 'thinking', 'insightful')
);

DELETE FROM public.comment_reactions
WHERE type IN (
  SELECT id FROM public.fragment_reaction_types
  WHERE type IN ('hug', 'feel-you', 'stay-strong', 'love', 'fire', 'clap',
                 'inspire', 'agree', 'disagree', 'thinking', 'insightful')
);

DELETE FROM public.fragment_reaction_types
WHERE type IN ('hug', 'feel-you', 'stay-strong', 'love', 'fire', 'clap',
               'inspire', 'agree', 'disagree', 'thinking', 'insightful');

-- 4. The one default reaction set: make sure 'like' exists and is active.
INSERT INTO public.fragment_reaction_types (id, type, emoji, display_order, is_active) VALUES
  ('daa3148f-b839-4a06-8bb8-319bfe14a5cd', 'like', '👍', 1, true)
ON CONFLICT (type) DO UPDATE SET is_active = true;

COMMIT;
