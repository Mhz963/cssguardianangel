-- More notifications: new blogs, social media posts and announcements sent by the team, and a longer "All notifications" list.
-- Run after 20261207_notifications.sql and 20261208_suggestions.sql.

alter table public.notifications drop constraint if exists notifications_kind;
alter table public.notifications add constraint notifications_kind
  check (kind in ('knowledge_new', 'youtube_new', 'blog_new', 'social_post', 'milestone', 'announcement', 'suggestion'));

-- ---------------------------------------------------------------- who sees what (adds blog_new and social_post)
create or replace function public.notification_visible_to(n public.notifications, p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when n.user_id is not null then
      n.user_id = p_uid and (n.kind <> 'milestone' or coalesce((select p.milestones from notification_prefs p where p.user_id = p_uid), true))
    when n.kind in ('announcement', 'social_post') then true
    when n.kind = 'blog_new' then n.actor_id is distinct from p_uid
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

-- ---------------------------------------------------------------- longer list for the "All notifications" page
create or replace function public.notification_feed(p_limit integer default 30)
returns table (id uuid, kind text, title text, body text, url text, image text, created_at timestamptz, unread boolean)
language sql stable security definer set search_path = public as $$
  select n.id, n.kind, n.title, n.body, n.url, n.image, n.created_at,
         n.created_at > coalesce((select p.last_seen_at from notification_prefs p where p.user_id = auth.uid()),
                                 now() - interval '3 days') as unread
    from notifications n
   where auth.uid() is not null
     and n.created_at > now() - interval '180 days'
     and (n.user_id = auth.uid() or n.user_id is null)
     and public.notification_visible_to(n, auth.uid())
   order by n.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 200);
$$;
revoke all on function public.notification_feed(integer) from public, anon;
grant execute on function public.notification_feed(integer) to authenticated;

-- ---------------------------------------------------------------- new blog posts
create or replace function public.user_blogs_notify_new() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (kind, actor_id, title, body, url, dedupe_key)
  values ('blog_new', new.owner_user_id,
          left('New blog: ' || new.title, 200),
          left(coalesce(nullif(trim(new.excerpt), ''), 'By ' || coalesce(nullif(trim(new.author_name), ''), 'a Guardian Jawan') || ' on Guardian Blogs.'), 600),
          '/blogs/' || new.slug, 'blog:' || new.id)
  on conflict (dedupe_key) do nothing;
  return null;
end $$;

drop trigger if exists user_blogs_notify on public.user_blogs;
create trigger user_blogs_notify after insert on public.user_blogs
  for each row execute function public.user_blogs_notify_new();

-- ---------------------------------------------------------------- team: send a notification to everyone
-- Used by the admin dashboard for social media posts, blogs written into the site and general announcements.
create or replace function public.notification_broadcast(p_kind text, p_title text, p_body text, p_url text, p_image text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
begin
  if not suggestion_is_admin() then raise exception 'Only the Guardian Angel team can send notifications.'; end if;
  if p_kind not in ('social_post', 'blog_new', 'youtube_new', 'announcement') then raise exception 'Unknown notification type.'; end if;
  if char_length(trim(coalesce(p_title, ''))) < 3 then raise exception 'Write a title for the notification.'; end if;
  insert into notifications (kind, title, body, url, image)
  values (p_kind, left(trim(p_title), 200), left(trim(coalesce(p_body, '')), 600),
          coalesce(nullif(trim(coalesce(p_url, '')), ''), '/'), nullif(trim(coalesce(p_image, '')), ''))
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.notification_broadcast(text, text, text, text, text) from public, anon;
grant execute on function public.notification_broadcast(text, text, text, text, text) to authenticated;
