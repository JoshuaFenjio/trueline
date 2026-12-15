-- =============================================================================
-- Accounts: saved salary, follows, weekly alert digest. Apply in the Supabase
-- SQL editor. Safe to re-run.
--
-- Sign-in is Supabase Auth (email magic link, no passwords). Every table here
-- is keyed to auth.users and deleted with the account (on delete cascade).
-- Row-level security: a signed-in user can read and write ONLY their own rows.
-- Nothing here is ever read into a public figure or count; the weekly digest
-- job reads it with the service key.
-- =============================================================================

-- My salary: one private row per user. Never feeds any statistic.
create table if not exists my_salaries (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    role_family text not null,
    level       text,
    country     text,
    city        text,
    base_eur    integer not null check (base_eur between 1000 and 2000000),
    updated_at  timestamptz not null default now()
);

-- Follows: a company, a role, or a role in a city.
create table if not exists follows (
    id          bigint generated always as identity primary key,
    user_id     uuid not null references auth.users (id) on delete cascade,
    kind        text not null check (kind in ('company', 'role', 'role_city')),
    company     text,          -- company name   (kind = company)
    role_family text,          -- role family    (kind = role | role_city)
    city        text,          -- city           (kind = role_city)
    -- digest bookkeeping: the median we last told them about
    last_median integer,
    created_at  timestamptz not null default now(),
    unique nulls not distinct (user_id, kind, company, role_family, city)
);
create index if not exists follows_user_idx on follows (user_id);

-- Alert preferences: double opt-in for the weekly digest.
create table if not exists alert_prefs (
    user_id           uuid primary key references auth.users (id) on delete cascade,
    email             text not null,
    confirm_token     uuid not null default gen_random_uuid(),
    confirmed_at      timestamptz,             -- null until they click the confirm link
    unsubscribe_token uuid not null default gen_random_uuid(),
    unsubscribed_at   timestamptz,
    last_digest_at    timestamptz,             -- the weekly job is idempotent on this
    created_at        timestamptz not null default now()
);
create index if not exists alert_prefs_confirm_idx on alert_prefs (confirm_token);
create index if not exists alert_prefs_unsub_idx on alert_prefs (unsubscribe_token);

alter table my_salaries enable row level security;
alter table follows     enable row level security;
alter table alert_prefs enable row level security;

drop policy if exists own_my_salary on my_salaries;
create policy own_my_salary on my_salaries
    for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists own_follows on follows;
create policy own_follows on follows
    for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Users may read their own prefs and create/update them, but the tokens and
-- timestamps are only ever changed by the server (service key).
drop policy if exists own_alert_prefs_read on alert_prefs;
create policy own_alert_prefs_read on alert_prefs
    for select to authenticated using (auth.uid() = user_id);

-- No anon access to any of these tables.
revoke all on my_salaries, follows, alert_prefs from anon;
