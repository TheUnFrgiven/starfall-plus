-- A student login belongs to one existing learner profile. Only the account gateway
-- can provision one, using server-controlled Auth app metadata.
create table private.student_logins (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  learner_id uuid not null unique references public.learners(id) on delete cascade
);
alter table private.student_logins enable row level security;
alter table public.accounts add column is_student boolean not null default false;

create or replace function private.new_account() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  handle text := lower(new.raw_user_meta_data->>'username');
  student_for uuid := (to_jsonb(new)->'raw_app_meta_data'->>'starfall_learner')::uuid;
begin
  if handle is null or handle !~ '^[a-z0-9_]{3,24}$' then handle := 'parent_' || substr(replace(new.id::text,'-',''),1,12); end if;
  insert into public.accounts(id,username,is_student) values(new.id,handle,student_for is not null);
  if student_for is not null then
    insert into private.student_logins values(new.id,student_for);
  elsif new.raw_user_meta_data->'portal_account' is distinct from 'true'::jsonb then
    insert into public.learners(owner_id) values(new.id);
  end if;
  return new;
end $$;

create or replace function private.require_adult() returns uuid language plpgsql security definer set search_path = '' as $$
declare who uuid := auth.uid();
begin
  if not exists(select 1 from auth.users u join public.accounts a on a.id=u.id
    where u.id=who and u.email_confirmed_at is not null and not a.is_student)
  then raise exception 'Sign in with a parent or teacher account' using errcode='42501'; end if;
  return who;
end $$;

create function private.plays(learner uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.owns(learner) or exists(select 1 from private.student_logins where account_id=auth.uid() and learner_id=learner)
$$;

create or replace function private.link_adult(learner uuid,email text,kind text) returns void language plpgsql security definer set search_path='' as $$
declare adult uuid;
begin
  perform private.require_adult();
  if not private.owns(learner) then raise exception 'Parent required' using errcode='42501'; end if;
  select u.id into adult from auth.users u join public.accounts a on a.id=u.id
    where lower(u.email)=lower(trim(link_adult.email)) and u.email_confirmed_at is not null and not a.is_student;
  if adult is null then raise exception 'The adult must create and confirm an account first'; end if;
  insert into public.learner_access values(learner,adult,kind)
    on conflict(learner_id,adult_id) do update set access_role=excluded.access_role;
end $$;

create or replace function private.account_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare profile public.accounts;
begin
  select a.* into profile from public.accounts a join auth.users u on u.id=a.id where a.id=auth.uid() and u.email_confirmed_at is not null;
  if profile.id is null then raise exception 'Confirm your account and sign in' using errcode='42501'; end if;
  return jsonb_build_object('username',profile.username,'student',profile.is_student,'learners',coalesce((
    select jsonb_agg(jsonb_build_object('id',id,'nickname',nickname,'comparisons',comparisons) order by created_at,id)
    from public.learners where private.plays(id)
  ),'[]'::jsonb));
end $$;

create function private.add_learner(nickname text) returns uuid language plpgsql security definer set search_path='' as $$
declare learner uuid;
begin
  insert into public.learners(owner_id,nickname) values(private.require_adult(),trim(nickname)) returning id into learner;
  return learner;
end $$;
create function public.add_learner(nickname text) returns uuid language sql set search_path='' as $$ select private.add_learner(nickname) $$;

-- Service-role gateway lookup after validating the caller's Auth session.
create function public.student_provision(parent uuid, learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.learners l join auth.users u on u.id=l.owner_id
    where l.id=learner and u.id=parent and u.email_confirmed_at is not null) then
    raise exception 'Only the parent who owns this profile can manage its student login' using errcode='42501';
  end if;
  return (select jsonb_build_object('id',a.id,'username',a.username) from private.student_logins s
    join public.accounts a on a.id=s.account_id where s.learner_id=learner);
end $$;

-- Limit roster enumeration to the class owner and the parent who owns each listed learner.
drop policy linked_members on public.class_members;
create policy linked_members on public.class_members for select to authenticated using(
  private.owns(learner_id) or exists(select 1 from public.classrooms c where c.id=class_id and c.teacher_id=(select auth.uid())));
create function private.remove_class_member(room uuid, learner uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.classrooms where id=room and teacher_id=private.require_adult())
    then raise exception 'Only the class owner can remove students' using errcode='42501'; end if;
  delete from public.class_members where class_id=room and learner_id=learner;
end $$;
create function public.remove_class_member(room uuid, learner uuid) returns void language sql set search_path='' as $$
  select private.remove_class_member(room,learner)
$$;

create table private.class_activities (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classrooms(id) on delete cascade,
  title text not null check(length(trim(title)) between 1 and 60),
  questions jsonb not null,
  created_at timestamptz not null default now(),
  archived boolean not null default false
);
alter table private.class_activities enable row level security;
create index class_activities_room on private.class_activities(class_id, created_at desc);
create unique index activity_answer_once_per_stage on public.device_attempts(
  learner_id, (event->>'Activity'), (event->>'Session'), (event->>'Stage')
) where event->>'Kind'='activity_answer';

create function private.publish_activity(room uuid, title text, questions jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid := private.require_adult();
  q jsonb;
  a int;
  b int;
  op text;
  activity uuid;
  clean jsonb := '[]'::jsonb;
begin
  if not exists(select 1 from public.classrooms where id=room and teacher_id=who)
    then raise exception 'Only the class owner can publish activities' using errcode='42501'; end if;
  if jsonb_typeof(questions) is distinct from 'array' or jsonb_array_length(questions) not between 1 and 20
    then raise exception 'Add between 1 and 20 questions'; end if;
  for q in select value from jsonb_array_elements(questions) loop
    op := q->>'op';
    if coalesce(q->>'left','') !~ '^[0-9]{1,3}$' or coalesce(q->>'right','') !~ '^[0-9]{1,3}$'
      or coalesce(op,'') not in ('+','-','*','/') then raise exception 'Use whole numbers from 0 to 999 and choose an operation'; end if;
    a := (q->>'left')::int;
    b := (q->>'right')::int;
    if op='-' and a<b then raise exception 'Subtraction answers must be zero or greater'; end if;
    if op='*' and a*b>999 then raise exception 'Multiplication answers must be 999 or less'; end if;
    if op='+' and a+b>999 then raise exception 'Addition answers must be 999 or less'; end if;
    if op='/' then
      if b=0 or a % nullif(b,0)<>0 then raise exception 'Division needs a nonzero divisor and no remainder'; end if;
    end if;
    clean := clean || jsonb_build_array(jsonb_build_object('left',a,'right',b,'op',op));
  end loop;
  insert into private.class_activities(class_id,title,questions) values(room,trim(title),clean) returning id into activity;
  return activity;
end $$;
create function public.publish_activity(room uuid,title text,questions jsonb) returns uuid language sql set search_path='' as $$
  select private.publish_activity(room,title,questions)
$$;

create function private.archive_activity(activity uuid) returns void language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  update private.class_activities a set archived=true from public.classrooms c
    where a.id=activity and a.class_id=c.id and c.teacher_id=who;
  if not found then raise exception 'Only the class owner can archive an activity' using errcode='42501'; end if;
end $$;
create function public.archive_activity(activity uuid) returns void language sql set search_path='' as $$
  select private.archive_activity(activity)
$$;

create function private.student_activities(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return jsonb_build_object('activities',coalesce((
    select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'room',c.name,'questions',a.questions) order by a.created_at desc)
    from private.class_activities a join public.class_members m on m.class_id=a.class_id
    join public.classrooms c on c.id=a.class_id where m.learner_id=learner and not a.archived
  ),'[]'::jsonb));
end $$;
create function public.student_activities(learner uuid) returns jsonb language sql set search_path='' as $$
  select private.student_activities(learner)
$$;

create or replace function private.record_device_attempt(id text,learner uuid,event jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  kind text := event->>'Kind';
  activity uuid;
  value int;
  stage int;
  q jsonb;
  a int;
  b int;
  expected int;
  played_at timestamptz;
begin
  if not private.plays(learner) then raise exception 'Not allowed' using errcode='42501'; end if;
  if not (event ?& array['Topic','Difficulty','Kind','FirstTry','Correct','Hint','Model','Seconds'])
    or jsonb_typeof(event->'Topic')<>'number' or jsonb_typeof(event->'Difficulty')<>'number'
    or jsonb_typeof(event->'Seconds')<>'number' or jsonb_typeof(event->'FirstTry')<>'boolean'
    or jsonb_typeof(event->'Correct')<>'boolean' or jsonb_typeof(event->'Hint')<>'boolean'
    or jsonb_typeof(event->'Model')<>'boolean' then raise exception 'Invalid event fields'; end if;
  if (event->>'Seconds')::numeric not between 0 and 3600 then raise exception 'Invalid duration'; end if;
  if (event->>'Topic')::int not between 0 and 13 or (event->>'Difficulty')::int not between 0 and 2
    or coalesce(kind,'') not in ('answer','demonstration','help','session','activity_answer') then raise exception 'Invalid event'; end if;
  if kind='session' and (coalesce(event->>'Session','') !~ '^[a-f0-9]{32}$'
    or coalesce(event->>'Mode','') not in ('expedition','endless','topic','activity')) then raise exception 'Invalid session'; end if;
  if kind='activity_answer' then
    activity := (event->>'Activity')::uuid;
    stage := (event->>'Stage')::int;
    value := (event->>'Value')::int;
    select act.questions->stage into q from private.class_activities act join public.class_members m on m.class_id=act.class_id
      where act.id=activity and m.learner_id=learner and stage>=0;
    -- The learner can finish a run already loaded before archiving.
    if q is null or value is null or value not between 0 and 999 or coalesce(event->>'Session','') !~ '^[a-f0-9]{32}$'
      then raise exception 'Activity or stage is unavailable' using errcode='42501'; end if;
    a := (q->>'left')::int;
    b := (q->>'right')::int;
    expected := case q->>'op' when '+' then a+b when '-' then a-b when '*' then a*b else a/b end;
    event := event || jsonb_build_object('Correct',value=expected,'Fact',a::text || ' ' || (q->>'op') || ' ' || b::text,
      'Topic',case q->>'op' when '+' then 0 when '-' then 1 when '*' then 3 else 4 end);
  end if;
  if coalesce(event->>'At','') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,7})?Z$' then
    begin
      played_at := least(now(), (event->>'At')::timestamptz);
    exception when data_exception then
      played_at := null;
    end;
  end if;
  insert into public.device_attempts(id,learner_id,recorded_at,event)
    values(id,learner,coalesce(played_at,now()),event) on conflict do nothing;
end $$;

create or replace function private.save_game_snapshot(learner uuid,snapshot jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Not allowed' using errcode='42501'; end if;
  if jsonb_typeof(snapshot)<>'object' or not (snapshot ?& array['Night','Level','Kills','Upgrades','Health','Shield']) then raise exception 'Invalid snapshot'; end if;
  insert into public.game_snapshots values(learner,now(),snapshot) on conflict(learner_id) do update set updated_at=excluded.updated_at,snapshot=excluded.snapshot;
end $$;

create function private.portal_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  return jsonb_build_object(
    'learners',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'nickname',l.nickname,'owner',l.owner_id=who,'comparisons',l.comparisons,
      'login',case when l.owner_id=who then a.username end) order by l.nickname,l.id)
      from public.learners l left join private.student_logins s on s.learner_id=l.id left join public.accounts a on a.id=s.account_id
      where private.can_read(l.id)),'[]'::jsonb),
    'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'owner',c.teacher_id=who,'teacher',a.username) order by c.name,c.id)
      from public.classrooms c join public.accounts a on a.id=c.teacher_id where private.in_class(c.id)),'[]'::jsonb),
    'members',coalesce((select jsonb_agg(to_jsonb(m)) from public.class_members m join public.classrooms c on c.id=m.class_id
      where c.teacher_id=who or private.owns(m.learner_id)),'[]'::jsonb),
    'accesses',coalesce((select jsonb_agg(jsonb_build_object('learner',a.learner_id,'adult',a.adult_id,'username',u.username,'kind',a.access_role))
      from public.learner_access a join public.accounts u on u.id=a.adult_id where private.owns(a.learner_id)),'[]'::jsonb),
    'activities',coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('room',c.name) order by a.created_at desc)
      from private.class_activities a join public.classrooms c on c.id=a.class_id where private.in_class(c.id)),'[]'::jsonb),
    'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.due_on) from public.assignments a where private.in_class(a.class_id)),'[]'::jsonb)
  );
end $$;
create function public.portal_state() returns jsonb language sql set search_path='' as $$ select private.portal_state() $$;

create function private.learning_report(learner uuid, days int) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_adult();
  if not private.can_read(learner) then raise exception 'You do not have access to this student' using errcode='42501'; end if;
  if days is null or days not in (7,30,90) then raise exception 'Choose a reporting period'; end if;
  return (
    with events as (
      select event e, recorded_at from public.device_attempts where learner_id=learner and recorded_at >= now()-make_interval(days=>days)
    ), answers as (
      select e, recorded_at, (e->>'Correct')::boolean correct, (e->>'FirstTry')::boolean first_try,
        coalesce(e->>'Independent','false')='true' independent from events where e->>'Kind' in ('answer','activity_answer')
    ), topics as (
      select (e->>'Topic')::int topic, count(*) filter(where first_try) questions,
        count(*) filter(where first_try and correct) first_correct, count(*) filter(where not correct) mistakes
      from answers group by 1
    ), mistakes as (
      select left(e->>'Fact',80) fact, count(*) mistakes from answers where not correct and nullif(e->>'Fact','') is not null
      group by 1 having count(*)>1 order by mistakes desc,fact limit 8
    ), sessions as (
      select e->>'Session' session, e->>'Mode' mode, round(sum((e->>'Seconds')::numeric)) seconds, max(recorded_at) last_seen
      from events where e->>'Kind'='session' group by 1,2
    ), recent as (
      select * from sessions order by last_seen desc limit 10
    ), runs as (
      select e->>'Activity' activity, e->>'Session' session, count(distinct e->>'Stage') answered,
        count(distinct e->>'Stage') filter(where correct) correct, max(recorded_at) last_seen
      from answers where e->>'Kind'='activity_answer' group by 1,2 order by last_seen desc limit 30
    )
    select jsonb_build_object(
      'answers',(select count(*) from answers),
      'correct',(select count(*) from answers where correct),
      'independent',(select count(*) from answers where independent and correct and first_try and e->>'Kind'='answer'),
      'mistakes',(select count(*) from answers where not correct),
      'help',(select count(*) from events where e->>'Kind'='help'),
      'supported',(select count(*) from answers where first_try and (e->>'Hint'='true' or e->>'Model'='true')),
      'examples',(select count(*) from events where e->>'Kind'='demonstration'),
      'choices',(select count(*) from answers where e->>'InputMode'='choices'),
      'keypad',(select count(*) from answers where e->>'InputMode'='keypad'),
      'seconds',(select coalesce(sum(seconds),0) from sessions),
      'session_count',(select count(*) from sessions),
      'topics',coalesce((select jsonb_agg(to_jsonb(topics) order by topic) from topics),'[]'::jsonb),
      'repeated',coalesce((select jsonb_agg(to_jsonb(m) order by m.mistakes desc,m.fact) from mistakes m),'[]'::jsonb),
      'sessions',coalesce((select jsonb_agg(to_jsonb(recent) order by last_seen desc) from recent),'[]'::jsonb),
      'runs',coalesce((select jsonb_agg(to_jsonb(runs) || jsonb_build_object('title',a.title,'total',jsonb_array_length(a.questions)) order by runs.last_seen desc)
        from runs join private.class_activities a on a.id::text=runs.activity
        join public.classrooms c on c.id=a.class_id where private.owns(learner) or c.teacher_id=auth.uid()),'[]'::jsonb)
    )
  );
end $$;
create function public.learning_report(learner uuid, days int) returns jsonb language sql set search_path='' as $$
  select private.learning_report(learner,days)
$$;

revoke execute on function public.student_provision(uuid,uuid) from public,anon,authenticated;
grant execute on function public.student_provision(uuid,uuid) to service_role;
revoke execute on function private.plays(uuid), private.add_learner(text), private.remove_class_member(uuid,uuid),
  private.publish_activity(uuid,text,jsonb), private.archive_activity(uuid), private.student_activities(uuid), private.portal_state(), private.learning_report(uuid,int),
  public.add_learner(text), public.remove_class_member(uuid,uuid), public.publish_activity(uuid,text,jsonb),
  public.archive_activity(uuid), public.student_activities(uuid), public.portal_state(), public.learning_report(uuid,int) from public,anon;
grant execute on function private.add_learner(text), private.remove_class_member(uuid,uuid),
  private.publish_activity(uuid,text,jsonb), private.archive_activity(uuid), private.student_activities(uuid), private.portal_state(), private.learning_report(uuid,int),
  public.add_learner(text), public.remove_class_member(uuid,uuid), public.publish_activity(uuid,text,jsonb),
  public.archive_activity(uuid), public.student_activities(uuid), public.portal_state(), public.learning_report(uuid,int) to authenticated;

-- A classroom may sign in behind one school IP. Keep the per-account limit tight.
create function public.allow_auth(bucket text, shared_network boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare hits int;
begin
  delete from private.auth_windows where minute<now()-interval '1 day';
  insert into private.auth_windows values(bucket,date_trunc('minute',now()),1)
    on conflict on constraint auth_windows_pkey do update set hits=private.auth_windows.hits+1
    returning private.auth_windows.hits into hits;
  return hits <= case when shared_network then 60 else 8 end;
end $$;
create or replace function public.allow_auth(bucket text) returns boolean language sql security definer set search_path='' as $$
  select public.allow_auth(bucket,false)
$$;
revoke execute on function public.allow_auth(text,boolean) from public,anon,authenticated;
grant execute on function public.allow_auth(text,boolean) to service_role;
