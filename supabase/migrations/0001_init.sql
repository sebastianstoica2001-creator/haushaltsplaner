-- Haushaltsplaner: Tabellen, Zugriffsregeln und Funktionen.
-- Einmal komplett im Supabase SQL Editor ausführen. Beträge sind ganze Cent.
begin;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  payday_from int not null default 28 check (payday_from between 1 and 31),
  payday_to int not null default 30 check (payday_to between 1 and 31),
  check (payday_from <= payday_to)
);
-- Eine Person gehört zu genau einem Haushalt.
create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 40)
);
create index on public.members(household_id);
create table public.invites (
  code text primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  expires_at timestamptz not null
);
create table public.periods (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  start_date date not null,
  plan jsonb,
  unique (household_id, start_date),
  unique (household_id, id)
);
create table public.incomes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  period_id uuid not null,
  label text not null check (length(label) between 1 and 60),
  amount bigint not null check (amount between 0 and 10000000000),
  is_salary boolean not null default false,
  foreign key (household_id, period_id) references public.periods(household_id, id) on delete cascade
);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  icon text not null default '' check (length(icon) <= 16),
  budget bigint check (budget between 1 and 10000000000),
  archived boolean not null default false,
  sort int not null default 0,
  unique (household_id, id)
);
create table public.fixed_costs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  amount bigint not null check (amount between 1 and 10000000000),
  interval text not null check (interval in ('monthly', 'quarterly', 'yearly'))
);
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  category_id uuid not null,
  amount bigint not null check (amount between 1 and 10000000000),
  date date not null,
  note text not null default '' check (length(note) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  foreign key (household_id, category_id) references public.categories(household_id, id)
);
create index on public.expenses(household_id, date, id);
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  target bigint not null check (target between 1 and 10000000000),
  target_date date not null,
  saved bigint not null default 0 check (saved between 0 and 10000000000),
  monthly bigint not null default 0 check (monthly between 0 and 10000000000)
);
create table public.debts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  balance bigint not null check (balance between 0 and 10000000000),
  rate_bp int not null default 0 check (rate_bp between 0 and 10000),
  monthly bigint not null check (monthly between 0 and 10000000000)
);

-- Haushalt der angemeldeten Person. SECURITY DEFINER, damit die Regel auf members sich nicht selbst aufruft.
create function public.my_household() returns uuid
language sql stable security definer set search_path = '' as
$$ select household_id from public.members where user_id = auth.uid() $$;

-- Eigentümer und Haushalt eines Eintrags lassen sich nachträglich nicht ändern.
create function public.keep_household() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.household_id is distinct from old.household_id then raise exception 'household_locked'; end if;
  return new;
end $$;
-- created_by darf nur beim Löschen des Benutzers (auf null) wechseln.
create function public.stamp_expense() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid();
  elsif new.created_by is not null then new.created_by := old.created_by; end if;
  return new;
end $$;
create trigger stamp before insert or update on public.expenses for each row execute function public.stamp_expense();

-- Zugriffsregeln: nur Mitglieder des Haushalts sehen und ändern Daten.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated;
do $$
declare t text;
begin
  foreach t in array array['households','members','invites','periods','incomes','categories','fixed_costs','expenses','goals','debts'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['incomes','categories','fixed_costs','expenses','goals','debts'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy household_all on public.%I for all to authenticated
      using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()))', t);
    execute format('create trigger keep_household before update on public.%I for each row execute function public.keep_household()', t);
  end loop;
end $$;
grant select, update (name, payday_from, payday_to) on public.households to authenticated;
create policy own_select on public.households for select to authenticated using (id = (select public.my_household()));
create policy own_update on public.households for update to authenticated
  using (id = (select public.my_household())) with check (id = (select public.my_household()));
grant select, update (display_name) on public.members to authenticated;
create policy own_select on public.members for select to authenticated using (household_id = (select public.my_household()));
create policy own_update on public.members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Monate entstehen nur über start_period; nur das Startdatum ist korrigierbar.
grant select, update (start_date) on public.periods to authenticated;
create policy own_select on public.periods for select to authenticated using (household_id = (select public.my_household()));
create policy own_update on public.periods for update to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
-- invites: kein direkter Zugriff, nur über die Funktionen unten.

create function public.create_household(p_name text, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if public.my_household() is not null then raise exception 'already_member'; end if;
  insert into public.households(name) values (p_name) returning id into h;
  insert into public.members values (auth.uid(), h, p_display_name);
  insert into public.categories(household_id, name, icon, sort) values
    (h,'Lebensmittel','🛒',1),(h,'Restaurant','🍽️',2),(h,'Auto & Tanken','⛽',3),(h,'Haushalt','🧽',4),
    (h,'Kleidung','👕',5),(h,'Gesundheit','💊',6),(h,'Freizeit','🎉',7),(h,'Geschenke','🎁',8),(h,'Sonstiges','📦',9);
  return h;
end $$;

create function public.create_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare h uuid := public.my_household(); c text;
begin
  if h is null then raise exception 'no_household'; end if;
  delete from public.invites where household_id = h or expires_at < now();
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.invites values (c, h, now() + interval '24 hours');
  return c;
end $$;

create function public.join_household(p_code text, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if public.my_household() is not null then raise exception 'already_member'; end if;
  delete from public.invites where code = upper(regexp_replace(p_code, '\s', '', 'g')) and expires_at > now() returning household_id into h;
  if h is null then raise exception 'invalid_code'; end if;
  insert into public.members values (auth.uid(), h, p_display_name);
  return h;
end $$;

-- Schließt den laufenden Monat ab (Plan einfrieren, Sparziele und Schulden fortschreiben) und beginnt den neuen.
-- p_current verhindert, dass zwei Handys denselben Monat doppelt abschließen.
create function public.start_period(p_current uuid, p_plan jsonb, p_start date, p_salary bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h uuid := public.my_household(); cur public.periods; n uuid;
begin
  if h is null then raise exception 'no_household'; end if;
  perform 1 from public.households where id = h for update;
  select * into cur from public.periods where household_id = h order by start_date desc limit 1;
  if cur.id is distinct from p_current then raise exception 'period_changed'; end if;
  if cur.id is not null then
    if p_start <= cur.start_date then raise exception 'start_too_early'; end if;
    if p_plan is null then raise exception 'plan_missing'; end if;
    update public.periods set plan = p_plan where id = cur.id;
    update public.goals g set saved = g.saved + (x->>'amount')::bigint
      from jsonb_array_elements(p_plan->'goals') x where g.id = (x->>'id')::uuid and g.household_id = h;
    update public.debts d set balance = (x->>'new_balance')::bigint
      from jsonb_array_elements(p_plan->'debts') x where d.id = (x->>'id')::uuid and d.household_id = h;
  end if;
  insert into public.periods(household_id, start_date) values (h, p_start) returning id into n;
  insert into public.incomes(household_id, period_id, label, amount, is_salary) values (h, n, 'Gehalt', p_salary, true);
  return n;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_household(), public.create_household(text, text), public.create_invite(),
  public.join_household(text, text), public.start_period(uuid, jsonb, date, bigint) to authenticated;

-- Live-Abgleich zwischen den Handys
alter publication supabase_realtime add table public.households, public.members, public.periods, public.incomes,
  public.categories, public.fixed_costs, public.expenses, public.goals, public.debts;
commit;
