-- Reports for any date range, evidence of every wrong answer, and parent email invitations
-- for teacher-made accounts. The 7/30/90-day reports keep working and now share the range code.

-- A report range is [since, until). The browser sends its local day boundaries and time zone,
-- so a single chosen day is one local calendar day.
create function private.report_range(since timestamptz, until timestamptz, zone text) returns text language plpgsql stable security definer set search_path='' as $$
begin
  if since is null or until is null or until <= since then raise exception 'Choose a start and end date'; end if;
  if until - since > interval '367 days' then raise exception 'Choose a period of at most one year'; end if;
  if until > now() + interval '2 days' then raise exception 'Choose dates up to today'; end if;
  if zone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then return 'UTC'; end if;
  return zone;
end $$;

create function private.class_report(room uuid, since timestamptz, until timestamptz, zone text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_teacher(room);
  zone := private.report_range(since, until, zone);
  return (
    with members as (
      select m.learner_id id, l.nickname, l.focus_allowed, m.joined_at
      from public.class_members m join public.learners l on l.id=m.learner_id where m.class_id=room
    ), events as (
      select d.learner_id learner, d.event e, d.recorded_at seen
      from public.device_attempts d join members m on m.id=d.learner_id where d.recorded_at>=since and d.recorded_at<until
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
        count(distinct (seen at time zone zone)::date) days_active,
        percentile_cont(.5) within group(order by seconds) filter(where first_try and correct and seconds>0 and seconds<=180) median_seconds
      from answers group by learner
    ), help as (
      select learner, count(*) help from events where e->>'Kind'='help' group by 1
    ), played as (
      select learner, count(*) sessions, coalesce(sum(seconds),0) seconds from sessions group by 1
    ), trend as (
      -- The last 7 days of the chosen range against the 7 days before them.
      select d.learner_id learner,
        count(*) filter(where d.recorded_at>=until-interval '7 days') recent_first,
        count(*) filter(where d.recorded_at>=until-interval '7 days' and (d.event->>'Correct')::boolean) recent_correct,
        count(*) filter(where d.recorded_at<until-interval '7 days') previous_first,
        count(*) filter(where d.recorded_at<until-interval '7 days' and (d.event->>'Correct')::boolean) previous_correct
      from public.device_attempts d join members m on m.id=d.learner_id
      where d.recorded_at>=until-interval '14 days' and d.recorded_at<until and d.event->>'Kind' in ('answer','activity_answer')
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
          where r.last_seen>=since and r.last_seen<until order by r.last_seen desc limit 40)
      ) u order by seen desc limit 40
    )
    select jsonb_build_object(
      'since',since,'until',until,'zone',zone,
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
          'progress',coalesce((select jsonb_agg(jsonb_build_object('learner',q.learner,'done',q.done,'correct',q.correct,'mistakes',q.mistakes)) from (
            select d.learner_id learner, count(*) filter(where coalesce((d.event->>'FirstTry')::boolean,false)) done,
              count(*) filter(where coalesce((d.event->>'FirstTry')::boolean,false) and (d.event->>'Correct')::boolean) correct,
              count(*) filter(where not coalesce((d.event->>'Correct')::boolean,false)) mistakes
            from public.device_attempts d join members m on m.id=d.learner_id
            where (a.learners is null or d.learner_id=any(a.learners)) and d.event->>'Kind'='answer'
              and (d.event->>'Topic')::int=a.topic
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

create or replace function private.class_overview(room uuid, days int) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if days is null or days not in (7,30,90) then raise exception 'Choose a reporting period'; end if;
  return private.class_report(room, now()-make_interval(days=>days), now()+interval '1 minute', 'UTC');
end $$;
create function public.class_report(room uuid, since timestamptz, until timestamptz, zone text default 'UTC') returns jsonb language sql set search_path='' as $$
  select private.class_report(room,since,until,zone)
$$;

-- The single-learner report for a range keeps every field of learning_report.
create function private.learner_report(learner uuid, since timestamptz, until timestamptz, zone text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_adult();
  if not private.can_read(learner) then raise exception 'You do not have access to this student' using errcode='42501'; end if;
  zone := private.report_range(since, until, zone);
  return (
    with events as (
      select event e, recorded_at from public.device_attempts where learner_id=learner and recorded_at>=since and recorded_at<until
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
      select (recorded_at at time zone zone)::date as day, count(*) answers, count(*) filter(where correct) correct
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
      'since',since,'until',until,'zone',zone,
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

create or replace function private.learning_report(learner uuid, days int) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if days is null or days not in (7,30,90) then raise exception 'Choose a reporting period'; end if;
  return private.learner_report(learner, now()-make_interval(days=>days), now()+interval '1 minute', 'UTC');
end $$;
create function public.learner_report(learner uuid, since timestamptz, until timestamptz, zone text default 'UTC') returns jsonb language sql set search_path='' as $$
  select private.learner_report(learner,since,until,zone)
$$;

-- Every wrong answer the learner gave, newest first, with the submitted value and where it happened:
-- a class question set, a topic assignment, quiet focus, topic practice or the adventure.
-- since null means all recorded history. Activity titles from classes the reader cannot see stay hidden.
create function private.mistake_log(learner uuid, since timestamptz, until timestamptz) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); family boolean;
begin
  if not private.can_read(learner) then raise exception 'You do not have access to this student' using errcode='42501'; end if;
  -- Parents and linked adults see every class's labels; a teacher sees labels from their own classes.
  family := private.owns(learner) or exists(select 1 from public.learner_access x where x.learner_id=learner and x.adult_id=who);
  if since is not null and until is not null and until <= since then raise exception 'Choose a start and end date'; end if;
  return (
    with wrong as (
      select d.id, d.recorded_at seen, d.event e from public.device_attempts d
      where d.learner_id=learner and d.event->>'Kind' in ('answer','activity_answer')
        and not coalesce((d.event->>'Correct')::boolean,false)
        and (since is null or d.recorded_at>=since) and (until is null or d.recorded_at<until)
    ), shown as (
      select * from wrong order by seen desc, id limit 500
    )
    select jsonb_build_object(
      'total',(select count(*) from wrong),
      'shown',(select count(*) from shown),
      'contexts',(select coalesce(jsonb_object_agg(k,n),'{}'::jsonb) from (
        select case when e->>'Kind'='activity_answer' then 'activity' when nullif(e->>'Focus','') is not null then 'focus'
          when e->>'Mode'='topic' then 'topic' else 'adventure' end k, count(*) n from wrong group by 1) c),
      'items',coalesce((select jsonb_agg(jsonb_build_object(
          'seen',s.seen,'kind',s.e->>'Kind','fact',left(s.e->>'Fact',80),'value',s.e->'Value',
          'topic',(s.e->>'Topic')::int,'difficulty',coalesce((s.e->>'Difficulty')::int,0),'mode',s.e->>'Mode',
          'first_try',coalesce((s.e->>'FirstTry')::boolean,false),'hint',s.e->>'Hint'='true','model',s.e->>'Model'='true',
          'input',s.e->>'InputMode','stage',s.e->'Stage','focus',nullif(s.e->>'Focus','') is not null,
          'activity',act.id,'activity_title',act.title,'room',act.room,
          'assignment',asg.id,'assignment_due',asg.due_on,'assignment_target',asg.target)
        order by s.seen desc, s.id)
        from shown s
        left join lateral (
          select a.id, a.title, c.name room from private.class_activities a join public.classrooms c on c.id=a.class_id
          where s.e->>'Kind'='activity_answer' and a.id::text=s.e->>'Activity'
            and (c.teacher_id=who or family)
        ) act on true
        left join lateral (
          select a.id, a.due_on, a.target from public.assignments a join public.class_members m on m.class_id=a.class_id and m.learner_id=learner
          join public.classrooms c on c.id=a.class_id
          where s.e->>'Kind'='answer' and (a.learners is null or learner=any(a.learners))
            and a.topic=(s.e->>'Topic')::int and a.difficulty=coalesce((s.e->>'Difficulty')::int,0)
            and s.seen>=a.created_at and s.seen<a.due_on+1 and (c.teacher_id=who or family)
          order by a.due_on limit 1
        ) asg on true),'[]'::jsonb)
    )
  );
end $$;
create function public.mistake_log(learner uuid, since timestamptz default null, until timestamptz default null) returns jsonb language sql set search_path='' as $$
  select private.mistake_log(learner,since,until)
$$;

-- Every answer in a question set by the students who can see it, grouped by run, for the class teacher.
create function private.activity_answers(activity uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare room uuid; targets uuid[];
begin
  select a.class_id, a.learners into room, targets from private.class_activities a where a.id=activity;
  if room is null then raise exception 'This question set was not found'; end if;
  perform private.require_teacher(room);
  return coalesce((
    select jsonb_agg(jsonb_build_object('learner',r.learner,'session',r.session,'started',r.started,'finished',r.finished,
      'answers',r.answers) order by r.learner, r.started)
    from (
      select d.learner_id learner, d.event->>'Session' session, min(d.recorded_at) started, max(d.recorded_at) finished,
        jsonb_agg(jsonb_build_object('stage',(d.event->>'Stage')::int,'fact',d.event->>'Fact','value',d.event->'Value',
          'correct',coalesce((d.event->>'Correct')::boolean,false),'seconds',d.event->'Seconds','seen',d.recorded_at)
          order by (d.event->>'Stage')::int) answers
      from public.device_attempts d join public.class_members m on m.learner_id=d.learner_id and m.class_id=room
      where d.event->>'Kind'='activity_answer' and d.event->>'Activity'=activity::text
      group by 1,2
    ) r
  ),'[]'::jsonb);
end $$;
create function public.activity_answers(activity uuid) returns jsonb language sql set search_path='' as $$
  select private.activity_answers(activity)
$$;

-- Wrong answers on an assignment's topic and level while it was open, for its class teacher.
create function private.assignment_mistakes(assignment uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.assignments;
begin
  select * into a from public.assignments where id=assignment;
  if a.id is null then raise exception 'This assignment was not found'; end if;
  perform private.require_teacher(a.class_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object('learner',d.learner_id,'seen',d.recorded_at,'fact',left(d.event->>'Fact',80),
      'value',d.event->'Value','first_try',coalesce((d.event->>'FirstTry')::boolean,false),
      'hint',d.event->>'Hint'='true','model',d.event->>'Model'='true','mode',d.event->>'Mode',
      'focus',nullif(d.event->>'Focus','') is not null) order by d.recorded_at desc)
    from (
      select d.* from public.device_attempts d join public.class_members m on m.learner_id=d.learner_id and m.class_id=a.class_id
      where (a.learners is null or d.learner_id=any(a.learners)) and d.event->>'Kind'='answer'
        and not coalesce((d.event->>'Correct')::boolean,false)
        and (d.event->>'Topic')::int=a.topic and coalesce((d.event->>'Difficulty')::int,0)=a.difficulty
        and d.recorded_at>=a.created_at and d.recorded_at<a.due_on+1
      order by d.recorded_at desc limit 1000
    ) d
  ),'[]'::jsonb);
end $$;
create function public.assignment_mistakes(assignment uuid) returns jsonb language sql set search_path='' as $$
  select private.assignment_mistakes(assignment)
$$;

-- Parent invitations. The teacher types a parent's email for a teacher-made account; the gateway
-- emails a link carrying the account's parent code. The address is kept only until a parent
-- takes the account over, so the teacher can see where an invitation went. Children's emails
-- are never collected.
create table private.parent_invites (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  sent_by uuid not null references auth.users(id) on delete cascade,
  email text not null check(length(email) between 6 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','sent','failed'))
);
alter table private.parent_invites enable row level security;
create index parent_invites_learner on private.parent_invites(learner_id, created_at desc);
create index parent_invites_sender on private.parent_invites(sent_by, created_at desc);

create function private.forget_invites() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.claim_code is not null and new.claim_code is null then delete from private.parent_invites where learner_id=new.id; end if;
  return new;
end $$;
create trigger learner_claimed after update of claim_code on public.learners for each row execute function private.forget_invites();

-- Gateway only: check the caller manages each account and record the invitations.
-- Returns what the email needs. At most 3 invitations per student and 200 per teacher a day.
create function public.parent_invites_prepare(adult uuid, items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; learner uuid; mail text; result jsonb := '[]'::jsonb; info record; invite uuid;
begin
  if jsonb_typeof(items)<>'array' or jsonb_array_length(items) not between 1 and 60 then raise exception 'Send 1 to 60 invitations at a time'; end if;
  if (select count(*) from private.parent_invites where sent_by=adult and created_at>now()-interval '1 day') + jsonb_array_length(items) > 200 then
    raise exception 'Daily invitation limit reached. Try again tomorrow or print the parent codes.' using errcode='P0001';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    learner := (item->>'learner')::uuid;
    mail := lower(trim(coalesce(item->>'email','')));
    select l.id, l.nickname, l.claim_code, (select c.name from public.class_members m join public.classrooms c on c.id=m.class_id
        where m.learner_id=l.id and c.teacher_id=adult order by m.joined_at limit 1) room,
      (select username from public.accounts where id=adult) teacher
      into info from public.learners l join auth.users u on u.id=l.owner_id
      where l.id=learner and l.owner_id=adult and l.claim_code is not null and u.email_confirmed_at is not null;
    if info.id is null then raise exception 'Only the teacher who created this account can invite its parent' using errcode='42501'; end if;
    if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(mail) not between 6 and 254 or mail like '%@students.starfall.invalid' then
      result := result || jsonb_build_array(jsonb_build_object('learner',learner,'error','email'));
      continue;
    end if;
    if (select count(*) from private.parent_invites where learner_id=learner and created_at>now()-interval '1 day') >= 3 then
      result := result || jsonb_build_array(jsonb_build_object('learner',learner,'error','limit'));
      continue;
    end if;
    insert into private.parent_invites(learner_id,sent_by,email) values(learner,adult,mail) returning id into invite;
    result := result || jsonb_build_array(jsonb_build_object('learner',learner,'invite',invite,'email',mail,'nickname',info.nickname,
      'code',info.claim_code,'room',info.room,'teacher',info.teacher));
  end loop;
  return result;
end $$;

create function public.parent_invites_mark(adult uuid, sent uuid[], failed uuid[]) returns void language sql security definer set search_path='' as $$
  update private.parent_invites set status=case when id=any(coalesce(sent,'{}')) then 'sent' else 'failed' end
  where sent_by=adult and (id=any(coalesce(sent,'{}')) or id=any(coalesce(failed,'{}')));
$$;

-- The managing teacher sees the latest invitation for each account, with a masked address.
create function private.mask_email(mail text) returns text language sql immutable set search_path='' as $$
  select left(split_part(mail,'@',1),2) || '••••@' || split_part(mail,'@',2)
$$;

create or replace function private.portal_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  return jsonb_build_object(
    'username',(select username from public.accounts where id=who),
    'role',(select portal_role from public.accounts where id=who),
    'learners',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'nickname',l.nickname,'owner',l.owner_id=who,'comparisons',l.comparisons,
      'focus_allowed',l.focus_allowed,'login',case when l.owner_id=who then a.username end,
      'managed',l.claim_code is not null,'claim_code',case when l.owner_id=who then l.claim_code end,
      'invite',case when l.owner_id=who then (select jsonb_build_object('email',private.mask_email(i.email),'at',i.created_at,'status',i.status)
        from private.parent_invites i where i.learner_id=l.id order by i.created_at desc limit 1) end) order by l.nickname,l.id)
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

revoke execute on function private.report_range(timestamptz,timestamptz,text), private.forget_invites(), private.mask_email(text),
  public.parent_invites_prepare(uuid,jsonb), public.parent_invites_mark(uuid,uuid[],uuid[]) from public, anon, authenticated;
revoke execute on function private.class_report(uuid,timestamptz,timestamptz,text), private.learner_report(uuid,timestamptz,timestamptz,text),
  private.mistake_log(uuid,timestamptz,timestamptz), private.activity_answers(uuid), private.assignment_mistakes(uuid),
  public.class_report(uuid,timestamptz,timestamptz,text), public.learner_report(uuid,timestamptz,timestamptz,text),
  public.mistake_log(uuid,timestamptz,timestamptz), public.activity_answers(uuid), public.assignment_mistakes(uuid) from public, anon;
grant execute on function private.class_report(uuid,timestamptz,timestamptz,text), private.learner_report(uuid,timestamptz,timestamptz,text),
  private.mistake_log(uuid,timestamptz,timestamptz), private.activity_answers(uuid), private.assignment_mistakes(uuid),
  public.class_report(uuid,timestamptz,timestamptz,text), public.learner_report(uuid,timestamptz,timestamptz,text),
  public.mistake_log(uuid,timestamptz,timestamptz), public.activity_answers(uuid), public.assignment_mistakes(uuid) to authenticated;
grant execute on function public.parent_invites_prepare(uuid,jsonb), public.parent_invites_mark(uuid,uuid[],uuid[]) to service_role;
