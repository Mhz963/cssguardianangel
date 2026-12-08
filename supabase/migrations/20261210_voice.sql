-- Voice recordings: sticky notes, suggestions and interview practice.
-- Files go in the private bucket "voice-notes" under <user id>/<area>/<file>. Only the owner can play them,
-- and the Guardian Angel team can also play recordings attached to suggestions.
-- Run after 20261208_suggestions.sql.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-notes', 'voice-notes', false, 10485760, array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/aac', 'audio/x-m4a'];

drop policy if exists "voice_notes_insert_own" on storage.objects;
drop policy if exists "voice_notes_read" on storage.objects;
drop policy if exists "voice_notes_delete" on storage.objects;
create policy "voice_notes_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice-notes' and split_part(name, '/', 1) = auth.uid()::text
              and split_part(name, '/', 2) in ('notes', 'suggestions', 'interview'));
create policy "voice_notes_read" on storage.objects for select to authenticated
  using (bucket_id = 'voice-notes' and (split_part(name, '/', 1) = auth.uid()::text
         or (split_part(name, '/', 2) = 'suggestions' and public.suggestion_is_admin())));
create policy "voice_notes_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'voice-notes' and (split_part(name, '/', 1) = auth.uid()::text
         or (split_part(name, '/', 2) = 'suggestions' and public.suggestion_is_admin())));

-- ---------------------------------------------------------------- suggestions: an optional voice note
alter table public.suggestions add column if not exists audio_path text;
alter table public.suggestions add column if not exists audio_seconds integer;

-- The author attaches the recording right after sending the suggestion.
create or replace function public.suggestion_attach_audio(p_id uuid, p_path text, p_seconds integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_path is null or split_part(p_path, '/', 1) <> auth.uid()::text or split_part(p_path, '/', 2) <> 'suggestions' then
    raise exception 'This recording cannot be attached.';
  end if;
  update suggestions set audio_path = p_path, audio_seconds = least(greatest(coalesce(p_seconds, 0), 0), 600)
  where id = p_id and user_id = auth.uid();
  if not found then raise exception 'Suggestion not found.'; end if;
end $$;
revoke all on function public.suggestion_attach_audio(uuid, text, integer) from public, anon;
grant execute on function public.suggestion_attach_audio(uuid, text, integer) to authenticated;

-- The board now says whether there is a voice note; the file path only goes to the author and the team.
drop function if exists public.suggestion_board(integer);
create function public.suggestion_board(p_limit integer default 200)
returns table (
  id uuid, author_name text, category text, title text, details text, is_public boolean, hidden boolean,
  status text, team_reply text, votes integer, created_at timestamptz, updated_at timestamptz, mine boolean, voted boolean,
  has_audio boolean, audio_path text, audio_seconds integer
)
language sql stable security definer set search_path = public as $$
  select s.id, s.author_name, s.category, s.title, s.details, s.is_public, s.hidden,
         s.status, s.team_reply, s.votes, s.created_at, s.updated_at,
         s.user_id = auth.uid() as mine,
         exists (select 1 from suggestion_votes v where v.suggestion_id = s.id and v.user_id = auth.uid()) as voted,
         s.audio_path is not null as has_audio,
         case when s.user_id = auth.uid() or suggestion_is_admin() then s.audio_path end as audio_path,
         s.audio_seconds
  from suggestions s
  where (s.is_public and not s.hidden) or s.user_id = auth.uid() or suggestion_is_admin()
  order by s.votes desc, s.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
grant execute on function public.suggestion_board(integer) to anon, authenticated;

-- ---------------------------------------------------------------- interview practice
create table if not exists public.interview_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question_id text not null,
  question text not null,
  category text not null default '',
  audio_path text not null,
  seconds integer not null default 0,
  rating smallint,
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint interview_attempts_rating check (rating is null or rating between 1 and 5),
  constraint interview_attempts_note_len check (char_length(note) <= 1000),
  constraint interview_attempts_path check (split_part(audio_path, '/', 1) = user_id::text and split_part(audio_path, '/', 2) = 'interview')
);
create index if not exists interview_attempts_user_idx on public.interview_attempts (user_id, created_at desc);

alter table public.interview_attempts enable row level security;
drop policy if exists "interview_attempts_own" on public.interview_attempts;
create policy "interview_attempts_own" on public.interview_attempts for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.interview_attempts to authenticated;
