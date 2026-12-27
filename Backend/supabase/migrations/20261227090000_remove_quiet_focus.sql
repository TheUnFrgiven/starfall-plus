-- Quiet focus is removed. Teacher work already reaches every question inside the game through the queue,
-- and topic assignments do what focus did. Parents, who could only use focus, now set topic assignments
-- for their own children without a group: such an assignment belongs to one learner and its creator.
--
-- Answers the game once tagged with a focus plan keep their tag inside the event; nothing reads it now.
-- Older game builds still ask student_focus every few minutes, so it stays and always answers "none".

drop function public.assign_focus(uuid[],int,int,int,int,date,boolean);
drop function private.assign_focus(uuid[],int,int,int,int,date,boolean);
drop function public.stop_focus(uuid);
drop function private.stop_focus(uuid);
drop function public.set_focus_allowed(uuid,boolean);
drop function private.set_focus_allowed(uuid,boolean);

-- Topic assignments for one learner, set by an adult who owns that learner.
alter table public.assignments alter column class_id drop not null,
  add column learner_id uuid references public.learners(id) on delete cascade,
  add column created_by uuid references public.accounts(id) on delete cascade;
update public.assignments a set created_by=c.teacher_id from public.classrooms c where c.id=a.class_id and a.created_by is null;
alter table public.assignments add constraint assignments_class_or_learner
  check ((class_id is null) = (learner_id is not null) and (learner_id is null or created_by is not null));
create index assignments_learner on public.assignments(learner_id) where learner_id is not null;

create or replace function private.assign_practice(room uuid, skill int, level int, amount int, due date, members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); result uuid; x uuid;
begin
  if skill is null or skill not between 0 and 13 or level is null or level not between 0 and 2
    or amount is null or amount not between 1 and 100 then raise exception 'Check the topic, difficulty and number of questions'; end if;
  if due is null or due < current_date then raise exception 'Choose a due date from today onwards'; end if;
  if room is not null then
    perform private.require_teacher(room);
    insert into public.assignments(class_id,topic,difficulty,target,due_on,learners,created_by)
      values(room,skill,level,amount,due,private.class_learners(room,members),who) returning id into result;
    return result;
  end if;
  -- Without a group: one assignment for each chosen learner the adult owns.
  if members is null or cardinality(members)=0 then raise exception 'Choose at least one student'; end if;
  if cardinality(members)>50 then raise exception 'Choose fewer students'; end if;
  foreach x in array array(select distinct m from unnest(members) m where m is not null) loop
    if not private.owns(x) then raise exception 'Only the parent can set work for this child' using errcode='42501'; end if;
    insert into public.assignments(learner_id,topic,difficulty,target,due_on,learners,created_by)
      values(x,skill,level,amount,due,array[x],who) returning id into result;
  end loop;
  return result;
end $$;

create or replace function private.remove_assignment(assignment uuid) returns void language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  delete from public.assignments a
    where a.id=assignment and (
      exists(select 1 from public.classrooms c where c.id=a.class_id and c.teacher_id=who)
      or (a.class_id is null and (a.created_by=who or private.owns(a.learner_id))));
  if not found then raise exception 'Only the adult who set this work can remove it' using errcode='42501'; end if;
end $$;

create or replace function private.learner_queue(learner uuid) returns table(
  kind text, id uuid, owner uuid, teacher text, title text, topic int, difficulty int, intensity int,
  total int, done int, queue_at timestamptz, ends_on date, questions jsonb, run text, stage int
) language sql stable security definer set search_path='' as $$
  select * from (
    select 'set'::text, a.id, c.teacher_id, t.username, a.title, null::int, null::int, null::int,
      jsonb_array_length(a.questions), coalesce(r.next,0), a.created_at, null::date, a.questions, r.session, coalesce(r.next,0)
    from private.class_activities a
    join public.class_members m on m.class_id=a.class_id and m.learner_id=learner
    join public.classrooms c on c.id=a.class_id
    join public.accounts t on t.id=c.teacher_id
    left join lateral (
      select d.event->>'Session' session, max((d.event->>'Stage')::int)+1 next
      from public.device_attempts d
      where d.learner_id=learner and d.event->>'Kind'='activity_answer' and d.event->>'Activity'=a.id::text
      group by 1 order by 2 desc, max(d.recorded_at) desc limit 1
    ) r on true
    where not a.archived and (a.learners is null or learner=any(a.learners))
      and coalesce(r.next,0) < jsonb_array_length(a.questions)
    union all
    select 'topic', a.id, c.teacher_id, t.username, null, a.topic, a.difficulty, null,
      a.target, coalesce(p.done,0), a.created_at, a.due_on, null, null, null
    from public.assignments a
    join public.class_members m on m.class_id=a.class_id and m.learner_id=learner
    join public.classrooms c on c.id=a.class_id
    join public.accounts t on t.id=c.teacher_id
    left join lateral (
      select count(*)::int done from public.device_attempts d
      where d.learner_id=learner and d.event->>'Kind'='answer' and coalesce((d.event->>'FirstTry')::boolean,false)
        and (d.event->>'Topic')::int=a.topic and (d.event->>'Difficulty')::int=a.difficulty
        and d.recorded_at>=a.created_at and d.recorded_at<a.due_on+1
    ) p on true
    where (a.learners is null or learner=any(a.learners)) and a.due_on>=current_date and coalesce(p.done,0)<a.target
    union all
    select 'topic', a.id, a.created_by, t.username, null, a.topic, a.difficulty, null,
      a.target, coalesce(p.done,0), a.created_at, a.due_on, null, null, null
    from public.assignments a
    join public.accounts t on t.id=a.created_by
    left join lateral (
      select count(*)::int done from public.device_attempts d
      where d.learner_id=learner and d.event->>'Kind'='answer' and coalesce((d.event->>'FirstTry')::boolean,false)
        and (d.event->>'Topic')::int=a.topic and (d.event->>'Difficulty')::int=a.difficulty
        and d.recorded_at>=a.created_at and d.recorded_at<a.due_on+1
    ) p on true
    where a.learner_id=learner and a.due_on>=current_date and coalesce(p.done,0)<a.target
  ) q(kind, id, owner, teacher, title, topic, difficulty, intensity, total, done, queue_at, ends_on, questions, run, stage)
  order by q.queue_at, q.id
$$;

-- Older game builds still ask for one focus plan. There is none any more.
create or replace function private.student_focus(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return jsonb_build_object('id','');
end $$;

create or replace function private.class_report(room uuid, since timestamptz, until timestamptz, zone text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_teacher(room);
  zone := private.report_range(since, until, zone);
  return (
    with members as (
      select m.learner_id id, l.nickname, m.joined_at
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
          'id',m.id,'nickname',m.nickname,'joined_at',m.joined_at,'last_seen',lp.last_seen,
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
      'feed',coalesce((select jsonb_agg(to_jsonb(f) order by f.seen desc) from feed f),'[]'::jsonb)
    )
  );
end $$;

create or replace function private.learner_report(learner uuid, since timestamptz, until timestamptz, zone text) returns jsonb language plpgsql security definer set search_path='' as $$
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
        join public.classrooms c on c.id=a.class_id where private.owns(learner) or c.teacher_id=auth.uid()),'[]'::jsonb)
    )
  );
end $$;

create or replace function private.mistake_log(learner uuid, since timestamptz, until timestamptz) returns jsonb language plpgsql security definer set search_path='' as $$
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
        select case when e->>'Kind'='activity_answer' then 'activity'
          when e->>'Mode'='topic' then 'topic' else 'adventure' end k, count(*) n from wrong group by 1) c),
      'items',coalesce((select jsonb_agg(jsonb_build_object(
          'seen',s.seen,'kind',s.e->>'Kind','fact',left(s.e->>'Fact',80),'value',s.e->'Value',
          'topic',(s.e->>'Topic')::int,'difficulty',coalesce((s.e->>'Difficulty')::int,0),'mode',s.e->>'Mode',
          'first_try',coalesce((s.e->>'FirstTry')::boolean,false),'hint',s.e->>'Hint'='true','model',s.e->>'Model'='true',
          'input',s.e->>'InputMode','stage',s.e->'Stage',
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
          select a.id, a.due_on, a.target from public.assignments a left join public.classrooms c on c.id=a.class_id
          where s.e->>'Kind'='answer'
            and (a.learner_id=learner or ((c.teacher_id=who or family) and (a.learners is null or learner=any(a.learners))
              and exists(select 1 from public.class_members m where m.class_id=a.class_id and m.learner_id=learner)))
            and a.topic=(s.e->>'Topic')::int and a.difficulty=coalesce((s.e->>'Difficulty')::int,0)
            and s.seen>=a.created_at and s.seen<a.due_on+1
          order by a.due_on limit 1
        ) asg on true),'[]'::jsonb)
    )
  );
end $$;

create or replace function private.assignment_mistakes(assignment uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.assignments;
begin
  select * into a from public.assignments where id=assignment;
  if a.id is null then raise exception 'This assignment was not found'; end if;
  if a.class_id is null then
    if not private.can_read(a.learner_id) then raise exception 'You do not have access to this student' using errcode='42501'; end if;
  else
    perform private.require_teacher(a.class_id);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('learner',d.learner_id,'seen',d.recorded_at,'fact',left(d.event->>'Fact',80),
      'value',d.event->'Value','first_try',coalesce((d.event->>'FirstTry')::boolean,false),
      'hint',d.event->>'Hint'='true','model',d.event->>'Model'='true','mode',d.event->>'Mode') order by d.recorded_at desc)
    from (
      select d.* from public.device_attempts d
      where (d.learner_id=a.learner_id or (a.class_id is not null and (a.learners is null or d.learner_id=any(a.learners))
        and exists(select 1 from public.class_members m where m.learner_id=d.learner_id and m.class_id=a.class_id))) and d.event->>'Kind'='answer'
        and not coalesce((d.event->>'Correct')::boolean,false)
        and (d.event->>'Topic')::int=a.topic and coalesce((d.event->>'Difficulty')::int,0)=a.difficulty
        and d.recorded_at>=a.created_at and d.recorded_at<a.due_on+1
      order by d.recorded_at desc limit 1000
    ) d
  ),'[]'::jsonb);
end $$;

create or replace function private.portal_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  return jsonb_build_object(
    'username',(select username from public.accounts where id=who),
    'role',(select portal_role from public.accounts where id=who),
    'learners',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'nickname',l.nickname,'owner',l.owner_id=who,'comparisons',l.comparisons,
      'login',case when l.owner_id=who then a.username end,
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
      from private.class_groups g join public.classrooms c on c.id=g.class_id where c.teacher_id=who),'[]'::jsonb)
  );
end $$;

create or replace function private.link_student_login(account uuid, learner uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if account is null or learner is null
    or not exists(select 1 from public.learners where id = learner)
    or exists(select 1 from private.student_logins s where s.account_id = account or s.learner_id = learner) then
    return;
  end if;
  update public.accounts set is_student = true, portal_role = null where id = account;
  if not found then return; end if;
  insert into private.student_logins(account_id, learner_id) values(account, learner);
  -- Remove the empty profile made for an ordinary account, but never one with any recorded use.
  delete from public.learners l
  where l.owner_id = account and l.claim_code is null
    and not exists(select 1 from public.device_attempts x where x.learner_id = l.id)
    and not exists(select 1 from public.verified_attempts x where x.learner_id = l.id)
    and not exists(select 1 from public.game_snapshots x where x.learner_id = l.id)
    and not exists(select 1 from public.class_members x where x.learner_id = l.id)
    and not exists(select 1 from public.learner_access x where x.learner_id = l.id)
    and not exists(select 1 from private.challenges x where x.learner_id = l.id)
    and not exists(select 1 from public.assignments x where x.learner_id = l.id);
end $$;

drop function private.focus_rows(uuid[]);
drop index public.device_attempts_focus;
drop table private.focus_plans;
alter table public.learners drop column focus_allowed;
