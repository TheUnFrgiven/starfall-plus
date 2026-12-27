-- Due dates become optional, and question sets can have one too. An adult may leave the due date empty:
-- such work stays in the queue until it is finished or removed. A question set past its due date leaves
-- the queue as an archived one does; its answers stay.
--
-- New work can also go first: like the focus plans before it, it then waits just in front of this adult's
-- earliest waiting work for those learners, and other adults' work keeps its place. And an adult can take
-- their waiting work away from some learners only; it stays for the others.
--
-- The functions copied from earlier migrations are their latest definitions with only these handled.

alter table public.assignments alter column due_on drop not null, add column queue_at timestamptz;
alter table private.class_activities add column due_on date, add column queue_at timestamptz;

drop function public.assign_practice(uuid,int,int,int,date,uuid[]);
drop function private.assign_practice(uuid,int,int,int,date,uuid[]);
create function private.assign_practice(room uuid, skill int, level int, amount int, due date, members uuid[], first boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); result uuid; x uuid; clean uuid[];
begin
  if skill is null or skill not between 0 and 13 or level is null or level not between 0 and 2
    or amount is null or amount not between 1 and 100 then raise exception 'Check the topic, difficulty and number of questions'; end if;
  if due < current_date then raise exception 'Choose a due date from today onwards'; end if;
  if room is not null then
    perform private.require_teacher(room);
    clean := private.class_learners(room,members);
    insert into public.assignments(class_id,topic,difficulty,target,due_on,learners,created_by,queue_at)
      values(room,skill,level,amount,due,clean,who,
        case when first then private.queue_front(who,private.work_learners(room,clean)) end) returning id into result;
    return result;
  end if;
  -- Without a group: one assignment for each chosen learner the adult owns.
  if members is null or cardinality(members)=0 then raise exception 'Choose at least one student'; end if;
  if cardinality(members)>50 then raise exception 'Choose fewer students'; end if;
  foreach x in array array(select distinct m from unnest(members) m where m is not null) loop
    if not private.owns(x) then raise exception 'Only the parent can set work for this child' using errcode='42501'; end if;
    insert into public.assignments(learner_id,topic,difficulty,target,due_on,learners,created_by,queue_at)
      values(x,skill,level,amount,due,array[x],who,case when first then private.queue_front(who,array[x]) end) returning id into result;
  end loop;
  return result;
end $$;
create function public.assign_practice(room uuid, skill int, level int, amount int, due date, members uuid[] default null, first boolean default false) returns uuid language sql set search_path='' as $$
  select private.assign_practice(room,skill,level,amount,due,members,coalesce(first,false))
$$;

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
        and (d.event->>'Topic')::int=a.topic and (d.event->>'Difficulty')::int=a.difficulty
        and d.recorded_at>=a.created_at and (a.due_on is null or d.recorded_at<a.due_on+1)
    ) p on true
    where a.learner_id=learner and (a.due_on is null or a.due_on>=current_date) and coalesce(p.done,0)<a.target
  ) q(kind, id, owner, teacher, title, topic, difficulty, intensity, total, done, queue_at, ends_on, questions, run, stage)
  order by q.queue_at, q.id
$$;

-- Just in front of this adult's earliest waiting work for these learners, or null when there is none.
create function private.queue_front(who uuid, members uuid[]) returns timestamptz language sql stable security definer set search_path='' as $$
  select min(q.queue_at) - interval '1 millisecond'
  from unnest(members) x cross join lateral private.learner_queue(x) q where q.owner=who
$$;
-- The learners a piece of class work is for: its chosen learners, or the whole class.
create function private.work_learners(room uuid, learners uuid[]) returns uuid[] language sql stable security definer set search_path='' as $$
  select coalesce(learners, array(select m.learner_id from public.class_members m where m.class_id=room order by m.learner_id))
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
      'activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'archived',a.archived,'due_on',a.due_on,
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
        and (d.event->>'Topic')::int=a.topic and coalesce((d.event->>'Difficulty')::int,0)=a.difficulty
        and d.recorded_at>=a.created_at and (a.due_on is null or d.recorded_at<a.due_on+1)
      order by d.recorded_at desc limit 1000
    ) d
  ),'[]'::jsonb);
end $$;

-- Adults see a waiting question set's questions too, so a warning before sending can show them.
create or replace function private.learner_queues(members uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  if members is null or cardinality(members)>200 then raise exception 'Choose fewer students'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('learner',l.id,
      'pace',(select round(count(*)/14.0,1) from public.device_attempts d where d.learner_id=l.id
        and d.event->>'Kind' in ('answer','activity_answer') and coalesce((d.event->>'FirstTry')::boolean,false)
        and d.recorded_at>=now()-interval '14 days'),
      'items',coalesce((select jsonb_agg(jsonb_build_object('kind',q.kind,'id',q.id,'teacher',q.teacher,'mine',q.owner=who,
          'title',q.title,'topic',q.topic,'difficulty',q.difficulty,'total',q.total,'done',q.done,
          'ends_on',q.ends_on,'queue_at',q.queue_at,'questions',case when q.kind='set' then q.questions end,
          'ops',case when q.kind='set' then (select jsonb_agg(distinct x->>'op') from jsonb_array_elements(q.questions) x) end)
        order by q.queue_at, q.id) from private.learner_queue(l.id) q),'[]'::jsonb)))
    from public.learners l where l.id=any(members) and private.can_read(l.id)
  ),'[]'::jsonb);
end $$;

-- Question sets take an optional due date from today onwards.
create function private.publish_dated_activity(room uuid, title text, questions jsonb, members uuid[], due date, first boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare activity uuid; who uuid := private.require_adult(); front timestamptz;
begin
  if due < current_date then raise exception 'Choose a due date from today onwards'; end if;
  perform private.require_teacher(room);
  -- The front is found before the new set joins the queue.
  if first then front := private.queue_front(who,private.work_learners(room,private.class_learners(room,members))); end if;
  activity := private.publish_targeted_activity(room,title,questions,members);
  update private.class_activities set due_on=due, queue_at=front where id=activity;
  return activity;
end $$;
drop function public.publish_activity(uuid,text,jsonb,uuid[]);
create function public.publish_activity(room uuid, title text, questions jsonb, members uuid[] default null, due date default null, first boolean default false) returns uuid language sql set search_path='' as $$
  select private.publish_dated_activity(room,title,questions,members,due,coalesce(first,false))
$$;

-- Takes an adult's waiting work away from some learners. It stays for the others; with nobody left, a
-- topic assignment is removed and a question set archived, so its answers stay.
create function private.withdraw_work(kind text, work uuid, members uuid[]) returns void language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); a public.assignments; s private.class_activities; rest uuid[];
begin
  if members is null or cardinality(members)=0 then raise exception 'Choose at least one student'; end if;
  if kind='topic' then
    select * into a from public.assignments where id=work;
    if a.id is null then raise exception 'This work was not found'; end if;
    if a.class_id is null then
      if not (a.created_by=who or private.owns(a.learner_id)) then raise exception 'Only the adult who set this work can remove it' using errcode='42501'; end if;
      if a.learner_id=any(members) then delete from public.assignments where id=a.id; end if;
      return;
    end if;
    perform private.require_teacher(a.class_id);
    rest := array(select x from unnest(private.work_learners(a.class_id,a.learners)) x where not x=any(members));
    if cardinality(rest)=0 then delete from public.assignments where id=a.id;
    else update public.assignments set learners=rest where id=a.id; end if;
  elsif kind='set' then
    select * into s from private.class_activities where id=work;
    if s.id is null then raise exception 'This work was not found'; end if;
    perform private.require_teacher(s.class_id);
    rest := array(select x from unnest(private.work_learners(s.class_id,s.learners)) x where not x=any(members));
    if cardinality(rest)=0 then update private.class_activities set archived=true where id=s.id;
    else update private.class_activities set learners=rest where id=s.id; end if;
  else
    raise exception 'Unknown kind of work';
  end if;
end $$;
create function public.withdraw_work(kind text, work uuid, members uuid[]) returns void language sql set search_path='' as $$
  select private.withdraw_work(kind,work,members)
$$;

-- Older game builds read question sets here; a set past its due date leaves this list too.
create or replace function private.student_activities(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return jsonb_build_object('activities',coalesce((
    select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'room',c.name,'questions',a.questions) order by a.created_at desc)
    from private.class_activities a join public.class_members m on m.class_id=a.class_id
    join public.classrooms c on c.id=a.class_id
    where m.learner_id=learner and not a.archived and (a.due_on is null or a.due_on>=current_date)
      and (a.learners is null or learner = any(a.learners))
  ),'[]'::jsonb));
end $$;

revoke execute on function private.queue_front(uuid,uuid[]), private.work_learners(uuid,uuid[]) from public, anon, authenticated;
revoke execute on function private.publish_dated_activity(uuid,text,jsonb,uuid[],date,boolean), public.publish_activity(uuid,text,jsonb,uuid[],date,boolean),
  private.assign_practice(uuid,int,int,int,date,uuid[],boolean), public.assign_practice(uuid,int,int,int,date,uuid[],boolean),
  private.withdraw_work(text,uuid,uuid[]), public.withdraw_work(text,uuid,uuid[]) from public, anon;
grant execute on function private.publish_dated_activity(uuid,text,jsonb,uuid[],date,boolean), public.publish_activity(uuid,text,jsonb,uuid[],date,boolean),
  private.assign_practice(uuid,int,int,int,date,uuid[],boolean), public.assign_practice(uuid,int,int,int,date,uuid[],boolean),
  private.withdraw_work(text,uuid,uuid[]), public.withdraw_work(text,uuid,uuid[]) to authenticated;
