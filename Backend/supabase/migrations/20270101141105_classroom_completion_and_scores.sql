-- Preserve the deployed RPCs and all historical attempts.
create or replace function private.learner_queue(learner uuid) returns table(
  kind text, id uuid, owner uuid, teacher text, title text, topic int, difficulty int, intensity int,
  total int, done int, queue_at timestamptz, ends_on date, questions jsonb, run text, stage int
) language sql stable security definer set search_path='' as $$
  select * from (
    select 'set'::text, a.id, c.teacher_id, t.username, a.title, null::int, null::int, null::int,
      jsonb_array_length(a.questions), coalesce(r.done,0), coalesce(a.queue_at,a.created_at), a.due_on, a.questions, r.session, coalesce(r.next,0)
    from private.class_activities a
    join public.class_members m on m.class_id=a.class_id and m.learner_id=learner
    join public.classrooms c on c.id=a.class_id
    join public.accounts t on t.id=c.teacher_id
    left join lateral (
      -- A later stage can arrive before an earlier one. Never join separate runs.
      select run.session, cardinality(run.stages) done,
        (select min(i) from generate_series(0,jsonb_array_length(a.questions)) i
          where not (i=any(run.stages))) next
      from (
        select d.event->>'Session' session, array_agg(distinct (d.event->>'Stage')::int) stages,
          max(d.recorded_at) last_seen
        from public.device_attempts d
        where d.learner_id=learner and d.event->>'Kind'='activity_answer' and d.event->>'Activity'=a.id::text
          and (d.event->>'Stage')::int between 0 and jsonb_array_length(a.questions)-1
        group by 1
      ) run order by cardinality(run.stages) desc, run.last_seen desc, run.session limit 1
    ) r on true
    where not a.archived and (a.due_on is null or a.due_on>=current_date) and (a.learners is null or learner=any(a.learners))
      and coalesce(r.next,0) < jsonb_array_length(a.questions)
    union all
    select 'topic', a.id, c.teacher_id, t.username, null, a.topic, a.difficulty, null,
      a.target, coalesce(p.done,0), coalesce(a.queue_at,a.created_at), a.due_on, null, null, null
    from public.assignments a
    join public.class_members m on m.class_id=a.class_id and m.learner_id=learner
    join public.classrooms c on c.id=a.class_id
    join public.accounts t on t.id=c.teacher_id
    left join lateral (
      select count(*)::int done from public.device_attempts d
      where d.learner_id=learner and d.event->>'Kind'='answer' and coalesce((d.event->>'FirstTry')::boolean,false)
        and coalesce(nullif(d.event->>'Assignment',''),a.id::text)=a.id::text
        and (d.event->>'Topic')::int=a.topic and (d.event->>'Difficulty')::int=a.difficulty
        and d.recorded_at>=a.created_at and (a.due_on is null or d.recorded_at<a.due_on+1)
    ) p on true
    where (a.learners is null or learner=any(a.learners)) and (a.due_on is null or a.due_on>=current_date) and coalesce(p.done,0)<a.target
    union all
    select 'topic', a.id, a.created_by, t.username, null, a.topic, a.difficulty, null,
      a.target, coalesce(p.done,0), coalesce(a.queue_at,a.created_at), a.due_on, null, null, null
    from public.assignments a
    join public.accounts t on t.id=a.created_by
    left join lateral (
      select count(*)::int done from public.device_attempts d
      where d.learner_id=learner and d.event->>'Kind'='answer' and coalesce((d.event->>'FirstTry')::boolean,false)
        and coalesce(nullif(d.event->>'Assignment',''),a.id::text)=a.id::text
        and (d.event->>'Topic')::int=a.topic and (d.event->>'Difficulty')::int=a.difficulty
        and d.recorded_at>=a.created_at and (a.due_on is null or d.recorded_at<a.due_on+1)
    ) p on true
    where a.learner_id=learner and (a.due_on is null or a.due_on>=current_date) and coalesce(p.done,0)<a.target
  ) q(kind, id, owner, teacher, title, topic, difficulty, intensity, total, done, queue_at, ends_on, questions, run, stage)
  order by q.queue_at, q.id
$$;

create or replace function private.student_queue(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return jsonb_build_object('items',coalesce((
    select jsonb_agg(jsonb_build_object('kind',q.kind,'id',q.id,
      'topic',coalesce(q.topic,0),'difficulty',coalesce(q.difficulty,0),'intensity',coalesce(q.intensity,0),
      -- Older clients validate remaining against the suffix length. New clients
      -- also skip stages already received beyond a gap in that suffix.
      'remaining',q.total-coalesce(q.stage,q.done),
      'answeredStages',case when q.kind='set' then coalesce((
        select jsonb_agg(distinct (d.event->>'Stage')::int)
        from public.device_attempts d where d.learner_id=learner and d.event->>'Kind'='activity_answer'
          and d.event->>'Activity'=q.id::text and d.event->>'Session'=q.run and (d.event->>'Stage')::int>q.stage
      ),'[]'::jsonb) else '[]'::jsonb end,'questions',coalesce(q.questions,'[]'::jsonb),
      'run',coalesce(q.run,''),'stage',coalesce(q.stage,0)) order by q.queue_at, q.id)
    from private.learner_queue(learner) q
  ),'[]'::jsonb));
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
  matched text;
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
  -- Legacy clients supplied no assignment id. Pin the answer once, on ingestion.
  -- Keep explicit free practice, retries and already recorded history intact.
  if kind='answer' and nullif(event->>'Assignment','') is null then
    perform 1 from public.learners l where l.id=learner for update;
    if event->>'FirstTry'='false' then
      select d.event->>'Assignment' into matched from public.device_attempts d
      where d.learner_id=learner and d.event->>'Kind'='answer' and d.event->>'FirstTry'='true'
        and d.event->>'Fact'=record_device_attempt.event->>'Fact' and d.recorded_at<=coalesce(played_at,now())
        and d.event->>'Topic'=record_device_attempt.event->>'Topic' and d.event->>'Difficulty'=record_device_attempt.event->>'Difficulty'
      order by d.recorded_at desc,d.id desc limit 1;
    end if;
    if matched is null then
      select x.id::text into matched from public.assignments x
      where (x.learner_id=learner or ((x.learners is null or learner=any(x.learners)) and exists(
        select 1 from public.class_members m where m.class_id=x.class_id and m.learner_id=learner)))
        and x.topic=(record_device_attempt.event->>'Topic')::int and x.difficulty=(record_device_attempt.event->>'Difficulty')::int
        and x.created_at<=coalesce(played_at,now()) and (x.due_on is null or coalesce(played_at,now())<x.due_on+1)
        and x.target>(select count(*) from public.device_attempts d where d.learner_id=learner
          and d.event->>'Kind'='answer' and d.event->>'FirstTry'='true'
          and coalesce(nullif(d.event->>'Assignment',''),x.id::text)=x.id::text
          and d.event->>'Topic'=record_device_attempt.event->>'Topic' and d.event->>'Difficulty'=record_device_attempt.event->>'Difficulty'
          and d.recorded_at>=x.created_at and (x.due_on is null or d.recorded_at<x.due_on+1))
      order by coalesce(x.queue_at,x.created_at),x.id limit 1;
    end if;
    event := event || jsonb_build_object('Assignment',coalesce(matched,'free'));
  end if;
  insert into public.device_attempts(id,learner_id,recorded_at,event)
    values(id,learner,coalesce(played_at,now()),event) on conflict do nothing;
end $$;

-- Only count recognised first-try facts. Recompute the answer, never trust XP or a correctness flag alone.
create or replace function private.checked_game_fact(e jsonb) returns text
language plpgsql immutable set search_path='' as $$
declare
  f text := translate(e->>'Fact','−×÷ ','-*/');
  m text[];
  a int; b int; v int; result int; expected int;
begin
  if not (e @> '{"FirstTry":true,"Correct":true,"Independent":true,"Model":false,"Hint":false}')
     or e->>'Demonstrated'='true' or coalesce(e->>'Value','') !~ '^[0-9]{1,3}$'
     or coalesce(e->>'Difficulty','') !~ '^[012]$' then return null; end if;
  v := (e->>'Value')::int;
  if e->>'Kind'='answer' and split_part(f,':',1)=e->>'Topic' then
    f := substr(f,length(e->>'Topic')+2);
  elsif e->>'Kind' is distinct from 'activity_answer' then return null; end if;
  m := regexp_match(f,'^([0-9]{1,3})([-+*/])([0-9]{1,3})(=\?([0-9]{1,3}))?$');
  if m is not null then
    a := m[1]::int; b := m[3]::int;
    expected := case m[2] when '+' then a+b when '-' then a-b when '*' then a*b
      when '/' then case when b<>0 and mod(a,nullif(b,0))=0 then a/b end end;
    if m[4] is not null then expected := case when expected=m[5]::int then b end; end if;
  elsif e->>'Topic'='15' then
    m := regexp_match(f,'^(Bigger|Smaller)of([0-9]{1,3})and([0-9]{1,3})=\?$');
    a := m[2]::int; b := m[3]::int;
    expected := case when m[1]='Bigger' then greatest(a,b) else least(a,b) end;
  elsif e->>'Topic'='17' then
    expected := mod((regexp_match(f,'^([0-9]{1,3})is\?$'))[1]::int,2);
  elsif e->>'Topic'='23' then
    m := regexp_match(f,'^([0-9]{1,3})\?([0-9]{1,3})=([0-9]{1,3})$');
    a := m[1]::int; b := m[2]::int; result := m[3]::int;
    if (case v when 0 then a+b=result when 1 then a-b=result when 2 then a*b=result
       when 3 then b>0 and a=result*b else false end) then expected := v; end if;
  elsif e->>'Topic'='24' then
    m := regexp_match(f,'^([0-9]{1,3})([-+])([0-9]{1,3})=([0-9]{1,3})\?$');
    result := m[1]::int + (case m[2] when '-' then -1 else 1 end)*m[3]::int;
    expected := (result=m[4]::int)::int;
  end if;
  if expected=v then return f; end if;
  return null;
end $$;

create or replace function private.weekly_scores(p_room uuid) returns jsonb
language sql stable set search_path='' as $$
  with members as (
    select l.id,l.nickname from public.learners l join public.class_members m on m.learner_id=l.id
    where m.class_id=p_room and l.comparisons
  ), facts as (
    select v.learner_id,v.fact,v.difficulty,v.recorded_at
    from public.verified_attempts v join members m on m.id=v.learner_id
    where v.correct and not v.helped and v.difficulty between 0 and 2
      and v.recorded_at >= date_trunc('week',now() at time zone 'UTC') at time zone 'UTC'
    union all
    select d.learner_id,private.checked_game_fact(d.event),
      case when d.event->>'Kind'='activity_answer' then 0 else (d.event->>'Difficulty')::int end,d.recorded_at
    from public.device_attempts d join members m on m.id=d.learner_id
    where d.event->>'Kind' in ('answer','activity_answer') and d.event->>'Difficulty' ~ '^[012]$'
      and d.recorded_at >= date_trunc('week',now() at time zone 'UTC') at time zone 'UTC'
  ), daily as (
    select learner_id,fact,difficulty,(recorded_at at time zone 'UTC')::date day_utc,min(recorded_at) earliest
    from facts where fact is not null group by 1,2,3,4
  ), capped as (
    select *,row_number() over(partition by learner_id,day_utc order by earliest,fact,difficulty) n from daily
  ), scores as (
    select m.nickname,coalesce(sum(c.difficulty+1),0) points,count(c.fact) questions,
      count(*) filter(where c.difficulty=0) easy_questions,count(*) filter(where c.difficulty=1) medium_questions,
      count(*) filter(where c.difficulty=2) hard_questions
    from members m left join capped c on c.learner_id=m.id and c.n<=20 group by m.id,m.nickname
  )
  select coalesce(jsonb_agg(to_jsonb(s) order by points desc,nickname),'[]'::jsonb) from scores s
$$;
revoke all on function private.checked_game_fact(jsonb),private.weekly_scores(uuid) from public,anon,authenticated;

create or replace function private.class_board(room uuid, topic int, difficulty int)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_adult();
  if not private.in_class(room) then raise exception 'Not your class' using errcode='42501'; end if;
  return jsonb_build_object('rows',private.weekly_scores(room),'message','Weekly points for unassisted first answers');
end $$;

create or replace function private.student_class_board(learner uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare boards jsonb;
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name',c.name,'rows',private.weekly_scores(c.id)) order by c.name,c.id),'[]'::jsonb)
    into boards from public.classrooms c join public.class_members m on m.class_id=c.id
    where m.learner_id=learner;
  return jsonb_build_object('groups',boards,'rows',coalesce(boards->0->'rows','[]'::jsonb));
end $$;
