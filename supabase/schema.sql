-- Kakuma Practical Skills Trainer: online classes (Supabase / PostgreSQL).
--
-- Paste the whole file into the Supabase dashboard › SQL Editor and run it once. It is safe to run
-- again (it drops and recreates only its own policies and functions; tables are created if missing).
--
-- Who can do what (enforced here by row-level security, not by the app):
--   * learners join a class with a join code and a name (anonymous sign-in, no email needed);
--     they read and write only their own progress, results and evidence, read their class's
--     assignments and messages, and send messages only to their instructor;
--   * instructors sign up with email and password; they start as 'instructor_pending' and the
--     project owner approves or refuses them on the app's Class page (the owner is made once with
--     the SQL at the bottom of this file); approved instructors create classes, see
--     the records of learners in their classes, sign off evidence, assign work and message;
--   * nobody can change their own role.
-- Data kept: a display name (name or ID only), learning records, simulator result summaries and
-- logbook evidence (small JPEG photos). No email is stored for learners.

-- ------------------------------------------------------------------ tables --
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  role text not null default 'learner' check (role in ('learner', 'instructor_pending', 'instructor', 'refused', 'owner')),
  created_at timestamptz not null default now()
);
-- older installs: widen the role check to include 'refused' and 'owner'
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('learner', 'instructor_pending', 'instructor', 'refused', 'owner'));

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  programme_id text not null default '',
  join_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  instructor_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.class_members (
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  learner_name text not null check (char_length(learner_name) between 1 and 80),
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);

create table if not exists public.learning_records (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('lesson', 'quiz', 'exam')),
  ref text not null,
  unit_id text,
  score real,
  max real,
  best real,
  attempts integer not null default 1,
  at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

create table if not exists public.attempt_summaries (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id text not null,
  exercise_id text not null,
  trade text not null,
  input_class text not null check (input_class in ('hardware', 'cursor')),
  simulated boolean not null,
  started_at bigint not null,
  ended_at bigint,
  overall real,
  result jsonb,
  updated_at bigint not null,
  primary key (user_id, id)
);

create table if not exists public.logbook (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id text not null,
  unit_id text not null,
  practical_id text not null,
  note text not null default '' check (char_length(note) <= 4000),
  photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array' and pg_column_size(photos) < 3000000),
  status text not null default 'submitted' check (status in ('submitted', 'signed', 'returned')),
  instructor_note text check (char_length(instructor_note) <= 2000),
  signed_by text,
  signed_at bigint,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  kind text not null check (kind in ('lesson', 'unit', 'test', 'exercise', 'exam')),
  ref text not null,
  note text not null default '' check (char_length(note) <= 1000),
  due date,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- null: to the whole class (instructors only); otherwise one person
  to_user uuid references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists learning_records_updated on public.learning_records (updated_at);
create index if not exists attempt_summaries_updated on public.attempt_summaries (updated_at);
create index if not exists logbook_updated on public.logbook (updated_at);
create index if not exists messages_class on public.messages (class_id, created_at);
create index if not exists members_user on public.class_members (user_id);

-- ------------------------------------------------- new users get a profile --
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80),
    -- email sign-ups are instructor candidates; anonymous (class-code) sign-ups are learners
    case when new.email is not null and new.email <> '' then 'instructor_pending' else 'learner' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------- helpers ------
create or replace function public.is_instructor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('instructor', 'owner'));
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'owner');
$$;

create or replace function public.teaches(learner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_members m join classes c on c.id = m.class_id
    where m.user_id = learner and c.instructor_id = auth.uid()
  );
$$;

create or replace function public.in_class(cls uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = cls and instructor_id = auth.uid())
      or exists (select 1 from class_members where class_id = cls and user_id = auth.uid());
$$;

create or replace function public.class_instructor(cls uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select instructor_id from classes where id = cls;
$$;

-- A learner joins with the code their instructor gives them.
drop function if exists public.join_class(text, text);
create function public.join_class(p_code text, p_name text)
returns table (class_id uuid, class_name text, programme_id text, instructor_id uuid, instructor_name text)
language plpgsql security definer set search_path = public as $$
declare c classes;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if char_length(trim(coalesce(p_name, ''))) = 0 then raise exception 'name required'; end if;
  select * into c from classes where join_code = upper(trim(p_code));
  if not found then raise exception 'no class with this code'; end if;
  insert into class_members (class_id, user_id, learner_name)
    values (c.id, auth.uid(), left(trim(p_name), 80))
    on conflict on constraint class_members_pkey do update set learner_name = excluded.learner_name;
  update profiles set display_name = left(trim(p_name), 80) where id = auth.uid();
  return query select c.id, c.name, c.programme_id, c.instructor_id, (select display_name from profiles where id = c.instructor_id);
end $$;

-- An instructor signs off or returns a learner's evidence (only these columns can change).
create or replace function public.review_logbook(p_user uuid, p_id text, p_status text, p_note text, p_signed_by text)
returns void
language plpgsql security definer set search_path = public as $$
declare now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if not public.teaches(p_user) then raise exception 'not your learner'; end if;
  if p_status not in ('signed', 'returned') then raise exception 'bad status'; end if;
  update logbook set
    status = p_status,
    instructor_note = left(p_note, 2000),
    signed_by = case when p_status = 'signed' then left(p_signed_by, 80) else null end,
    signed_at = case when p_status = 'signed' then now_ms else null end,
    updated_at = now_ms
  where user_id = p_user and id = p_id;
  if not found then raise exception 'no such entry'; end if;
end $$;

-- The owner lists the instructor accounts (with their sign-up email, so they can tell who is who)
-- and approves, refuses or withdraws them. Nobody else can call these, and they never touch a
-- learner or the owner.
drop function if exists public.instructor_accounts();
create function public.instructor_accounts()
returns table (id uuid, display_name text, email text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'owner only'; end if;
  return query
    select p.id, p.display_name, u.email::text, p.role, p.created_at
    from profiles p join auth.users u on u.id = p.id
    where p.role in ('instructor_pending', 'instructor', 'refused')
    order by (p.role = 'instructor_pending') desc, p.created_at desc;
end $$;

create or replace function public.set_instructor(p_user uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'owner only'; end if;
  update profiles set role = case when p_approve then 'instructor' else 'refused' end
  where id = p_user and role in ('instructor_pending', 'instructor', 'refused');
  if not found then raise exception 'not an instructor account'; end if;
end $$;

-- ------------------------------------------------------- row-level security --
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.learning_records enable row level security;
alter table public.attempt_summaries enable row level security;
alter table public.logbook enable row level security;
alter table public.assignments enable row level security;
alter table public.messages enable row level security;

-- privileges: nothing for anonymous visitors; signed-in users get only what the policies allow
revoke all on public.profiles, public.classes, public.class_members, public.learning_records,
  public.attempt_summaries, public.logbook, public.assignments, public.messages from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;  -- never the role
grant select, insert, update, delete on public.classes to authenticated;
grant select, delete on public.class_members to authenticated;
grant select, insert, update on public.learning_records, public.attempt_summaries to authenticated;
grant select, insert, update on public.logbook to authenticated;
grant select, insert, delete on public.assignments to authenticated;
grant select, insert on public.messages to authenticated;
revoke all on function public.join_class(text, text) from public, anon;
revoke all on function public.review_logbook(uuid, text, text, text, text) from public, anon;
revoke all on function public.instructor_accounts() from public, anon;
revoke all on function public.set_instructor(uuid, boolean) from public, anon;
grant execute on function public.instructor_accounts() to authenticated;
grant execute on function public.set_instructor(uuid, boolean) to authenticated;
grant execute on function public.join_class(text, text) to authenticated;
grant execute on function public.review_logbook(uuid, text, text, text, text) to authenticated;
grant execute on function public.is_instructor(), public.is_owner(), public.teaches(uuid), public.in_class(uuid), public.class_instructor(uuid) to authenticated;

drop policy if exists "profiles: self, my learners, my instructor" on public.profiles;
create policy "profiles: self, my learners, my instructor" on public.profiles for select to authenticated
  using (id = auth.uid() or public.teaches(id)
         or exists (select 1 from public.class_members m join public.classes c on c.id = m.class_id
                    where m.user_id = auth.uid() and c.instructor_id = profiles.id));
drop policy if exists "profiles: edit own name" on public.profiles;
create policy "profiles: edit own name" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "classes: members and owner read" on public.classes;
create policy "classes: members and owner read" on public.classes for select to authenticated
  using (public.in_class(id));
drop policy if exists "classes: approved instructors create" on public.classes;
create policy "classes: approved instructors create" on public.classes for insert to authenticated
  with check (instructor_id = auth.uid() and public.is_instructor());
drop policy if exists "classes: owner edits" on public.classes;
create policy "classes: owner edits" on public.classes for update to authenticated
  using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
drop policy if exists "classes: owner deletes" on public.classes;
create policy "classes: owner deletes" on public.classes for delete to authenticated
  using (instructor_id = auth.uid());

drop policy if exists "members: self and instructor read" on public.class_members;
create policy "members: self and instructor read" on public.class_members for select to authenticated
  using (user_id = auth.uid() or public.class_instructor(class_id) = auth.uid());
drop policy if exists "members: leave or remove" on public.class_members;
create policy "members: leave or remove" on public.class_members for delete to authenticated
  using (user_id = auth.uid() or public.class_instructor(class_id) = auth.uid());

-- learner-owned records: the learner writes, the learner and their instructors read
drop policy if exists "learning: read" on public.learning_records;
create policy "learning: read" on public.learning_records for select to authenticated
  using (user_id = auth.uid() or public.teaches(user_id));
drop policy if exists "learning: write own" on public.learning_records;
create policy "learning: write own" on public.learning_records for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "learning: update own" on public.learning_records;
create policy "learning: update own" on public.learning_records for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "attempts: read" on public.attempt_summaries;
create policy "attempts: read" on public.attempt_summaries for select to authenticated
  using (user_id = auth.uid() or public.teaches(user_id));
drop policy if exists "attempts: write own" on public.attempt_summaries;
create policy "attempts: write own" on public.attempt_summaries for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "attempts: update own" on public.attempt_summaries;
create policy "attempts: update own" on public.attempt_summaries for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- evidence: a learner submits and may edit until it is signed; only the instructor (through
-- review_logbook) can sign or return it
drop policy if exists "logbook: read" on public.logbook;
create policy "logbook: read" on public.logbook for select to authenticated
  using (user_id = auth.uid() or public.teaches(user_id));
drop policy if exists "logbook: submit own" on public.logbook;
create policy "logbook: submit own" on public.logbook for insert to authenticated
  with check (user_id = auth.uid() and status = 'submitted' and signed_by is null and signed_at is null);
drop policy if exists "logbook: edit own unsigned" on public.logbook;
create policy "logbook: edit own unsigned" on public.logbook for update to authenticated
  using (user_id = auth.uid() and status <> 'signed')
  with check (user_id = auth.uid() and status = 'submitted' and signed_by is null and signed_at is null);

drop policy if exists "assignments: class reads" on public.assignments;
create policy "assignments: class reads" on public.assignments for select to authenticated
  using (public.in_class(class_id));
drop policy if exists "assignments: instructor writes" on public.assignments;
create policy "assignments: instructor writes" on public.assignments for insert to authenticated
  with check (public.class_instructor(class_id) = auth.uid());
drop policy if exists "assignments: instructor deletes" on public.assignments;
create policy "assignments: instructor deletes" on public.assignments for delete to authenticated
  using (public.class_instructor(class_id) = auth.uid());

-- messages: class announcements from the instructor; one-to-one between a learner and the instructor
drop policy if exists "messages: read" on public.messages;
create policy "messages: read" on public.messages for select to authenticated
  using (public.in_class(class_id)
         and (to_user is null or to_user = auth.uid() or author_id = auth.uid()
              or public.class_instructor(class_id) = auth.uid()));
drop policy if exists "messages: send" on public.messages;
create policy "messages: send" on public.messages for insert to authenticated
  with check (author_id = auth.uid() and public.in_class(class_id)
              and (public.class_instructor(class_id) = auth.uid()                 -- instructor: anyone in the class
                   or to_user = public.class_instructor(class_id)));             -- learner: only the instructor

-- ------------------------------------------------------------ the owner --
-- Once: sign up on the app's Class page as an instructor with your own email, then run this
-- (with that email) to make yourself the owner. From then on you approve or refuse instructors on
-- the Class page, and you can teach classes yourself.
--   update public.profiles set role = 'owner'
--   where id = (select id from auth.users where email = 'you@example.org');
--
-- Without the app, an instructor can still be approved here:
--   update public.profiles set role = 'instructor'
--   where id = (select id from auth.users where email = 'instructor@example.org');
