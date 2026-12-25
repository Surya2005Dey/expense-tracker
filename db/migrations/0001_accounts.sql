-- Expense Tracker tables in Neon Postgres. Accounts live in Neon Auth's own
-- neon_auth schema; every row here belongs to one account and goes when the
-- account is deleted. Only the app's server reads or writes these tables.
-- Safe to run again.

create table if not exists public.expenses (
  user_id uuid not null references neon_auth."user" (id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  amount bigint not null check (amount > 0),
  category_id text not null check (length(category_id) between 1 and 64),
  date date not null,
  note text not null default '' check (length(note) <= 200),
  payment_method text not null check (payment_method in ('cash', 'card', 'upi', 'bank')),
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default date_trunc('milliseconds', clock_timestamp()),
  primary key (user_id, id)
);

create table if not exists public.categories (
  user_id uuid not null references neon_auth."user" (id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  name text not null check (length(name) between 1 and 60),
  icon text not null default '' check (length(icon) <= 16),
  budget bigint not null default 0 check (budget >= 0),
  fixed boolean not null default false,
  position bigint not null default 0,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default date_trunc('milliseconds', clock_timestamp()),
  primary key (user_id, id)
);

create table if not exists public.settings (
  user_id uuid not null references neon_auth."user" (id) on delete cascade,
  key text not null check (length(key) between 1 and 64),
  value text not null check (length(value) <= 1000),
  updated_at bigint not null,
  server_updated_at timestamptz not null default date_trunc('milliseconds', clock_timestamp()),
  primary key (user_id, key)
);

-- Sync asks "what changed for this account since then?"
create index if not exists expenses_changes on public.expenses (user_id, server_updated_at, id);
create index if not exists categories_changes on public.categories (user_id, server_updated_at, id);
create index if not exists settings_changes on public.settings (user_id, server_updated_at, key);

-- The newest change wins: an older copy uploaded by a device that was offline is ignored.
create or replace function public.keep_newest() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.server_updated_at := date_trunc('milliseconds', clock_timestamp());
  return new;
end;
$$;

drop trigger if exists keep_newest on public.expenses;
create trigger keep_newest before insert or update on public.expenses
  for each row execute function public.keep_newest();
drop trigger if exists keep_newest on public.categories;
create trigger keep_newest before insert or update on public.categories
  for each row execute function public.keep_newest();
drop trigger if exists keep_newest on public.settings;
create trigger keep_newest before insert or update on public.settings
  for each row execute function public.keep_newest();
