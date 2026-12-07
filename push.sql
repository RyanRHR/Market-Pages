create table if not exists push_subs(endpoint text primary key, user_id uuid not null default auth.uid(), sub jsonb not null);
alter table push_subs enable row level security;
drop policy if exists ps_own on push_subs;
create policy ps_own on push_subs for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select, insert, update, delete on push_subs to authenticated;
notify pgrst, 'reload schema';
