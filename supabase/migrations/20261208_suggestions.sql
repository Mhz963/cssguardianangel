-- Suggestion Box: members suggest improvements, vote on each other's ideas, and the team replies.
-- The site reads and writes only through the functions below; the tables themselves are closed to clients.
-- Run after 20261207_notifications.sql (it adds the 'suggestion' notification kind).

create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null default 'A CSS Jawan',
  category text not null default 'feature',
  title text not null,
  details text not null default '',
  is_public boolean not null default true,   -- false: only the team sees it
  hidden boolean not null default false,     -- set by the team for spam
  status text not null default 'new',
  team_reply text not null default '',
  votes integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suggestions_category check (category in ('feature', 'content', 'design', 'bug', 'app', 'other')),
  constraint suggestions_status check (status in ('new', 'reviewing', 'planned', 'done', 'not_now')),
  constraint suggestions_title_len check (char_length(title) between 4 and 120),
  constraint suggestions_details_len check (char_length(details) <= 2000),
  constraint suggestions_reply_len check (char_length(team_reply) <= 1000),
  constraint suggestions_name_len check (char_length(author_name) <= 80)
);

create index if not exists suggestions_board_idx on public.suggestions (votes desc, created_at desc);
create index if not exists suggestions_user_idx on public.suggestions (user_id, created_at desc);

create table if not exists public.suggestion_votes (
  suggestion_id uuid not null references public.suggestions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (suggestion_id, user_id)
);

alter table public.suggestions enable row level security;
alter table public.suggestion_votes enable row level security;
revoke all on public.suggestions, public.suggestion_votes from anon, authenticated;

-- Personal notifications for suggestion updates.
alter table public.notifications drop constraint if exists notifications_kind;
alter table public.notifications add constraint notifications_kind
  check (kind in ('knowledge_new', 'youtube_new', 'milestone', 'announcement', 'suggestion'));

-- ---------------------------------------------------------------- helpers
-- The super admin is the same account the site's admin dashboard uses (VITE_SUPER_ADMIN_EMAIL).
create or replace function public.suggestion_is_admin() returns boolean
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'muhammadhasan963@gmail.com'
$$;

-- ---------------------------------------------------------------- board
create or replace function public.suggestion_board(p_limit integer default 200)
returns table (
  id uuid, author_name text, category text, title text, details text, is_public boolean, hidden boolean,
  status text, team_reply text, votes integer, created_at timestamptz, updated_at timestamptz, mine boolean, voted boolean
)
language sql stable security definer set search_path = public as $$
  select s.id, s.author_name, s.category, s.title, s.details, s.is_public, s.hidden,
         s.status, s.team_reply, s.votes, s.created_at, s.updated_at,
         s.user_id = auth.uid() as mine,
         exists (select 1 from suggestion_votes v where v.suggestion_id = s.id and v.user_id = auth.uid()) as voted
  from suggestions s
  where (s.is_public and not s.hidden) or s.user_id = auth.uid() or suggestion_is_admin()
  order by s.votes desc, s.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
grant execute on function public.suggestion_board(integer) to anon, authenticated;

-- ---------------------------------------------------------------- submit
create or replace function public.suggestion_submit(
  p_category text, p_title text, p_details text, p_public boolean default true, p_anonymous boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  name text;
  new_id uuid;
  admin_id uuid;
begin
  if uid is null then raise exception 'Sign in to send a suggestion.'; end if;
  if (select count(*) from suggestions where user_id = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You have sent 5 suggestions today. Please try again tomorrow.';
  end if;

  if coalesce(p_anonymous, false) then
    name := 'A CSS Jawan';
  else
    select coalesce(
      nullif(trim((select c.display_name from knowledge_contributors c where c.user_id = uid)), ''),
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      'A CSS Jawan')
    into name from auth.users u where u.id = uid;
  end if;

  insert into suggestions (user_id, author_name, category, title, details, is_public)
  values (uid, left(coalesce(name, 'A CSS Jawan'), 80), coalesce(p_category, 'other'), trim(p_title),
          trim(coalesce(p_details, '')), coalesce(p_public, true))
  returning id into new_id;

  -- The author's own vote counts from the start.
  insert into suggestion_votes (suggestion_id, user_id) values (new_id, uid);
  update suggestions set votes = 1 where id = new_id;

  -- Tell the team.
  select u.id into admin_id from auth.users u where lower(u.email) = 'muhammadhasan963@gmail.com' limit 1;
  if admin_id is not null and admin_id <> uid then
    insert into notifications (user_id, kind, title, body, url, dedupe_key)
    values (admin_id, 'suggestion', 'New suggestion: ' || left(trim(p_title), 150),
            left(trim(coalesce(p_details, '')), 300), '/suggestions?id=' || new_id, 'suggestion-new-' || new_id)
    on conflict do nothing;
  end if;
  return new_id;
end;
$$;
revoke all on function public.suggestion_submit(text, text, text, boolean, boolean) from public, anon;
grant execute on function public.suggestion_submit(text, text, text, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------- vote (toggle) -> new count
create or replace function public.suggestion_vote(p_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n integer;
begin
  if uid is null then raise exception 'Sign in to vote.'; end if;
  if not exists (select 1 from suggestions s where s.id = p_id and ((s.is_public and not s.hidden) or s.user_id = uid)) then
    raise exception 'Suggestion not found.';
  end if;
  delete from suggestion_votes where suggestion_id = p_id and user_id = uid;
  if not found then
    insert into suggestion_votes (suggestion_id, user_id) values (p_id, uid);
  end if;
  update suggestions set votes = (select count(*) from suggestion_votes where suggestion_id = p_id)
  where id = p_id returning votes into n;
  return n;
end;
$$;
revoke all on function public.suggestion_vote(uuid) from public, anon;
grant execute on function public.suggestion_vote(uuid) to authenticated;

-- ---------------------------------------------------------------- delete (author while still new, or the team)
create or replace function public.suggestion_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from suggestions
  where id = p_id and (suggestion_is_admin() or (user_id = auth.uid() and status = 'new'));
  if not found then raise exception 'This suggestion can no longer be deleted.'; end if;
end;
$$;
revoke all on function public.suggestion_delete(uuid) from public, anon;
grant execute on function public.suggestion_delete(uuid) to authenticated;

-- ---------------------------------------------------------------- team: status, reply, hide
create or replace function public.suggestion_admin_update(p_id uuid, p_status text, p_reply text, p_hidden boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  s suggestions;
  label text;
begin
  if not suggestion_is_admin() then raise exception 'Only the Guardian Angel team can do this.'; end if;
  select * into s from suggestions where id = p_id;
  if not found then raise exception 'Suggestion not found.'; end if;

  update suggestions
  set status = coalesce(p_status, status),
      team_reply = trim(coalesce(p_reply, team_reply)),
      hidden = coalesce(p_hidden, hidden),
      updated_at = now()
  where id = p_id;

  -- Let the author know when the status changes or a new reply is written.
  if coalesce(p_status, s.status) <> s.status or trim(coalesce(p_reply, s.team_reply)) <> s.team_reply then
    label := case coalesce(p_status, s.status)
      when 'reviewing' then 'is being reviewed'
      when 'planned' then 'is planned'
      when 'done' then 'is now live'
      when 'not_now' then 'is not planned for now'
      else 'has a reply from the team' end;
    insert into notifications (user_id, kind, title, body, url, dedupe_key)
    values (s.user_id, 'suggestion', 'Your suggestion ' || label,
            left(coalesce(nullif(trim(coalesce(p_reply, '')), ''), s.title), 300),
            '/suggestions?id=' || s.id, 'suggestion-update-' || s.id || '-' || extract(epoch from now())::bigint)
    on conflict do nothing;
  end if;
end;
$$;
revoke all on function public.suggestion_admin_update(uuid, text, text, boolean) from public, anon;
grant execute on function public.suggestion_admin_update(uuid, text, text, boolean) to authenticated;
