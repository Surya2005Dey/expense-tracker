-- Expense Tracker: a private copy of your data per account, for syncing devices.
-- Run this once in your Supabase project (SQL Editor, paste, Run).

create table if not exists public.et_expenses (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  amount bigint not null check (amount > 0),
  category_id text not null check (length(category_id) between 1 and 64),
  date date not null,
  note text not null default '' check (length(note) <= 200),
  payment_method text not null check (payment_method in ('cash', 'card', 'upi', 'bank')),
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.et_categories (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  name text not null check (length(name) between 1 and 60),
  icon text not null default '' check (length(icon) <= 16),
  budget bigint not null default 0 check (budget >= 0),
  fixed boolean not null default false,
  position bigint not null default 0,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.et_settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (length(key) between 1 and 64),
  value text not null check (length(value) <= 1000),
  updated_at bigint not null,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);

create index if not exists et_expenses_changes on public.et_expenses (user_id, server_updated_at);
create index if not exists et_categories_changes on public.et_categories (user_id, server_updated_at);
create index if not exists et_settings_changes on public.et_settings (user_id, server_updated_at);

-- The newest change wins: an older copy uploaded by a device that was offline is ignored.
create or replace function public.et_keep_newest() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists et_keep_newest on public.et_expenses;
create trigger et_keep_newest before insert or update on public.et_expenses
  for each row execute function public.et_keep_newest();
drop trigger if exists et_keep_newest on public.et_categories;
create trigger et_keep_newest before insert or update on public.et_categories
  for each row execute function public.et_keep_newest();
drop trigger if exists et_keep_newest on public.et_settings;
create trigger et_keep_newest before insert or update on public.et_settings
  for each row execute function public.et_keep_newest();

-- Row level security: everyone only ever sees and changes their own rows.
alter table public.et_expenses enable row level security;
alter table public.et_categories enable row level security;
alter table public.et_settings enable row level security;

drop policy if exists "Own rows" on public.et_expenses;
create policy "Own rows" on public.et_expenses for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Own rows" on public.et_categories;
create policy "Own rows" on public.et_categories for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Own rows" on public.et_settings;
create policy "Own rows" on public.et_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Signed-out visitors get nothing. Deletes are not needed: removed rows are only marked.
revoke all on public.et_expenses, public.et_categories, public.et_settings from anon, authenticated;
grant select, insert, update on public.et_expenses, public.et_categories, public.et_settings to authenticated;
