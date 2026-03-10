-- ============================================================
-- Avatar Shares Migration
-- Stores shareable avatar highlight clips and screenshots.
-- Run in Supabase SQL Editor.
-- ============================================================

-- ─── Table ────────────────────────────────────────────────────────────────

create table if not exists avatar_shares (
  id            text primary key,                            -- nanoid-style, ~12 hex chars
  user_id       text not null,                               -- Clerk user ID
  avatar_id     uuid references avatars(id) on delete set null,  -- optional (unsaved avatars can share)
  format        text not null check (format in ('webm', 'png')),
  media_url     text,                                        -- Supabase Storage public URL
  thumbnail_url text,                                        -- first-frame PNG (webm), or same as media_url (png)
  caption       text,
  published     boolean not null default true,
  created_at    timestamptz not null default now(),
  view_count    integer not null default 0
);

create index if not exists avatar_shares_user_id_idx on avatar_shares (user_id);
create index if not exists avatar_shares_created_at_idx on avatar_shares (created_at desc);

-- ─── Row Level Security ───────────────────────────────────────────────────

alter table avatar_shares enable row level security;

-- Anyone can read published shares (needed for the public /share/[id] page)
create policy "Public can read published shares"
  on avatar_shares
  for select
  using (published = true);

-- Authenticated users manage their own shares
create policy "Users manage own shares"
  on avatar_shares
  for all
  using (user_id = auth.uid()::text);

-- ─── Storage Bucket ───────────────────────────────────────────────────────
-- Create the bucket via Supabase Dashboard → Storage → New Bucket, or:

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatar-shares',
  'avatar-shares',
  true,          -- public bucket so media_url works without auth
  52428800,      -- 50 MB per file
  '{video/webm,image/png}'
)
on conflict (id) do nothing;

-- Allow authenticated users to upload to their own folder
create policy "Authenticated users can upload shares"
  on storage.objects
  for insert
  with check (
    bucket_id = 'avatar-shares'
    and auth.role() = 'authenticated'
  );

-- Public read access
create policy "Public can read avatar shares"
  on storage.objects
  for select
  using (bucket_id = 'avatar-shares');

-- Users can delete their own uploads
create policy "Users can delete own share files"
  on storage.objects
  for delete
  using (
    bucket_id = 'avatar-shares'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ─── RPC: atomic view count increment ─────────────────────────────────────

create or replace function increment_share_views(share_id text)
returns void
language sql
security definer
as $$
  update avatar_shares
  set view_count = view_count + 1
  where id = share_id and published = true;
$$;
