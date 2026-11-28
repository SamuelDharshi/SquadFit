-- Soulbound 4-week streak badge. Written only by the server.
create table badges (
  user_id uuid primary key references profiles (id) on delete cascade,
  wallet text not null unique,
  mint text not null,
  tx_signature text not null,
  created_at timestamptz not null default now()
);
alter table badges enable row level security;
create policy own_badge on badges for select to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on badges to authenticated, service_role;
