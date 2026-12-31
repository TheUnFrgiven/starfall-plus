-- Keep class trends and operations on the same regular-practice basis as the roster.
-- Preserve the existing function signature, teacher check and access grants.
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
      where d.recorded_at>=until-interval '14 days' and d.recorded_at<until and d.event->>'Kind'='answer'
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
      from answers where e->>'Kind'='answer' and op is not null group by 1,2
    ), runs as (
      select d.learner_id learner, d.event->>'Activity' activity, d.event->>'Session' session,
        count(distinct d.event->>'Stage') answered,
        count(distinct d.event->>'Stage') filter(where (d.event->>'Correct')::boolean) correct, max(d.recorded_at) last_seen
      from public.device_attempts d join members m on m.id=d.learner_id
      where d.event->>'Kind'='activity_answer'
        and d.event->>'Activity' in (select a.id::text from private.class_activities a where a.class_id=room)
      group by 1,2,3
    ), best as (
      -- A replay cannot undo completion. Use the best score among the most complete
      -- runs and take the latest play time across every run, even unfinished ones.
      select distinct on (learner,activity) learner, activity, answered, correct,
        max(last_seen) over (partition by learner,activity) last_seen,
        count(*) over (partition by learner,activity) runs
      from runs order by learner, activity, answered desc, correct desc, runs.last_seen desc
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
