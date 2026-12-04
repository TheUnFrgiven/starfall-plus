-- Teacher dashboard: adult portal roles, saved groups, targeted work, class overview
-- and quiet focus practice. Existing accounts, classes, activities and attempts are kept.

-- Adult portal role. It chooses the dashboard home view and never locks a feature.
alter table public.accounts add column portal_role text check (portal_role in ('teacher','parent','both'));
update public.accounts a set portal_role = case
  when exists(select 1 from public.classrooms c where c.teacher_id=a.id) then
    case when exists(select 1 from public.learners l where l.owner_id=a.id and (
      exists(select 1 from private.student_logins s where s.learner_id=l.id)
      or exists(select 1 from public.class_members m join public.classrooms c on c.id=m.class_id where m.learner_id=l.id and c.teacher_id<>a.id)))
    then 'both' else 'teacher' end
  else 'parent' end
where not a.is_student;

create or replace function private.new_account() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  handle text := lower(new.raw_user_meta_data->>'username');
  student_for uuid := (to_jsonb(new)->'raw_app_meta_data'->>'starfall_learner')::uuid;
  chosen text := new.raw_user_meta_data->>'portal_role';
begin
  if handle is null or handle !~ '^[a-z0-9_]{3,24}$' then handle := 'parent_' || substr(replace(new.id::text,'-',''),1,12); end if;
  if student_for is not null or chosen is null or chosen not in ('teacher','parent','both') then chosen := null; end if;
  insert into public.accounts(id,username,is_student,portal_role) values(new.id,handle,student_for is not null,chosen);
  if student_for is not null then
    insert into private.student_logins values(new.id,student_for);
  elsif new.raw_user_meta_data->'portal_account' is distinct from 'true'::jsonb then
    insert into public.learners(owner_id) values(new.id);
  end if;
  return new;
end $$;

create function private.set_portal_role(choice text) returns void language plpgsql security definer set search_path='' as $$
begin
  if choice is null or choice not in ('teacher','parent','both') then raise exception 'Choose teacher, parent or both'; end if;
  update public.accounts set portal_role=choice where id=private.require_adult();
end $$;
create function public.set_portal_role(choice text) returns void language sql set search_path='' as $$ select private.set_portal_role(choice) $$;

-- Shared helpers.
create function private.require_teacher(room uuid) returns uuid language plpgsql stable security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  if not exists(select 1 from public.classrooms where id=room and teacher_id=who)
    then raise exception 'Only the class owner can do this' using errcode='42501'; end if;
  return who;
end $$;

-- Null or empty means the whole class. Otherwise every learner must be a current member.
create function private.class_learners(room uuid, members uuid[]) returns uuid[] language plpgsql stable security definer set search_path='' as $$
declare clean uuid[];
begin
  if members is null or cardinality(members)=0 then return null; end if;
  if cardinality(members)>200 then raise exception 'Choose fewer students'; end if;
  clean := array(select distinct x from unnest(members) x where x is not null order by x);
  if cardinality(clean)=0 then return null; end if;
  if exists(select 1 from unnest(clean) x where not exists(
    select 1 from public.class_members m where m.class_id=room and m.learner_id=x))
    then raise exception 'Choose students from this class'; end if;
  return clean;
end $$;

-- Saved groups inside a class.
create table private.class_groups (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classrooms(id) on delete cascade,
  name text not null check(length(trim(name)) between 1 and 40),
  learners uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table private.class_groups enable row level security;
create index class_groups_room on private.class_groups(class_id, created_at);

create function private.save_group(room uuid, grp uuid, label text, members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare clean uuid[]; result uuid;
begin
  perform private.require_teacher(room);
  clean := coalesce(private.class_learners(room,members),'{}'::uuid[]);
  if cardinality(clean)=0 then raise exception 'Choose at least one student'; end if;
  if length(trim(coalesce(label,''))) not between 1 and 40 then raise exception 'Name the group with up to 40 characters'; end if;
  if grp is null then
    insert into private.class_groups(class_id,name,learners) values(room,trim(label),clean) returning id into result;
  else
    update private.class_groups g set name=trim(label), learners=clean where g.id=grp and g.class_id=room returning g.id into result;
    if result is null then raise exception 'That group no longer exists'; end if;
  end if;
  return result;
end $$;
create function public.save_group(room uuid, grp uuid, label text, members uuid[]) returns uuid language sql set search_path='' as $$
  select private.save_group(room,grp,label,members)
$$;

create function private.delete_group(grp uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from private.class_groups g using public.classrooms c
    where g.id=grp and c.id=g.class_id and c.teacher_id=private.require_adult();
  if not found then raise exception 'Only the class owner can delete this group' using errcode='42501'; end if;
end $$;
create function public.delete_group(grp uuid) returns void language sql set search_path='' as $$ select private.delete_group(grp) $$;

-- Activities can target the whole class (null), a group or chosen students.
alter table private.class_activities add column learners uuid[];

create function private.publish_targeted_activity(room uuid, title text, questions jsonb, members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare clean uuid[]; activity uuid;
begin
  perform private.require_teacher(room);
  clean := private.class_learners(room,members);
  activity := private.publish_activity(room,title,questions);
  update private.class_activities set learners=clean where id=activity;
  return activity;
end $$;
drop function public.publish_activity(uuid,text,jsonb);
create function public.publish_activity(room uuid, title text, questions jsonb, members uuid[] default null) returns uuid language sql set search_path='' as $$
  select private.publish_targeted_activity(room,title,questions,members)
$$;

create or replace function private.student_activities(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return jsonb_build_object('activities',coalesce((
    select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'room',c.name,'questions',a.questions) order by a.created_at desc)
    from private.class_activities a join public.class_members m on m.class_id=a.class_id
    join public.classrooms c on c.id=a.class_id
    where m.learner_id=learner and not a.archived and (a.learners is null or learner = any(a.learners))
  ),'[]'::jsonb));
end $$;

-- Topic assignments can also target students and record when they were set.
alter table public.assignments add column learners uuid[], add column created_at timestamptz not null default now();

create function private.assign_practice(room uuid, skill int, level int, amount int, due date, members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  perform private.require_teacher(room);
  if skill is null or skill not between 0 and 13 or level is null or level not between 0 and 2
    or amount is null or amount not between 1 and 100 then raise exception 'Check the topic, difficulty and number of questions'; end if;
  if due is null or due < current_date then raise exception 'Choose a due date from today onwards'; end if;
  insert into public.assignments(class_id,topic,difficulty,target,due_on,learners)
    values(room,skill,level,amount,due,private.class_learners(room,members)) returning id into result;
  return result;
end $$;
create function public.assign_practice(room uuid, skill int, level int, amount int, due date, members uuid[] default null) returns uuid language sql set search_path='' as $$
  select private.assign_practice(room,skill,level,amount,due,members)
$$;

create function private.remove_assignment(assignment uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from public.assignments a using public.classrooms c
    where a.id=assignment and c.id=a.class_id and c.teacher_id=private.require_adult();
  if not found then raise exception 'Only the class owner can remove this assignment' using errcode='42501'; end if;
end $$;
create function public.remove_assignment(assignment uuid) returns void language sql set search_path='' as $$ select private.remove_assignment(assignment) $$;

-- Quiet focus practice. The parent enables it per learner; it starts off.
alter table public.learners add column focus_allowed boolean not null default false;

create table private.focus_plans (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  created_by uuid not null references public.accounts(id) on delete cascade,
  topic int not null check(topic between 0 and 13),
  difficulty int not null check(difficulty between 0 and 2),
  intensity int not null check(intensity between 1 and 3),
  target int not null check(target between 5 and 200),
  ends_on date not null,
  created_at timestamptz not null default now(),
  stopped_at timestamptz
);
alter table private.focus_plans enable row level security;
create index focus_plans_learner on private.focus_plans(learner_id, created_at desc);
create index device_attempts_focus on public.device_attempts((event->>'Focus')) where event ? 'Focus';

-- Progress counts first-try regular answers that the game tagged with the plan id.
create function private.focus_rows(members uuid[]) returns table(
  id uuid, learner uuid, created_by uuid, creator text, topic int, difficulty int, intensity int, target int,
  ends_on date, created_at timestamptz, stopped_at timestamptz, done bigint, correct bigint, status text
) language sql stable security definer set search_path='' as $$
  select p.id, p.learner_id, p.created_by, a.username, p.topic, p.difficulty, p.intensity, p.target, p.ends_on, p.created_at, p.stopped_at,
    coalesce(s.done,0), coalesce(s.correct,0),
    case when coalesce(s.done,0)>=p.target then 'complete'
      when p.stopped_at is not null then 'stopped'
      when current_date>p.ends_on then 'expired'
      when p.created_by<>l.owner_id and not l.focus_allowed then 'paused'
      else 'active' end
  from private.focus_plans p
  join public.learners l on l.id=p.learner_id
  join public.accounts a on a.id=p.created_by
  left join lateral (
    select count(*) done, count(*) filter(where (d.event->>'Correct')::boolean) correct
    from public.device_attempts d
    where d.learner_id=p.learner_id and d.event->>'Focus'=p.id::text and d.event->>'Kind'='answer'
      and coalesce((d.event->>'FirstTry')::boolean,false)
  ) s on true
  where p.learner_id = any(members)
$$;

create function private.set_focus_allowed(learner uuid, enabled boolean) returns void language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  if not private.owns(learner) then raise exception 'Only the parent can change this setting' using errcode='42501'; end if;
  update public.learners set focus_allowed=coalesce(enabled,false) where id=learner;
  -- Turning permission off ends focus plans that other adults set.
  if not coalesce(enabled,false) then
    update private.focus_plans set stopped_at=now() where learner_id=learner and created_by<>who and stopped_at is null;
  end if;
end $$;
create function public.set_focus_allowed(learner uuid, enabled boolean) returns void language sql set search_path='' as $$
  select private.set_focus_allowed(learner,enabled)
$$;

create function private.assign_focus(members uuid[], skill int, level int, strength int, amount int, until date) returns int language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); x uuid; n int := 0;
begin
  if members is null or cardinality(members)=0 then raise exception 'Choose at least one student'; end if;
  if cardinality(members)>200 then raise exception 'Choose fewer students'; end if;
  if skill is null or skill not between 0 and 13 or level is null or level not between 0 and 2
    or strength is null or strength not between 1 and 3 or amount is null or amount not between 5 and 200
    then raise exception 'Check the focus settings'; end if;
  if until is null or until < current_date or until > current_date + 90 then raise exception 'Choose an end date within the next 90 days'; end if;
  foreach x in array array(select distinct m from unnest(members) m where m is not null) loop
    if not (private.owns(x) or (private.can_read(x) and exists(select 1 from public.learners where id=x and focus_allowed))) then
      raise exception 'A parent must allow focus practice for this student first' using errcode='42501';
    end if;
    -- One focus at a time: a new plan replaces the current one.
    update private.focus_plans set stopped_at=now() where learner_id=x and stopped_at is null and ends_on>=current_date;
    insert into private.focus_plans(learner_id,created_by,topic,difficulty,intensity,target,ends_on)
      values(x,who,skill,level,strength,amount,until);
    n := n+1;
  end loop;
  return n;
end $$;
create function public.assign_focus(members uuid[], skill int, level int, strength int, amount int, until date) returns int language sql set search_path='' as $$
  select private.assign_focus(members,skill,level,strength,amount,until)
$$;

create function private.stop_focus(plan uuid) returns void language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  update private.focus_plans p set stopped_at=now()
    where p.id=plan and p.stopped_at is null and (p.created_by=who or private.owns(p.learner_id));
  if not found then raise exception 'Only the adult who set this focus, or the parent, can stop it' using errcode='42501'; end if;
end $$;
create function public.stop_focus(plan uuid) returns void language sql set search_path='' as $$ select private.stop_focus(plan) $$;

-- The game asks for the learner's active focus. An empty id means none.
create function private.student_focus(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return coalesce((
    select jsonb_build_object('id',f.id,'topic',f.topic,'difficulty',f.difficulty,'intensity',f.intensity,
      'remaining',greatest(0,f.target-f.done),'ends_on',f.ends_on)
    from private.focus_rows(array[learner]) f where f.status='active' order by f.created_at desc limit 1
  ),jsonb_build_object('id',''));
end $$;
create function public.student_focus(learner uuid) returns jsonb language sql set search_path='' as $$ select private.student_focus(learner) $$;

-- Whole-class overview for the class owner.
create function private.class_overview(room uuid, days int) returns jsonb language plpgsql security definer set search_path='' as $$
declare since timestamptz;
begin
  perform private.require_teacher(room);
  if days is null or days not in (7,30,90) then raise exception 'Choose a reporting period'; end if;
  since := now()-make_interval(days=>days);
  return (
    with members as (
      select m.learner_id id, l.nickname, l.focus_allowed, m.joined_at
      from public.class_members m join public.learners l on l.id=m.learner_id where m.class_id=room
    ), events as (
      select d.learner_id learner, d.event e, d.recorded_at seen
      from public.device_attempts d join members m on m.id=d.learner_id where d.recorded_at>=since
    ), answers as (
      select learner, e, seen, coalesce((e->>'Correct')::boolean,false) correct,
        coalesce((e->>'FirstTry')::boolean,false) first_try,
        coalesce(e->>'Independent','false')='true' independent,
        (e->>'Hint'='true' or e->>'Model'='true') supported,
        (e->>'Topic')::int topic, coalesce((e->>'Difficulty')::int,0) difficulty,
        substring(e->>'Fact' from '[0-9] ?([-+*/])') op,
        (e->>'Seconds')::numeric seconds
      from events where e->>'Kind' in ('answer','activity_answer')
    ), sessions as (
      select learner, e->>'Session' session, e->>'Mode' mode, round(sum((e->>'Seconds')::numeric)) seconds, max(seen) last_seen
      from events where e->>'Kind'='session' group by 1,2,3
    ), per_student as (
      select learner, count(*) answers, count(*) filter(where correct) correct,
        count(*) filter(where first_try) first, count(*) filter(where first_try and correct) first_correct,
        count(*) filter(where independent and correct and first_try and e->>'Kind'='answer') independent,
        count(*) filter(where first_try and supported) supported,
        count(*) filter(where not correct) mistakes,
        count(distinct (seen at time zone 'UTC')::date) days_active,
        percentile_cont(.5) within group(order by seconds) filter(where first_try and correct and seconds>0 and seconds<=180) median_seconds
      from answers group by learner
    ), help as (
      select learner, count(*) help from events where e->>'Kind'='help' group by 1
    ), played as (
      select learner, count(*) sessions, coalesce(sum(seconds),0) seconds from sessions group by 1
    ), trend as (
      select d.learner_id learner,
        count(*) filter(where d.recorded_at>=now()-interval '7 days') recent_first,
        count(*) filter(where d.recorded_at>=now()-interval '7 days' and (d.event->>'Correct')::boolean) recent_correct,
        count(*) filter(where d.recorded_at<now()-interval '7 days') previous_first,
        count(*) filter(where d.recorded_at<now()-interval '7 days' and (d.event->>'Correct')::boolean) previous_correct
      from public.device_attempts d join members m on m.id=d.learner_id
      where d.recorded_at>=now()-interval '14 days' and d.event->>'Kind' in ('answer','activity_answer')
        and coalesce((d.event->>'FirstTry')::boolean,false)
      group by 1
    ), last_play as (
      select d.learner_id learner, max(d.recorded_at) last_seen
      from public.device_attempts d join members m on m.id=d.learner_id group by 1
    ), skills as (
      select learner, topic, difficulty, count(*) filter(where first_try) first,
        count(*) filter(where first_try and correct) first_correct, count(*) filter(where not correct) mistakes,
        count(*) filter(where first_try and supported) supported
      from answers where e->>'Kind'='answer' group by 1,2,3
    ), operations as (
      select learner, op, count(*) filter(where first_try) first, count(*) filter(where first_try and correct) first_correct,
        count(*) filter(where not correct) mistakes
      from answers where op is not null group by 1,2
    ), runs as (
      select d.learner_id learner, d.event->>'Activity' activity, d.event->>'Session' session,
        count(distinct d.event->>'Stage') answered,
        count(distinct d.event->>'Stage') filter(where (d.event->>'Correct')::boolean) correct, max(d.recorded_at) last_seen
      from public.device_attempts d join members m on m.id=d.learner_id
      where d.event->>'Kind'='activity_answer'
        and d.event->>'Activity' in (select a.id::text from private.class_activities a where a.class_id=room)
      group by 1,2,3
    ), best as (
      select distinct on (learner,activity) learner, activity, answered, correct, last_seen,
        count(*) over (partition by learner,activity) runs
      from runs order by learner, activity, correct desc, answered desc, last_seen desc
    ), feed as (
      select * from (
        (select 'session' kind, s.learner, s.last_seen seen, s.mode detail, s.seconds::numeric value, null::bigint total
          from sessions s order by s.last_seen desc limit 40)
        union all
        (select 'activity', r.learner, r.last_seen, a.title, r.correct::numeric, jsonb_array_length(a.questions)::bigint
          from runs r join private.class_activities a on a.id::text=r.activity
          where r.last_seen>=since order by r.last_seen desc limit 40)
      ) u order by seen desc limit 40
    )
    select jsonb_build_object(
      'students',coalesce((select jsonb_agg(jsonb_build_object(
          'id',m.id,'nickname',m.nickname,'focus_allowed',m.focus_allowed,'joined_at',m.joined_at,'last_seen',lp.last_seen,
          'answers',coalesce(p.answers,0),'correct',coalesce(p.correct,0),'first',coalesce(p.first,0),
          'first_correct',coalesce(p.first_correct,0),'independent',coalesce(p.independent,0),
          'supported',coalesce(p.supported,0),'mistakes',coalesce(p.mistakes,0),'days_active',coalesce(p.days_active,0),
          'median_seconds',p.median_seconds,'help',coalesce(h.help,0),
          'sessions',coalesce(pl.sessions,0),'seconds',coalesce(pl.seconds,0),
          'recent_first',coalesce(t.recent_first,0),'recent_correct',coalesce(t.recent_correct,0),
          'previous_first',coalesce(t.previous_first,0),'previous_correct',coalesce(t.previous_correct,0))
        order by m.nickname,m.id)
        from members m left join per_student p on p.learner=m.id left join help h on h.learner=m.id
        left join played pl on pl.learner=m.id left join trend t on t.learner=m.id left join last_play lp on lp.learner=m.id),'[]'::jsonb),
      'skills',coalesce((select jsonb_agg(to_jsonb(s)) from skills s),'[]'::jsonb),
      'operations',coalesce((select jsonb_agg(to_jsonb(o)) from operations o),'[]'::jsonb),
      'activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'archived',a.archived,
          'created_at',a.created_at,'learners',a.learners,'questions',a.questions,'total',jsonb_array_length(a.questions),
          'results',coalesce((select jsonb_agg(jsonb_build_object('learner',b.learner,'answered',b.answered,'correct',b.correct,
            'runs',b.runs,'last_seen',b.last_seen)) from best b where b.activity=a.id::text),'[]'::jsonb))
        order by a.created_at desc) from private.class_activities a where a.class_id=room),'[]'::jsonb),
      'assignments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'topic',a.topic,'difficulty',a.difficulty,
          'target',a.target,'due_on',a.due_on,'created_at',a.created_at,'learners',a.learners,
          'progress',coalesce((select jsonb_agg(jsonb_build_object('learner',q.learner,'done',q.done,'correct',q.correct)) from (
            select d.learner_id learner, count(*) done, count(*) filter(where (d.event->>'Correct')::boolean) correct
            from public.device_attempts d join members m on m.id=d.learner_id
            where (a.learners is null or d.learner_id=any(a.learners)) and d.event->>'Kind'='answer'
              and coalesce((d.event->>'FirstTry')::boolean,false) and (d.event->>'Topic')::int=a.topic
              and (d.event->>'Difficulty')::int=a.difficulty and d.recorded_at>=a.created_at and d.recorded_at<a.due_on+1
            group by 1) q),'[]'::jsonb))
        order by a.due_on desc,a.created_at desc) from public.assignments a where a.class_id=room),'[]'::jsonb),
      'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,
          'learners',to_jsonb(array(select x from unnest(g.learners) x where x in (select id from members)))) order by g.created_at)
        from private.class_groups g where g.class_id=room),'[]'::jsonb),
      'focus',coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at desc)
        from private.focus_rows(array(select id from members)) f),'[]'::jsonb),
      'feed',coalesce((select jsonb_agg(to_jsonb(f) order by f.seen desc) from feed f),'[]'::jsonb)
    )
  );
end $$;
create function public.class_overview(room uuid, days int) returns jsonb language sql set search_path='' as $$
  select private.class_overview(room,days)
$$;

-- The single-learner report keeps every earlier field and adds statistics by operation,
-- difficulty, topic level and day, plus focus history.
create or replace function private.learning_report(learner uuid, days int) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_adult();
  if not private.can_read(learner) then raise exception 'You do not have access to this student' using errcode='42501'; end if;
  if days is null or days not in (7,30,90) then raise exception 'Choose a reporting period'; end if;
  return (
    with events as (
      select event e, recorded_at from public.device_attempts where learner_id=learner and recorded_at >= now()-make_interval(days=>days)
    ), answers as (
      select e, recorded_at, (e->>'Correct')::boolean correct, (e->>'FirstTry')::boolean first_try,
        coalesce(e->>'Independent','false')='true' independent,
        substring(e->>'Fact' from '[0-9] ?([-+*/])') op, coalesce((e->>'Difficulty')::int,0) difficulty
      from events where e->>'Kind' in ('answer','activity_answer')
    ), topics as (
      select (e->>'Topic')::int topic, count(*) filter(where first_try) questions,
        count(*) filter(where first_try and correct) first_correct, count(*) filter(where not correct) mistakes
      from answers group by 1
    ), skills as (
      select (e->>'Topic')::int topic, difficulty, count(*) filter(where first_try) questions,
        count(*) filter(where first_try and correct) first_correct, count(*) filter(where not correct) mistakes
      from answers where e->>'Kind'='answer' group by 1,2
    ), operations as (
      select op, count(*) filter(where first_try) questions, count(*) filter(where first_try and correct) first_correct,
        count(*) filter(where not correct) mistakes
      from answers where op is not null group by 1
    ), levels as (
      select difficulty, count(*) filter(where first_try) questions, count(*) filter(where first_try and correct) first_correct
      from answers where e->>'Kind'='answer' group by 1
    ), daily as (
      select (recorded_at at time zone 'UTC')::date as day, count(*) answers, count(*) filter(where correct) correct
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
      'median_seconds',(select percentile_cont(.5) within group(order by (e->>'Seconds')::numeric) from answers
        where first_try and correct and (e->>'Seconds')::numeric>0 and (e->>'Seconds')::numeric<=180),
      'last_seen',(select max(recorded_at) from public.device_attempts where learner_id=learner),
      'topics',coalesce((select jsonb_agg(to_jsonb(topics) order by topic) from topics),'[]'::jsonb),
      'skills',coalesce((select jsonb_agg(to_jsonb(skills) order by topic,difficulty) from skills),'[]'::jsonb),
      'operations',coalesce((select jsonb_agg(to_jsonb(operations) order by op) from operations),'[]'::jsonb),
      'levels',coalesce((select jsonb_agg(to_jsonb(levels) order by difficulty) from levels),'[]'::jsonb),
      'daily',coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily),'[]'::jsonb),
      'repeated',coalesce((select jsonb_agg(to_jsonb(m) order by m.mistakes desc,m.fact) from mistakes m),'[]'::jsonb),
      'sessions',coalesce((select jsonb_agg(to_jsonb(recent) order by last_seen desc) from recent),'[]'::jsonb),
      'runs',coalesce((select jsonb_agg(to_jsonb(runs) || jsonb_build_object('title',a.title,'total',jsonb_array_length(a.questions)) order by runs.last_seen desc)
        from runs join private.class_activities a on a.id::text=runs.activity
        join public.classrooms c on c.id=a.class_id where private.owns(learner) or c.teacher_id=auth.uid()),'[]'::jsonb),
      'focus',coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at desc) from private.focus_rows(array[learner]) f),'[]'::jsonb)
    )
  );
end $$;

-- Portal state adds the adult role, focus permission, groups and focus plans. Parents only
-- see activities and assignments that reach one of their learners, without other targets.
create or replace function private.portal_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  return jsonb_build_object(
    'username',(select username from public.accounts where id=who),
    'role',(select portal_role from public.accounts where id=who),
    'learners',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'nickname',l.nickname,'owner',l.owner_id=who,'comparisons',l.comparisons,
      'focus_allowed',l.focus_allowed,'login',case when l.owner_id=who then a.username end) order by l.nickname,l.id)
      from public.learners l left join private.student_logins s on s.learner_id=l.id left join public.accounts a on a.id=s.account_id
      where private.can_read(l.id)),'[]'::jsonb),
    'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'owner',c.teacher_id=who,'teacher',a.username,
      'size',(select count(*) from public.class_members m where m.class_id=c.id)) order by c.name,c.id)
      from public.classrooms c join public.accounts a on a.id=c.teacher_id where private.in_class(c.id)),'[]'::jsonb),
    'members',coalesce((select jsonb_agg(to_jsonb(m)) from public.class_members m join public.classrooms c on c.id=m.class_id
      where c.teacher_id=who or private.owns(m.learner_id)),'[]'::jsonb),
    'accesses',coalesce((select jsonb_agg(jsonb_build_object('learner',a.learner_id,'adult',a.adult_id,'username',u.username,'kind',a.access_role))
      from public.learner_access a join public.accounts u on u.id=a.adult_id where private.owns(a.learner_id)),'[]'::jsonb),
    'activities',coalesce((select jsonb_agg(case when c.teacher_id=who then to_jsonb(a) else to_jsonb(a)-'learners' end
        || jsonb_build_object('room',c.name) order by a.created_at desc)
      from private.class_activities a join public.classrooms c on c.id=a.class_id
      where c.teacher_id=who or (private.in_class(c.id) and (a.learners is null
        or exists(select 1 from unnest(a.learners) x where private.owns(x))))),'[]'::jsonb),
    'assignments',coalesce((select jsonb_agg(case when c.teacher_id=who then to_jsonb(a) else to_jsonb(a)-'learners' end order by a.due_on)
      from public.assignments a join public.classrooms c on c.id=a.class_id
      where c.teacher_id=who or (private.in_class(c.id) and (a.learners is null
        or exists(select 1 from unnest(a.learners) x where private.owns(x))))),'[]'::jsonb),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'class_id',g.class_id,'name',g.name,'learners',g.learners) order by g.created_at)
      from private.class_groups g join public.classrooms c on c.id=g.class_id where c.teacher_id=who),'[]'::jsonb),
    'focus',coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at desc)
      from private.focus_rows(array(select l.id from public.learners l where private.can_read(l.id))) f
      where f.status in ('active','paused') or f.created_at>=now()-interval '60 days'),'[]'::jsonb)
  );
end $$;

-- Helpers that skip caller checks stay private to security-definer functions.
revoke execute on function private.class_learners(uuid,uuid[]), private.focus_rows(uuid[]) from public, anon, authenticated;
revoke execute on function private.set_portal_role(text), private.require_teacher(uuid), private.save_group(uuid,uuid,text,uuid[]),
  private.delete_group(uuid), private.publish_targeted_activity(uuid,text,jsonb,uuid[]), private.assign_practice(uuid,int,int,int,date,uuid[]),
  private.remove_assignment(uuid), private.set_focus_allowed(uuid,boolean), private.assign_focus(uuid[],int,int,int,int,date),
  private.stop_focus(uuid), private.student_focus(uuid), private.class_overview(uuid,int),
  public.set_portal_role(text), public.save_group(uuid,uuid,text,uuid[]), public.delete_group(uuid),
  public.publish_activity(uuid,text,jsonb,uuid[]), public.assign_practice(uuid,int,int,int,date,uuid[]), public.remove_assignment(uuid),
  public.set_focus_allowed(uuid,boolean), public.assign_focus(uuid[],int,int,int,int,date), public.stop_focus(uuid),
  public.student_focus(uuid), public.class_overview(uuid,int) from public, anon;
grant execute on function private.set_portal_role(text), private.require_teacher(uuid), private.save_group(uuid,uuid,text,uuid[]),
  private.delete_group(uuid), private.publish_targeted_activity(uuid,text,jsonb,uuid[]), private.assign_practice(uuid,int,int,int,date,uuid[]),
  private.remove_assignment(uuid), private.set_focus_allowed(uuid,boolean), private.assign_focus(uuid[],int,int,int,int,date),
  private.stop_focus(uuid), private.student_focus(uuid), private.class_overview(uuid,int),
  public.set_portal_role(text), public.save_group(uuid,uuid,text,uuid[]), public.delete_group(uuid),
  public.publish_activity(uuid,text,jsonb,uuid[]), public.assign_practice(uuid,int,int,int,date,uuid[]), public.remove_assignment(uuid),
  public.set_focus_allowed(uuid,boolean), public.assign_focus(uuid[],int,int,int,int,date), public.stop_focus(uuid),
  public.student_focus(uuid), public.class_overview(uuid,int) to authenticated;
