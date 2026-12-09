-- Teacher work for one learner forms a single queue: question sets, topic assignments and quiet focus.
-- The game plays the queue in order from a Play button and returns to its usual menu when it is empty.
-- Work is queued oldest first. A new focus plan can be put in front of the same adult's own waiting
-- work, never in front of work set by someone else. Adults who can see a learner also see the whole
-- queue, with who set each item, so they can judge the learner's load before adding more.

alter table private.focus_plans add column queue_at timestamptz;
update private.focus_plans set queue_at = created_at where queue_at is null;
alter table private.focus_plans alter column queue_at set default now(), alter column queue_at set not null;

-- Waiting work for a learner. A question set is waiting until one run has answered every question;
-- its best unfinished run resumes at the next stage. A topic assignment is waiting until enough
-- first-try answers in its topic and difficulty arrive before the due date. Focus follows focus_rows.
create function private.learner_queue(learner uuid) returns table(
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
    select 'focus', f.id, f.created_by, f.creator, null, f.topic, f.difficulty, f.intensity,
      f.target, f.done::int, p.queue_at, f.ends_on, null, null, null
    from private.focus_rows(array[learner]) f
    join private.focus_plans p on p.id=f.id
    where f.status='active'
  ) q(kind, id, owner, teacher, title, topic, difficulty, intensity, total, done, queue_at, ends_on, questions, run, stage)
  order by q.queue_at, q.id
$$;

-- The game's view of its queue, in play order.
create function private.student_queue(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return jsonb_build_object('items',coalesce((
    select jsonb_agg(jsonb_build_object('kind',q.kind,'id',q.id,'title',coalesce(q.title,''),'teacher',q.teacher,
      'topic',coalesce(q.topic,0),'difficulty',coalesce(q.difficulty,0),'intensity',coalesce(q.intensity,0),
      'remaining',greatest(0,q.total-q.done),'questions',coalesce(q.questions,'[]'::jsonb),
      'run',coalesce(q.run,''),'stage',coalesce(q.stage,0)) order by q.queue_at, q.id)
    from private.learner_queue(learner) q
  ),'[]'::jsonb));
end $$;
create function public.student_queue(learner uuid) returns jsonb language sql set search_path='' as $$ select private.student_queue(learner) $$;

-- The portal's view: every waiting item for each learner the adult can see, and the learner's recent pace
-- (first-try answers per day over the last 14 days) so the portal can estimate when new work would start.
create function private.learner_queues(members uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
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
          'ends_on',q.ends_on,'queue_at',q.queue_at,
          'ops',case when q.kind='set' then (select jsonb_agg(distinct x->>'op') from jsonb_array_elements(q.questions) x) end)
        order by q.queue_at, q.id) from private.learner_queue(l.id) q),'[]'::jsonb)))
    from public.learners l where l.id=any(members) and private.can_read(l.id)
  ),'[]'::jsonb);
end $$;
create function public.learner_queues(members uuid[]) returns jsonb language sql set search_path='' as $$ select private.learner_queues(members) $$;

-- Focus plans no longer replace each other: each one waits its turn in the queue. With first, the new
-- plan goes just in front of this adult's earliest waiting item; other adults' items keep their places.
drop function public.assign_focus(uuid[],int,int,int,int,date);
drop function private.assign_focus(uuid[],int,int,int,int,date);
create function private.assign_focus(members uuid[], skill int, level int, strength int, amount int, until date, first boolean)
returns int language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); x uuid; n int := 0; lead timestamptz;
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
    update public.learners set focus_allowed=true where id=x and owner_id=who and claim_code is not null;
    lead := null;
    if coalesce(first,false) then
      select min(q.queue_at) - interval '1 millisecond' into lead from private.learner_queue(x) q where q.owner=who;
    end if;
    insert into private.focus_plans(learner_id,created_by,topic,difficulty,intensity,target,ends_on,queue_at)
      values(x,who,skill,level,strength,amount,until,coalesce(lead,now()));
    n := n+1;
  end loop;
  return n;
end $$;
create function public.assign_focus(members uuid[], skill int, level int, strength int, amount int, until date, first boolean default false)
returns int language sql set search_path='' as $$
  select private.assign_focus(members,skill,level,strength,amount,until,first)
$$;

-- Older game builds ask for a single plan: give them the one at the front of the queue.
create or replace function private.student_focus(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return coalesce((
    select jsonb_build_object('id',f.id,'topic',f.topic,'difficulty',f.difficulty,'intensity',f.intensity,
      'remaining',greatest(0,f.target-f.done),'ends_on',f.ends_on)
    from private.focus_rows(array[learner]) f join private.focus_plans p on p.id=f.id
    where f.status='active' order by p.queue_at, p.id limit 1
  ),jsonb_build_object('id',''));
end $$;

revoke execute on function private.learner_queue(uuid) from public, anon, authenticated;
revoke execute on function private.student_queue(uuid), private.learner_queues(uuid[]),
  private.assign_focus(uuid[],int,int,int,int,date,boolean),
  public.student_queue(uuid), public.learner_queues(uuid[]), public.assign_focus(uuid[],int,int,int,int,date,boolean) from public, anon;
grant execute on function private.student_queue(uuid), private.learner_queues(uuid[]),
  private.assign_focus(uuid[],int,int,int,int,date,boolean),
  public.student_queue(uuid), public.learner_queues(uuid[]), public.assign_focus(uuid[],int,int,int,int,date,boolean) to authenticated;

-- Question sets can now also be answered inside the adventure, where a hint or worked example
-- may be opened before the single graded try. Such an answer stays correct but is not independent.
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
