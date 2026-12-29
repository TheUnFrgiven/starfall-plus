-- Keep old attempts and queued difficulty 2 work readable. Only new work uses the two current levels.
alter table public.assignments drop constraint assignments_topic_check;
alter table public.assignments add constraint assignments_topic_check check (topic between 0 and 24);

create or replace function private.assign_practice(room uuid, skill int, level int, amount int, due date, members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); result uuid; x uuid;
begin
  if skill is null or skill not between 0 and 24 or level is null or level not between 0 and 1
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
  if (event->>'Topic')::int not between 0 and 24 or (event->>'Difficulty')::int not between 0 and 2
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
    event := event || jsonb_build_object('Correct',value=expected,'Independent',value=expected and not (event->>'Hint')::boolean and not (event->>'Model')::boolean,'Fact',a::text || ' ' || (q->>'op') || ' ' || b::text,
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

-- Server-graded comparisons still use arithmetic topics.
create or replace function private.new_challenge(learner uuid,topic int,difficulty int) returns jsonb language plpgsql security definer set search_path='' as $$
declare a int; b int; answer int; total int; family int; lim int; op text:='+'; prompt text; missing boolean:=false; question_id uuid;
begin perform private.require_adult(); if not private.owns(learner) then raise exception 'Not allowed' using errcode='42501'; end if;
 if topic not between 0 and 13 or difficulty not between 0 and 1 then raise exception 'Invalid topic or difficulty'; end if;
 if (select count(*) from private.challenges c where c.learner_id=learner and issued_at>now()-interval '1 minute')>=30 then raise exception 'Take a short break before another question'; end if;
 lim:=case difficulty when 0 then 10 when 1 then 20 else 100 end;
 family:=case topic when 5 then floor(random()*4)::int when 1 then 1 when 3 then 2 when 4 then 3 else 0 end;
 if topic in (2,6,7,13) then
  missing:=true; total:=case topic when 2 then 10 when 6 then 20 when 7 then 0 else 2+floor(random()*(lim-1))::int end;
  if topic=7 then a:=1+floor(random()*(case difficulty when 0 then 5 when 1 then 10 else 20 end))::int; b:=a; op:='−';
  else a:=floor(random()*(total+1))::int; b:=total-a; end if; answer:=b;
 elsif topic in (8,9) then a:=1+floor(random()*(case difficulty when 0 then 5 when 1 then 10 else 20 end))::int; b:=a+case topic when 9 then 1 else 0 end; answer:=a+b; total:=answer;
 elsif topic in (10,11,12) then b:=case topic when 10 then 2 when 11 then 5 else 10 end; a:=(1+floor(random()*(case difficulty when 0 then 5 when 1 then 10 else 20 end))::int)*b; answer:=a+b; total:=answer;
 elsif family=0 then a:=floor(random()*lim)::int; b:=floor(random()*(lim-a+1))::int; answer:=a+b; total:=answer;
 elsif family=1 then a:=1+floor(random()*lim)::int; b:=floor(random()*(a+1))::int; answer:=a-b; total:=answer; op:='−';
 elsif family=2 then a:=1+floor(random()*(case difficulty when 0 then 5 when 1 then 10 else 12 end))::int; b:=1+floor(random()*(case difficulty when 0 then 3 when 1 then 10 else 12 end))::int; answer:=a*b; total:=answer; op:='×';
 else b:=1+floor(random()*(case difficulty when 0 then 5 when 1 then 10 else 12 end))::int; answer:=1+floor(random()*(case difficulty when 0 then 3 when 1 then 10 else 12 end))::int; a:=b*answer; total:=answer; op:='÷'; end if;
 prompt:=case when topic in(10,11,12) then (a-b)||', '||a||', ?' when missing then a||' '||op||' ? = '||total else a||' '||op||' '||b||' = ?' end;
 insert into private.challenges(learner_id,topic,difficulty,prompt,fact,answer) values(learner,topic,difficulty,prompt,topic||':'||a||op||b,answer) returning id into question_id;
 return jsonb_build_object('id',question_id,'prompt',prompt);
end $$;

-- Accuracy includes helped first tries. Recommendations use a separate count of independent successes.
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
        substring(replace(e->>'Fact','−','-') from '[0-9] ?([-+*/])') op,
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
        count(*) filter(where first_try and correct) first_correct,
        count(*) filter(where first_try and correct and independent and e->>'Hint'='false' and e->>'Model'='false') independent_correct,
        count(*) filter(where not correct) mistakes,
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
        substring(replace(e->>'Fact','−','-') from '[0-9] ?([-+*/])') op, coalesce((e->>'Difficulty')::int,0) difficulty
      from events where e->>'Kind' in ('answer','activity_answer')
    ), topics as (
      select (e->>'Topic')::int topic, count(*) filter(where first_try) questions,
        count(*) filter(where first_try and correct) first_correct, count(*) filter(where not correct) mistakes
      from answers group by 1
    ), skills as (
      select (e->>'Topic')::int topic, difficulty, count(*) filter(where first_try) questions,
        count(*) filter(where first_try and correct) first_correct,
        count(*) filter(where first_try and correct and independent and e->>'Hint'='false' and e->>'Model'='false') independent_correct,
        count(*) filter(where not correct) mistakes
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
