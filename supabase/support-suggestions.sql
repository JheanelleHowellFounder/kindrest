-- What support she was shown, and what she did with it.
--
-- Three things depend on this record, and none of them work without it:
--   · once a day      — she is not shown a second support today
--   · 14-day repeat   — the same support does not come back within a fortnight
--   · dismissed       — a support she turned down never returns
--
-- `support_id` is the Airtable record id, text, deliberately not a foreign key.
-- The library lives in Airtable and the founder edits it; a row there can be
-- renamed, retired or deleted, and none of that should break her history or
-- fail a write here.
--
-- Nothing is written when the decision runs. A row appears only when the card
-- is actually on her screen, so "shown" means shown.

create table if not exists support_suggestions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  support_id  text not null,
  signal      text not null,
  action      text not null check (action in ('shown', 'opened', 'dismissed')),
  created_at  timestamptz not null default now()
);

-- The decision reads by user and recency on every care kit, so this is the
-- index that keeps it cheap.
create index if not exists support_suggestions_user_idx
  on support_suggestions (user_id, created_at desc);

-- And by support, for "has she ever dismissed this one".
create index if not exists support_suggestions_user_support_idx
  on support_suggestions (user_id, support_id);

alter table support_suggestions enable row level security;

-- She can read her own history. That is all.
drop policy if exists "own suggestions" on support_suggestions;
create policy "own suggestions"
  on support_suggestions for select
  using (auth.uid() = user_id);

-- Deliberately no insert, update or delete policy.
--
-- Only the server writes, through the service role key, which bypasses RLS.
-- That is what makes the once-a-day and dismissed rules trustworthy: they
-- cannot be defeated by replaying a request from the phone.
