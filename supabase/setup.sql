-- Idea board: tables and security rules.
-- Paste this whole file into Supabase > SQL Editor, then click Run.

-- 1. Ideas table. The database fills user_id and author from the signed-in user.
create table public.ideas (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author text not null default coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() ->> 'email'
  ),                                     -- name if set, else email
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index ideas_user_id_idx on public.ideas (user_id);

-- 2. Votes table. One vote per user per idea.
create table public.votes (
  idea_id bigint not null references public.ideas (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

create index votes_user_id_idx on public.votes (user_id);

-- 3. Who may touch the tables at all: signed-in users only, nobody signed out.
--    They may write only title/body (ideas) and idea_id (votes), so nobody can impersonate another user.
revoke all on public.ideas from anon, authenticated;
grant select, delete on public.ideas to authenticated;
grant insert (title, body) on public.ideas to authenticated;

revoke all on public.votes from anon, authenticated;
grant select, delete on public.votes to authenticated;
grant insert (idea_id) on public.votes to authenticated;

-- 4. Turn on Row Level Security: every row is checked against the rules below
alter table public.ideas enable row level security;
alter table public.votes enable row level security;

-- 5. The rules for ideas
create policy "Signed-in users can read all ideas"
on public.ideas for select
to authenticated
using (true);

create policy "Users can add their own ideas"
on public.ideas for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own ideas"
on public.ideas for delete
to authenticated
using ((select auth.uid()) = user_id);

-- 6. The rules for votes
create policy "Signed-in users can read all votes"
on public.votes for select
to authenticated
using (true);

create policy "Users can cast their own votes"
on public.votes for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can remove their own votes"
on public.votes for delete
to authenticated
using ((select auth.uid()) = user_id);
