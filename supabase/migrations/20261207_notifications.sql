-- Guardian Angel notifications: in-app bell, pop-ups (web push + Android app push) and the weekly email digest.
-- Run this once in the Supabase SQL editor (SQL → New query → paste → Run), after 20261130_knowledge_hub.sql.
-- Safe to re-run.

-- ---------------------------------------------------------------- notifications
-- One row per event. user_id null = a broadcast that every user may see, filtered by their preferences
-- (see notification_visible_to). user_id set = a personal notification (milestones on your uploads).
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null,
  subject text,
  actor_id uuid references auth.users(id) on delete set null,
  title text not null,
  body text not null default '',
  url text not null default '/',
  image text,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  pushed_at timestamptz,
  constraint notifications_kind check (kind in ('knowledge_new', 'youtube_new', 'milestone', 'announcement')),
  constraint notifications_title_len check (char_length(title) <= 200),
  constraint notifications_body_len check (char_length(body) <= 600)
);

create index if not exists notifications_feed_idx on public.notifications (created_at desc);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unpushed_idx on public.notifications (created_at) where pushed_at is null;

-- ---------------------------------------------------------------- preferences (one row per user, created on first save)
create table if not exists public.notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  new_documents text not null default 'all',          -- all | followed | off
  follow_subjects text[] not null default '{}',
  youtube boolean not null default true,
  milestones boolean not null default true,
  email_digest text not null default 'weekly',        -- weekly | off
  last_seen_at timestamptz not null default now(),
  last_digest_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint notification_prefs_docs check (new_documents in ('all', 'followed', 'off')),
  constraint notification_prefs_digest check (email_digest in ('weekly', 'off')),
  constraint notification_prefs_subjects_len check (cardinality(follow_subjects) <= 80)
);

-- ---------------------------------------------------------------- follow a contributor
create table if not exists public.knowledge_follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  contributor_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, contributor_id),
  constraint knowledge_follows_not_self check (user_id <> contributor_id)
);
create index if not exists knowledge_follows_contributor_idx on public.knowledge_follows (contributor_id);

-- ---------------------------------------------------------------- push destinations (a browser or the Android app)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,                 -- web (Web Push) | expo (Guardian Angel Android app)
  endpoint text not null unique,      -- Web Push endpoint URL, or the ExponentPushToken[...]
  p256dh text,
  auth text,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  constraint push_subscriptions_kind check (kind in ('web', 'expo'))
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------- row level security
alter table public.notifications enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.knowledge_follows enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "notifications_read" on public.notifications;
create policy "notifications_read" on public.notifications for select to authenticated
  using (user_id = auth.uid() or user_id is null);
-- No insert/update/delete for clients: rows come from triggers and the server (service role).

drop policy if exists "notification_prefs_own" on public.notification_prefs;
create policy "notification_prefs_own" on public.notification_prefs for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke update on public.notification_prefs from anon, authenticated;
grant update (new_documents, follow_subjects, youtube, milestones, email_digest, last_seen_at, updated_at)
  on public.notification_prefs to authenticated;

drop policy if exists "knowledge_follows_own" on public.knowledge_follows;
create policy "knowledge_follows_own" on public.knowledge_follows for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions_own" on public.push_subscriptions;
create policy "push_subscriptions_own" on public.push_subscriptions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------- who sees what
create or replace function public.notification_visible_to(n public.notifications, p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when n.user_id is not null then
      n.user_id = p_uid and (n.kind <> 'milestone' or coalesce((select p.milestones from notification_prefs p where p.user_id = p_uid), true))
    when n.kind = 'announcement' then true
    when n.kind = 'youtube_new' then
      coalesce((select p.youtube from notification_prefs p where p.user_id = p_uid), true)
    when n.kind = 'knowledge_new' then
      n.actor_id is distinct from p_uid and (
        case coalesce((select p.new_documents from notification_prefs p where p.user_id = p_uid), 'all')
          when 'all' then true
          when 'followed' then
            n.subject = any(coalesce((select p.follow_subjects from notification_prefs p where p.user_id = p_uid), '{}'))
            or exists (select 1 from knowledge_follows f where f.user_id = p_uid and f.contributor_id = n.actor_id)
          else false
        end)
    else false
  end;
$$;
revoke all on function public.notification_visible_to(public.notifications, uuid) from public, anon, authenticated;

-- The signed-in user's bell: newest first, with an unread flag.
create or replace function public.notification_feed(p_limit integer default 30)
returns table (id uuid, kind text, title text, body text, url text, image text, created_at timestamptz, unread boolean)
language sql stable security definer set search_path = public as $$
  select n.id, n.kind, n.title, n.body, n.url, n.image, n.created_at,
         n.created_at > coalesce((select p.last_seen_at from notification_prefs p where p.user_id = auth.uid()),
                                 now() - interval '3 days') as unread
    from notifications n
   where auth.uid() is not null
     and n.created_at > now() - interval '60 days'
     and (n.user_id = auth.uid() or n.user_id is null)
     and public.notification_visible_to(n, auth.uid())
   order by n.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;
revoke all on function public.notification_feed(integer) from public, anon;
grant execute on function public.notification_feed(integer) to authenticated;

create or replace function public.notification_mark_seen() returns void
language sql security definer set search_path = public as $$
  insert into notification_prefs (user_id, last_seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set last_seen_at = now();
$$;
revoke all on function public.notification_mark_seen() from public, anon;
grant execute on function public.notification_mark_seen() to authenticated;

-- Server only: the push destinations for a batch of notifications.
create or replace function public.notification_push_targets(p_ids uuid[])
returns table (notification_id uuid, subscription_id uuid, kind text, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select n.id, s.id, s.kind, s.endpoint, s.p256dh, s.auth
    from notifications n
    join push_subscriptions s on (n.user_id is null or s.user_id = n.user_id)
   where n.id = any(p_ids)
     and public.notification_visible_to(n, s.user_id);
$$;
revoke all on function public.notification_push_targets(uuid[]) from public, anon, authenticated;
grant execute on function public.notification_push_targets(uuid[]) to service_role;

-- Server only: users due a weekly digest, with what they have not seen in email yet.
create or replace function public.notification_digest_due(p_limit integer default 200)
returns table (user_id uuid, email text, items jsonb)
language sql stable security definer set search_path = public, auth as $$
  with users_due as (
    select u.id, u.email, coalesce(p.last_digest_at, now() - interval '7 days') as since
      from auth.users u
      left join public.notification_prefs p on p.user_id = u.id
     where u.email is not null
       and u.email_confirmed_at is not null
       and u.deleted_at is null
       and coalesce(p.email_digest, 'weekly') = 'weekly'
       and (p.last_digest_at is null or p.last_digest_at < now() - interval '6 days')
  )
  select d.id, d.email,
         (select jsonb_agg(jsonb_build_object('kind', x.kind, 'title', x.title, 'body', x.body, 'url', x.url) order by x.created_at desc)
            from (select n.* from public.notifications n
                   where n.created_at > d.since
                     and (n.user_id = d.id or n.user_id is null)
                     and public.notification_visible_to(n, d.id)
                   order by n.created_at desc limit 12) x) as items
    from users_due d
   where exists (select 1 from public.notifications n
                  where n.created_at > d.since
                    and (n.user_id = d.id or n.user_id is null)
                    and public.notification_visible_to(n, d.id))
   limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
revoke all on function public.notification_digest_due(integer) from public, anon, authenticated;
grant execute on function public.notification_digest_due(integer) to service_role;

create or replace function public.notification_digest_sent(p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into notification_prefs (user_id, last_digest_at) values (p_user, now())
  on conflict (user_id) do update set last_digest_at = now();
$$;
revoke all on function public.notification_digest_sent(uuid) from public, anon, authenticated;
grant execute on function public.notification_digest_sent(uuid) to service_role;

create or replace function public.notification_email_off(p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into notification_prefs (user_id, email_digest) values (p_user, 'off')
  on conflict (user_id) do update set email_digest = 'off', updated_at = now();
$$;
revoke all on function public.notification_email_off(uuid) from public, anon, authenticated;
grant execute on function public.notification_email_off(uuid) to service_role;

-- ---------------------------------------------------------------- events from the Knowledge Hub
create or replace function public.knowledge_notify_new_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text;
  what text;
begin
  if new.status <> 'published' then return null; end if;
  select nullif(display_name, '') into who from knowledge_contributors where user_id = new.user_id;
  what := case new.kind when 'notes' then 'notes' when 'document' then 'document' when 'slides' then 'slides'
                        when 'video' then 'video lecture' when 'image' then 'visual notes' when 'audio' then 'audio'
                        else 'resource' end;
  insert into notifications (kind, subject, actor_id, title, body, url, dedupe_key)
  values ('knowledge_new', new.subject, new.user_id,
          left('New ' || what || ': ' || new.title, 200),
          left(coalesce(who, 'A Guardian Jawan') || ' shared it free in the Knowledge Hub.', 600),
          '/knowledge-hub/' || new.id, 'knowledge:' || new.id)
  on conflict (dedupe_key) do nothing;
  return null;
end $$;

drop trigger if exists knowledge_items_notify on public.knowledge_items;
create trigger knowledge_items_notify after insert on public.knowledge_items
  for each row execute function public.knowledge_notify_new_item();

-- Milestones for the person who shared: downloads and likes.
create or replace function public.knowledge_milestone(p_item uuid, p_metric text, p_value integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  it record;
begin
  if p_value not in (10, 50, 100, 250, 500, 1000, 5000) then return; end if;
  select id, user_id, title into it from knowledge_items where id = p_item;
  if it.id is null then return; end if;
  insert into notifications (user_id, kind, title, body, url, dedupe_key)
  values (it.user_id, 'milestone',
          left(p_value || ' ' || p_metric || ' on "' || it.title || '"', 200),
          'Your sadaqah jariyah is reaching CSS Jawans. Share it again to reach even more.',
          '/knowledge-hub/' || it.id, 'milestone:' || it.id || ':' || p_metric || ':' || p_value)
  on conflict (dedupe_key) do nothing;
end $$;
revoke all on function public.knowledge_milestone(uuid, text, integer) from public, anon, authenticated;

-- Same counters as before, now also raising download milestones.
create or replace function public.knowledge_bump(p_item uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare
  downloads integer;
begin
  update public.knowledge_items
     set view_count = view_count + (case when p_kind = 'view' then 1 else 0 end),
         download_count = download_count + (case when p_kind = 'download' then 1 else 0 end),
         share_count = share_count + (case when p_kind = 'share' then 1 else 0 end)
   where id = p_item and status = 'published'
  returning download_count into downloads;
  if p_kind = 'download' and downloads is not null then
    perform public.knowledge_milestone(p_item, 'downloads', downloads);
  end if;
end $$;
revoke all on function public.knowledge_bump(uuid, text) from public;
grant execute on function public.knowledge_bump(uuid, text) to anon, authenticated;

create or replace function public.knowledge_like_count_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  likes integer;
begin
  if tg_op = 'INSERT' then
    update public.knowledge_items set like_count = like_count + 1 where id = new.item_id returning like_count into likes;
    if likes is not null then perform public.knowledge_milestone(new.item_id, 'likes', likes); end if;
  elsif tg_op = 'DELETE' then
    update public.knowledge_items set like_count = greatest(0, like_count - 1) where id = old.item_id;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- live updates for the bell
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
