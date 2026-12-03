-- Idea board: table and security rules.
-- Paste this whole file into Supabase > SQL Editor, then click Run.

-- 1. The table. The database fills user_id and author from the signed-in user.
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

-- 2. Who may touch the table at all: signed-in users only, nobody signed out.
--    They may write only title and body, so nobody can post under another name.
revoke all on public.ideas from anon, authenticated;
grant select, delete on public.ideas to authenticated;
grant insert (title, body) on public.ideas to authenticated;

-- 3. Turn on Row Level Security: every row is checked against the rules below
alter table public.ideas enable row level security;

-- 4. The rules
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
