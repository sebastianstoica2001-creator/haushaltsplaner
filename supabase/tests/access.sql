\set ON_ERROR_STOP on
create function public.expect_error(q text, want text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'NO ERROR: %', q;
exception when others then
  if sqlerrm like 'NO ERROR%' or sqlerrm not like '%' || want || '%' then raise exception 'wanted %, got % (%)', want, sqlerrm, q; end if;
end $$;
create function public.expect_count(q text, want int) returns void language plpgsql as $$
declare n int; begin execute 'select count(*) from (' || q || ') t' into n;
  if n <> want then raise exception 'wanted % rows, got %: %', want, n, q; end if; end $$;
grant execute on function public.expect_error(text,text), public.expect_count(text,int) to anon, authenticated;
create temp table v(k text primary key, val text); grant all on v to authenticated;

set role authenticated;
-- A creates a household and invites B
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into v select 'ha', create_household('A', 'Anna');
select expect_error($$select create_household('A2','Anna')$$, 'already_member');
insert into v select 'code', create_invite();
insert into v select 'food', id::text from categories where name = 'Lebensmittel';
insert into expenses(household_id, category_id, amount, date, created_by)
  select (select val from v where k='ha')::uuid, (select val from v where k='food')::uuid, 500, '2026-02-01', '00000000-0000-0000-0000-00000000000c';
select expect_count($$select 1 from expenses where created_by = '00000000-0000-0000-0000-00000000000a'$$, 1);

-- C has another household: sees and changes nothing of A
set test.uid = '00000000-0000-0000-0000-00000000000c';
select expect_error($$select create_invite()$$, 'no_household');
select expect_count('select 1 from expenses', 0);
insert into v select 'hc', create_household('C', 'Chris');
select expect_count('select 1 from households', 1);
select expect_count('select 1 from members', 1);
select expect_count('select 1 from expenses', 0);
select expect_count('select 1 from categories', 9);
update expenses set amount = 1; delete from expenses;
select expect_error(format($$insert into expenses(household_id,category_id,amount,date) values (%L,%L,1,'2026-01-01')$$, (select val from v where k='ha'), (select val from v where k='food')), 'row-level security');
select expect_error(format($$insert into expenses(household_id,category_id,amount,date) values (%L,%L,1,'2026-01-01')$$, (select val from v where k='hc'), (select val from v where k='food')), 'foreign key');
select expect_error(format($$update members set household_id = %L$$, (select val from v where k='ha')), 'permission denied');
select expect_error(format($$update categories set household_id = %L$$, (select val from v where k='ha')), 'household_locked');
select expect_error('select * from invites', 'permission denied');
select expect_error(format($$insert into members values (auth.uid(), %L, 'x')$$, (select val from v where k='ha')), 'permission denied');

-- B joins; the code works once
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect_error($$select join_household('WRONG','Ben')$$, 'invalid_code');
select join_household(lower((select val from v where k='code')) || ' ', 'Ben');
select expect_count('select 1 from members', 2);
select expect_count('select 1 from expenses where amount = 500', 1);
-- B edits A's entry (upsert, as the app does); the author stays A
insert into expenses(id, household_id, category_id, amount, date, created_by)
  select id, household_id, category_id, 700, date, created_by from expenses
  on conflict (id) do update set amount = excluded.amount, created_by = excluded.created_by;
select expect_count($$select 1 from expenses where amount = 700 and created_by = '00000000-0000-0000-0000-00000000000a'$$, 1);

-- closing a month
insert into goals(id,household_id,name,target,target_date,saved,monthly) values ('00000000-0000-0000-0000-0000000000f1',(select val from v where k='ha')::uuid,'Urlaub',100000,'2027-01-01',1000,500);
insert into debts(id,household_id,name,balance,rate_bp,monthly) values ('00000000-0000-0000-0000-0000000000f2',(select val from v where k='ha')::uuid,'Kredit',9000,0,1000);
insert into v select 'p1', start_period(null, null, '2026-01-28', 300000);
select expect_error($$select start_period(null, null, '2026-02-28', 1)$$, 'period_changed');
select expect_error(format($$select start_period(%L, '{}', '2026-01-28', 1)$$, (select val from v where k='p1')), 'start_too_early');
select start_period((select val from v where k='p1')::uuid, '{"fixed":[],"budgets":{},"goals":[{"id":"00000000-0000-0000-0000-0000000000f1","amount":500}],"debts":[{"id":"00000000-0000-0000-0000-0000000000f2","amount":1000,"new_balance":8000}]}', '2026-02-28', 310000);
select expect_error(format($$select start_period(%L, '{}', '2026-03-28', 1)$$, (select val from v where k='p1')), 'period_changed');
select expect_count('select 1 from goals where saved = 1500', 1);
select expect_count('select 1 from debts where balance = 8000', 1);
select expect_count('select 1 from periods where plan is not null', 1);
select expect_count('select 1 from incomes', 2);
select expect_error($$update periods set plan = '{}'$$, 'permission denied');

-- used and expired codes fail
insert into v select 'code2', create_invite();
reset role;
update invites set expires_at = now() - interval '1 minute';
insert into auth.users values ('00000000-0000-0000-0000-00000000000d');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000d';
select expect_error(format($$select join_household(%L,'D')$$, (select val from v where k='code')), 'invalid_code');
select expect_error(format($$select join_household(%L,'D')$$, (select val from v where k='code2')), 'invalid_code');

-- signed-out visitors get nothing
set role anon; set test.uid = '';
select expect_error('select * from expenses', 'permission denied');
select expect_error($$select create_household('x','x')$$, 'permission denied');
reset role;
-- deleting a login keeps the shared spending
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select expect_count('select 1 from expenses where created_by is null and amount = 700', 1);
\echo ALL DATABASE TESTS PASSED
