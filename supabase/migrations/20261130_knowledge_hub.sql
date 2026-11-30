-- Guardian Knowledge Hub: community-shared CSS notes, lectures, slides, videos, images and links.
-- Run this once in the Supabase SQL editor (SQL → New query → paste → Run). Safe to re-run.

-- ---------------------------------------------------------------- contributors (public profile card)
create table if not exists public.knowledge_contributors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  headline text not null default '',
  status text not null default 'aspirant',
  qualifier_year integer,
  city text not null default '',
  avatar_path text,
  verified boolean not null default false,      -- set only by the site owner (SQL / service role)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint knowledge_contributors_status check (status in ('aspirant', 'qualifier', 'officer', 'teacher', 'other')),
  constraint knowledge_contributors_name_len check (char_length(display_name) <= 80),
  constraint knowledge_contributors_headline_len check (char_length(headline) <= 140)
);

-- ---------------------------------------------------------------- shared items
create table if not exists public.knowledge_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  subject text not null default 'general',
  kind text not null default 'notes',
  tags text[] not null default '{}',
  file_path text,
  file_name text,
  file_mime text,
  file_size bigint,
  thumb_path text,
  external_url text,
  status text not null default 'published',
  like_count integer not null default 0,
  view_count integer not null default 0,
  download_count integer not null default 0,
  share_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint knowledge_items_title_len check (char_length(title) between 3 and 140),
  constraint knowledge_items_desc_len check (char_length(description) <= 2000),
  constraint knowledge_items_kind check (kind in ('notes', 'document', 'slides', 'video', 'image', 'audio', 'link')),
  constraint knowledge_items_status check (status in ('published', 'hidden')),
  constraint knowledge_items_has_content check (file_path is not null or external_url is not null)
);

create index if not exists knowledge_items_feed_idx on public.knowledge_items (status, created_at desc);
create index if not exists knowledge_items_subject_idx on public.knowledge_items (subject, status);
create index if not exists knowledge_items_user_idx on public.knowledge_items (user_id, created_at desc);

-- ---------------------------------------------------------------- likes and reports
create table if not exists public.knowledge_likes (
  item_id uuid not null references public.knowledge_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);

create table if not exists public.knowledge_reports (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.knowledge_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  details text not null default '',
  created_at timestamptz not null default now(),
  constraint knowledge_reports_reason check (reason in ('copyright', 'wrong', 'spam', 'offensive', 'other')),
  unique (item_id, user_id)
);

-- ---------------------------------------------------------------- row level security
alter table public.knowledge_contributors enable row level security;
alter table public.knowledge_items enable row level security;
alter table public.knowledge_likes enable row level security;
alter table public.knowledge_reports enable row level security;

drop policy if exists "knowledge_contributors_read" on public.knowledge_contributors;
drop policy if exists "knowledge_contributors_insert_own" on public.knowledge_contributors;
drop policy if exists "knowledge_contributors_update_own" on public.knowledge_contributors;
create policy "knowledge_contributors_read" on public.knowledge_contributors for select to anon, authenticated using (true);
create policy "knowledge_contributors_insert_own" on public.knowledge_contributors for insert to authenticated
  with check (auth.uid() = user_id and verified = false);
create policy "knowledge_contributors_update_own" on public.knowledge_contributors for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "knowledge_items_read" on public.knowledge_items;
drop policy if exists "knowledge_items_insert_own" on public.knowledge_items;
drop policy if exists "knowledge_items_update_own" on public.knowledge_items;
drop policy if exists "knowledge_items_delete_own" on public.knowledge_items;
create policy "knowledge_items_read" on public.knowledge_items for select to anon, authenticated
  using (status = 'published' or auth.uid() = user_id);
create policy "knowledge_items_insert_own" on public.knowledge_items for insert to authenticated
  with check (auth.uid() = user_id and status = 'published' and like_count = 0 and view_count = 0
              and download_count = 0 and share_count = 0);
create policy "knowledge_items_update_own" on public.knowledge_items for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "knowledge_items_delete_own" on public.knowledge_items for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "knowledge_likes_read_own" on public.knowledge_likes;
drop policy if exists "knowledge_likes_insert_own" on public.knowledge_likes;
drop policy if exists "knowledge_likes_delete_own" on public.knowledge_likes;
create policy "knowledge_likes_read_own" on public.knowledge_likes for select to authenticated using (auth.uid() = user_id);
create policy "knowledge_likes_insert_own" on public.knowledge_likes for insert to authenticated with check (auth.uid() = user_id);
create policy "knowledge_likes_delete_own" on public.knowledge_likes for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "knowledge_reports_insert_own" on public.knowledge_reports;
create policy "knowledge_reports_insert_own" on public.knowledge_reports for insert to authenticated with check (auth.uid() = user_id);

-- Owners may edit their words, never the counters, the status or the verified badge.
revoke update on public.knowledge_items from anon, authenticated;
grant update (title, description, subject, kind, tags, external_url, thumb_path, updated_at) on public.knowledge_items to authenticated;
revoke update on public.knowledge_contributors from anon, authenticated;
grant update (display_name, headline, status, qualifier_year, city, avatar_path, updated_at) on public.knowledge_contributors to authenticated;

-- ---------------------------------------------------------------- counters
create or replace function public.knowledge_like_count_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.knowledge_items set like_count = like_count + 1 where id = new.item_id;
  elsif tg_op = 'DELETE' then
    update public.knowledge_items set like_count = greatest(0, like_count - 1) where id = old.item_id;
  end if;
  return null;
end $$;

drop trigger if exists knowledge_likes_count on public.knowledge_likes;
create trigger knowledge_likes_count after insert or delete on public.knowledge_likes
  for each row execute function public.knowledge_like_count_sync();

-- Views, downloads and shares: anyone may bump a published item by one.
create or replace function public.knowledge_bump(p_item uuid, p_kind text) returns void
language sql security definer set search_path = public as $$
  update public.knowledge_items
     set view_count = view_count + (case when p_kind = 'view' then 1 else 0 end),
         download_count = download_count + (case when p_kind = 'download' then 1 else 0 end),
         share_count = share_count + (case when p_kind = 'share' then 1 else 0 end)
   where id = p_item and status = 'published';
$$;
revoke all on function public.knowledge_bump(uuid, text) from public;
grant execute on function public.knowledge_bump(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------- storage: public bucket, own folder only
insert into storage.buckets (id, name, public, file_size_limit)
values ('ga-knowledge', 'ga-knowledge', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists "ga_knowledge_insert_own" on storage.objects;
drop policy if exists "ga_knowledge_update_own" on storage.objects;
drop policy if exists "ga_knowledge_delete_own" on storage.objects;
drop policy if exists "ga_knowledge_read_public" on storage.objects;
create policy "ga_knowledge_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'ga-knowledge' and split_part(name, '/', 1) = auth.uid()::text);
create policy "ga_knowledge_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'ga-knowledge' and split_part(name, '/', 1) = auth.uid()::text)
  with check (bucket_id = 'ga-knowledge' and split_part(name, '/', 1) = auth.uid()::text);
create policy "ga_knowledge_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'ga-knowledge' and split_part(name, '/', 1) = auth.uid()::text);
create policy "ga_knowledge_read_public" on storage.objects for select to public using (bucket_id = 'ga-knowledge');

-- ---------------------------------------------------------------- moderation (run by hand when needed)
-- Hide an item:            update public.knowledge_items set status = 'hidden' where id = '<item id>';
-- Verify a contributor:    update public.knowledge_contributors set verified = true where user_id = '<user id>';
-- See reports:             select r.*, i.title from public.knowledge_reports r join public.knowledge_items i on i.id = r.item_id order by r.created_at desc;
