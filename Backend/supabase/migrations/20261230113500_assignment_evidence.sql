-- Each mission answer belongs to one queued assignment, or to free practice.
-- Old clients sent no Assignment. Preserve the prior time/topic/level match for those rows.
-- Only change attribution and the per-assignment independent count. Keep the existing
-- ownership, selected learner, deadline and first-try checks in all four reports.

create or replace function private.learner_queue(learner uuid) returns table(
  kind text, id uuid, owner uuid, teacher text, title text, topic int, difficulty int, intensity int,
  total int, done int, queue_at timestamptz, ends_on date, questions jsonb, run text, stage int
) language sql stable security definer set search_path='' as $$
  select * from (
    select 'set'::text, a.id, c.teacher_id, t.username, a.title, null::int, null::int, null::int,
      jsonb_array_length(a.questions), coalesce(r.next,0), coalesce(a.queue_at,a.created_at), a.due_on, a.questions, r.session, coalesce(r.next,0)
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
        coalesce(e->>'Independent','false')='true' and e->>'Hint'='false' and e->>'Model'='false' independent,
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
        count(*) filter(where first_try and correct and independent) independent_correct,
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
      'activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'archived',a.archived,'due_on',a.due_on,
          'created_at',a.created_at,'learners',a.learners,'questions',a.questions,'total',jsonb_array_length(a.questions),
          'results',coalesce((select jsonb_agg(jsonb_build_object('learner',b.learner,'answered',b.answered,'correct',b.correct,
            'runs',b.runs,'last_seen',b.last_seen)) from best b where b.activity=a.id::text),'[]'::jsonb))
        order by a.created_at desc) from private.class_activities a where a.class_id=room),'[]'::jsonb),
      'assignments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'topic',a.topic,'difficulty',a.difficulty,
          'target',a.target,'due_on',a.due_on,'created_at',a.created_at,'learners',a.learners,
          'progress',coalesce((select jsonb_agg(jsonb_build_object('learner',q.learner,'done',q.done,'correct',q.correct,'independent',q.independent,'mistakes',q.mistakes)) from (
            select d.learner_id learner, count(*) filter(where coalesce((d.event->>'FirstTry')::boolean,false)) done,
              count(*) filter(where coalesce((d.event->>'FirstTry')::boolean,false) and (d.event->>'Correct')::boolean) correct,
              count(*) filter(where d.event->>'FirstTry'='true' and d.event->>'Correct'='true'
                and d.event->>'Independent'='true' and d.event->>'Hint'='false' and d.event->>'Model'='false') independent,
              count(*) filter(where not coalesce((d.event->>'Correct')::boolean,false)) mistakes
            from public.device_attempts d join members m on m.id=d.learner_id
            where (a.learners is null or d.learner_id=any(a.learners)) and d.event->>'Kind'='answer'
              and coalesce(nullif(d.event->>'Assignment',''),a.id::text)=a.id::text
              and (d.event->>'Topic')::int=a.topic
              and (d.event->>'Difficulty')::int=a.difficulty and d.recorded_at>=a.created_at and (a.due_on is null or d.recorded_at<a.due_on+1)
            group by 1) q),'[]'::jsonb))
        order by a.due_on desc nulls last,a.created_at desc) from public.assignments a where a.class_id=room),'[]'::jsonb),
      'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,
          'learners',to_jsonb(array(select x from unnest(g.learners) x where x in (select id from members)))) order by g.created_at)
        from private.class_groups g where g.class_id=room),'[]'::jsonb),
      'feed',coalesce((select jsonb_agg(to_jsonb(f) order by f.seen desc) from feed f),'[]'::jsonb)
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
            and coalesce(nullif(s.e->>'Assignment',''),a.id::text)=a.id::text
            and a.topic=(s.e->>'Topic')::int and a.difficulty=coalesce((s.e->>'Difficulty')::int,0)
            and s.seen>=a.created_at and (a.due_on is null or s.seen<a.due_on+1)
          order by a.due_on nulls last limit 1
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
        and coalesce(nullif(d.event->>'Assignment',''),a.id::text)=a.id::text
        and (d.event->>'Topic')::int=a.topic and coalesce((d.event->>'Difficulty')::int,0)=a.difficulty
        and d.recorded_at>=a.created_at and (a.due_on is null or d.recorded_at<a.due_on+1)
      order by d.recorded_at desc limit 1000
    ) d
  ),'[]'::jsonb);
end $$;
