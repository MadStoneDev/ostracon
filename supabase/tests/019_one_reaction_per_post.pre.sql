-- Fixture loaded before 019_one_reaction_per_post: two people who each hold
-- two reactions on one post (one from the vent set, one from after dark,
-- written before and after the post was flagged NSFW), as 010 allowed.
-- 019 must keep each person's most recent one. Run as postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000019aa1', 'pre-ada19@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000019aa2', 'pre-ben19@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000019aa3', 'pre-cat19@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-000000019aa1', 'preada19'),
  ('aaaaaaaa-0000-0000-0000-000000019aa2', 'preben19'),
  ('aaaaaaaa-0000-0000-0000-000000019aa3', 'precat19');
INSERT INTO public.fragments (id, user_id, content, published_at) VALUES
  ('f9f9f9f9-0000-0000-0000-000000019aa1', 'aaaaaaaa-0000-0000-0000-000000019aa1', '<p>pre</p>', now());

-- Vent set first. Ben's is older than his after-dark one; Cat's is newer.
INSERT INTO public.fragment_reactions (fragment_id, user_id, reaction_key, created_at) VALUES
  ('f9f9f9f9-0000-0000-0000-000000019aa1', 'aaaaaaaa-0000-0000-0000-000000019aa2', 'vent.hug', now() - interval '3 days'),
  ('f9f9f9f9-0000-0000-0000-000000019aa1', 'aaaaaaaa-0000-0000-0000-000000019aa3', 'vent.same', now() - interval '1 day');

UPDATE public.fragments SET is_nsfw = true WHERE id = 'f9f9f9f9-0000-0000-0000-000000019aa1';

INSERT INTO public.fragment_reactions (fragment_id, user_id, reaction_key, created_at) VALUES
  ('f9f9f9f9-0000-0000-0000-000000019aa1', 'aaaaaaaa-0000-0000-0000-000000019aa2', 'after_dark.hot', now() - interval '2 days'),
  ('f9f9f9f9-0000-0000-0000-000000019aa1', 'aaaaaaaa-0000-0000-0000-000000019aa3', 'after_dark.wow', now() - interval '2 days');
