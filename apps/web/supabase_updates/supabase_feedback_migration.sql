-- ─────────────────────────────────────────────────────────────────────────────
-- feedback table — stores in-app beta feedback submissions
-- Run this in the Supabase SQL editor.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,             -- Clerk user ID
  category    text not null              -- 'bug' | 'feature' | 'design' | 'general'
                check (category in ('bug', 'feature', 'design', 'general')),
  rating      smallint                   -- 1–5, optional
                check (rating >= 1 and rating <= 5),
  message     text not null,
  page        text,                      -- pathname where submitted, e.g. '/editor'
  created_at  timestamptz not null default now()
);

-- Indexes
create index if not exists feedback_user_id_idx    on public.feedback (user_id);
create index if not exists feedback_category_idx   on public.feedback (category);
create index if not exists feedback_created_at_idx on public.feedback (created_at desc);

-- RLS: only the service role (admin) can read; any authenticated user can insert their own row
alter table public.feedback enable row level security;

-- Allow authenticated users to insert their own feedback
create policy "Users can insert feedback"
  on public.feedback for insert
  with check (true);    -- user_id enforcement is done in the API route (we set it server-side)

-- No SELECT policy for users — reads go through admin service role client only
