-- Keep old attempts and queued difficulty 2 work readable. Only new work uses the two current levels.
alter table public.assignments drop constraint assignments_topic_check;
alter table public.assignments add constraint assignments_topic_check check (topic between 0 and 24);

create or replace function private.assign_practice(room uuid, skill int, level int, amount int, due date, members uuid[], first boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); result uuid; x uuid; clean uuid[];
begin
  if skill is null or skill not between 0 and 24 or level is null or level not between 0 and 1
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
