-- The game never tells the child that questions come from an adult, so the learner's own copy of the
-- queue no longer carries the adult's username or the title they wrote (titles can contain names).
-- Adults still see both through learner_queues.

create or replace function private.student_queue(learner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then raise exception 'Sign in as this learner' using errcode='42501'; end if;
  return jsonb_build_object('items',coalesce((
    select jsonb_agg(jsonb_build_object('kind',q.kind,'id',q.id,
      'topic',coalesce(q.topic,0),'difficulty',coalesce(q.difficulty,0),'intensity',coalesce(q.intensity,0),
      'remaining',greatest(0,q.total-q.done),'questions',coalesce(q.questions,'[]'::jsonb),
      'run',coalesce(q.run,''),'stage',coalesce(q.stage,0)) order by q.queue_at, q.id)
    from private.learner_queue(learner) q
  ),'[]'::jsonb));
end $$;
