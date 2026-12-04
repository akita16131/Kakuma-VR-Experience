-- Row-level security tests for supabase/schema.sql. Run with supabase/test/run.sh.
-- Each block acts as one user (role authenticated + JWT subject) and must succeed or fail as stated.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset footer off
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', u::text, true);
end $$;
create or replace function pg_temp.expect_fail(sql text, what text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'ok (refused): %', what;
    return;
  end;
  raise exception 'SHOULD HAVE FAILED: %', what;
end $$;

-- users: an instructor (email), a second instructor, two learners (anonymous)
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'teacher@example.org'), ('00000000-0000-0000-0000-00000000000b', 'other@example.org');
insert into auth.users (id, is_anonymous, raw_user_meta_data) values ('00000000-0000-0000-0000-000000000001', true, '{"display_name":"Amani"}'), ('00000000-0000-0000-0000-000000000002', true, '{}');
do $$ begin
  assert (select role from profiles where id = '00000000-0000-0000-0000-00000000000a') = 'instructor_pending', 'email sign-up should be pending';
  assert (select role from profiles where id = '00000000-0000-0000-0000-000000000001') = 'learner', 'anonymous sign-up should be learner';
  raise notice 'ok: profiles created by trigger with the right roles';
end $$;

-- a pending instructor cannot create a class
begin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_fail($$insert into classes (name, programme_id) values ('Welding A', 'wel-4')$$, 'pending instructor creates a class');
rollback;

-- the owner approves both instructors (as in the SQL editor)
update profiles set role = 'instructor' where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');

-- approved instructor creates a class with a fixed code for the test
begin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into classes (id, name, programme_id, join_code) values ('11111111-1111-1111-1111-111111111111', 'Welding A', 'wel-4', 'KAK123');
select pg_temp.expect_fail($$update profiles set role = 'learner' where id = auth.uid()$$, 'instructor changes own role');
commit;

-- learner 1 joins; learner 2 does not
begin;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ declare r record; begin
  select * into r from join_class('kak123', 'Amani');
  assert r.class_name = 'Welding A', 'join by code (case-insensitive)';
  assert r.instructor_id = '00000000-0000-0000-0000-00000000000a', 'join returns the instructor id';
  raise notice 'ok: learner joined %', r.class_name;
end $$;
select pg_temp.expect_fail($$select * from join_class('NOPE00', 'Amani')$$, 'join with a wrong code');
select pg_temp.expect_fail($$update profiles set role = 'instructor' where id = auth.uid()$$, 'learner makes themself instructor');
select pg_temp.expect_fail($$insert into classes (name) values ('mine')$$, 'learner creates a class');
insert into learning_records (id, kind, ref, unit_id, score, max, best, at, updated_at) values ('x|quiz|smaw-4', 'quiz', 'smaw-4', 'smaw-4', 20, 25, 80, 1, 1);
insert into logbook (id, unit_id, practical_id, note, photos, created_at, updated_at) values ('e1', 'smaw-4', 'real-fillet', 'my fillet', '["data:image/jpeg;base64,AA"]', 1, 1);
select pg_temp.expect_fail($$insert into logbook (id, unit_id, practical_id, status, created_at, updated_at) values ('e2', 'smaw-4', 'real-fillet', 'signed', 1, 1)$$, 'learner submits evidence as already signed');
select pg_temp.expect_fail($$insert into learning_records (user_id, id, kind, ref, at, updated_at) values ('00000000-0000-0000-0000-000000000002', 'y', 'lesson', 'r', 1, 1)$$, 'learner writes a record for someone else');
insert into messages (class_id, to_user, body) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'Question about the fillet');
select pg_temp.expect_fail($$insert into messages (class_id, to_user, body) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000002', 'hi')$$, 'learner messages another learner');
select pg_temp.expect_fail($$insert into messages (class_id, body) values ('11111111-1111-1111-1111-111111111111', 'to all')$$, 'learner posts to the whole class');
select pg_temp.expect_fail($$insert into assignments (class_id, kind, ref) values ('11111111-1111-1111-1111-111111111111', 'unit', 'smaw-4')$$, 'learner sets an assignment');
commit;

-- learner 2 sees nothing of learner 1 or the class
begin;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select count(*) from learning_records) = 0, 'learner 2 reads learner 1 records';
  assert (select count(*) from logbook) = 0, 'learner 2 reads learner 1 evidence';
  assert (select count(*) from classes) = 0, 'learner 2 sees the class';
  assert (select count(*) from messages) = 0, 'learner 2 reads messages';
  assert (select count(*) from profiles) = 1, 'learner 2 sees other profiles';
  raise notice 'ok: another learner sees nothing';
end $$;
select pg_temp.expect_fail($$select review_logbook('00000000-0000-0000-0000-000000000001', 'e1', 'signed', 'x', 'x')$$, 'learner signs off evidence');
commit;

-- the class instructor sees learner 1, assigns, announces, signs off
begin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from learning_records) = 1, 'instructor reads learner records';
  assert (select count(*) from logbook) = 1, 'instructor reads evidence';
  assert (select count(*) from class_members) = 1, 'instructor sees members';
  assert (select display_name from profiles where id = '00000000-0000-0000-0000-000000000001') = 'Amani', 'instructor sees learner name';
  assert (select count(*) from messages) = 1, 'instructor reads the question';
  raise notice 'ok: instructor sees the class';
end $$;
insert into assignments (class_id, kind, ref, note) values ('11111111-1111-1111-1111-111111111111', 'unit', 'smaw-4', 'Finish by Friday');
insert into messages (class_id, body) values ('11111111-1111-1111-1111-111111111111', 'Workshop open on Saturday');
select review_logbook('00000000-0000-0000-0000-000000000001', 'e1', 'signed', 'Good leg length', 'J. Teacher');
update logbook set note = 'changed by teacher';
do $$ begin
  assert (select note from logbook where id = 'e1') = 'my fillet', 'instructor must not edit evidence directly';
  raise notice 'ok (no effect): instructor edits evidence directly';
end $$;
commit;

-- learner 1 sees the sign-off, the assignment and the announcement, and cannot edit signed evidence
begin;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert (select status from logbook where id = 'e1') = 'signed', 'learner sees sign-off';
  assert (select signed_by from logbook where id = 'e1') = 'J. Teacher', 'signer name';
  assert (select count(*) from assignments) = 1, 'learner reads assignment';
  assert (select count(*) from messages) = 2, 'learner reads own question and the announcement';
  raise notice 'ok: learner sees feedback';
end $$;
update logbook set note = 'tampered' where id = 'e1';
do $$ begin
  assert (select note from logbook where id = 'e1') = 'my fillet', 'signed evidence must not change';
  raise notice 'ok (no effect): learner edits signed evidence';
end $$;
commit;

-- another instructor sees nothing and cannot sign
begin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from learning_records) = 0, 'other instructor reads records';
  assert (select count(*) from logbook) = 0, 'other instructor reads evidence';
  assert (select count(*) from classes) = 0, 'other instructor sees the class';
  raise notice 'ok: another instructor sees nothing';
end $$;
select pg_temp.expect_fail($$select review_logbook('00000000-0000-0000-0000-000000000001', 'e1', 'returned', 'x', 'x')$$, 'other instructor reviews evidence');
commit;

-- the owner: approves and refuses instructors; nobody else can
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f0', 'owner@example.org'), ('00000000-0000-0000-0000-0000000000c0', 'new@example.org');
update profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000000f0';   -- as in the SQL editor
begin;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c0');
select pg_temp.expect_fail($$select * from instructor_accounts()$$, 'pending instructor lists accounts');
select pg_temp.expect_fail($$select set_instructor(auth.uid(), true)$$, 'pending instructor approves themself');
commit;
begin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_fail($$select set_instructor('00000000-0000-0000-0000-0000000000c0', true)$$, 'instructor approves someone');
commit;
begin;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.expect_fail($$select * from instructor_accounts()$$, 'learner lists accounts');
commit;
begin;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f0');
do $$ begin
  assert (select count(*) from instructor_accounts()) = 3, 'owner sees the 3 instructor accounts';
  assert (select role from instructor_accounts() limit 1) = 'instructor_pending', 'pending accounts first';
  assert (select email from instructor_accounts() where id = '00000000-0000-0000-0000-0000000000c0') = 'new@example.org', 'owner sees the email';
  assert not exists (select 1 from instructor_accounts() where role = 'learner' or role = 'owner'), 'no learners or owner listed';
  perform set_instructor('00000000-0000-0000-0000-0000000000c0', true);
  assert (select a.role from instructor_accounts() a where a.id = '00000000-0000-0000-0000-0000000000c0') = 'instructor', 'owner approves';
  perform set_instructor('00000000-0000-0000-0000-0000000000c0', false);
  assert (select a.role from instructor_accounts() a where a.id = '00000000-0000-0000-0000-0000000000c0') = 'refused', 'owner refuses (withdraws)';
  raise notice 'ok: owner lists, approves and refuses instructors';
end $$;
select pg_temp.expect_fail($$select set_instructor('00000000-0000-0000-0000-000000000001', true)$$, 'owner turns a learner into an instructor');
select pg_temp.expect_fail($$select set_instructor(auth.uid(), false)$$, 'owner refuses themself');
insert into classes (name, programme_id) values ('Owner class', 'ei-4');
commit;
begin;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c0');
select pg_temp.expect_fail($$insert into classes (name, programme_id) values ('x', 'wel-4')$$, 'refused instructor creates a class');
commit;

-- signed-out visitors get nothing
begin;
set local role anon;
select pg_temp.expect_fail($$select * from learning_records$$, 'anon reads records');
select pg_temp.expect_fail($$select * from join_class('KAK123', 'x')$$, 'anon joins a class');
select pg_temp.expect_fail($$select * from instructor_accounts()$$, 'anon lists instructor accounts');
commit;
\echo ALL RLS TESTS PASSED
