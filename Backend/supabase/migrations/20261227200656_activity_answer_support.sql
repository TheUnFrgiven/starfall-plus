-- Add help evidence to the teacher’s existing answer report. Older clients can ignore the new field.
create or replace function private.activity_answers(activity uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare room uuid;
begin
  select a.class_id into room from private.class_activities a where a.id=activity;
  if room is null then raise exception 'This question set was not found'; end if;
  perform private.require_teacher(room);
  return coalesce((
    select jsonb_agg(jsonb_build_object('learner',r.learner,'session',r.session,'started',r.started,'finished',r.finished,
      'answers',r.answers) order by r.learner, r.started)
    from (
      select d.learner_id learner, d.event->>'Session' session, min(d.recorded_at) started, max(d.recorded_at) finished,
        jsonb_agg(jsonb_build_object('stage',(d.event->>'Stage')::int,'fact',d.event->>'Fact','value',d.event->'Value',
          'correct',coalesce((d.event->>'Correct')::boolean,false),
          'used_help',case when d.event ?& array['Hint','Model']
            then (d.event->>'Hint')::boolean or (d.event->>'Model')::boolean end,'seconds',d.event->'Seconds','seen',d.recorded_at)
          order by (d.event->>'Stage')::int) answers
      from public.device_attempts d join public.class_members m on m.learner_id=d.learner_id and m.class_id=room
      where d.event->>'Kind'='activity_answer' and d.event->>'Activity'=activity::text
      group by 1,2
    ) r
  ),'[]'::jsonb);
end $$;
