-- Hardening after a security review of 20261227120000_optional_due_dates.sql.
--
-- 1. Assignments are written only through the security definer functions. The direct insert and update
--    grants from the first migration let a group's teacher change any column, now including queue_at
--    (and, before it, created_at), and so put their work in front of other adults' work. No client uses
--    them.
-- 2. A waiting question set's questions go only to the adult who sent it and the learner's family, as
--    the mistake log does; other teachers of the learner still see its title, as before.
-- 3. Put first never goes in front of another adult's waiting work for any of the learners. One piece of
--    class work has one place for all of its learners, so it goes in front of this adult's earliest
--    waiting work unless that would pass another adult's work for some learner; then it goes just after
--    the latest such piece.

revoke insert, update on public.assignments from authenticated;
drop policy teacher_assignments on public.assignments;
drop policy teacher_update_assignments on public.assignments;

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
          'ends_on',q.ends_on,'queue_at',q.queue_at,'questions',case when q.kind='set' and (q.owner=who or private.owns(l.id)
            or exists(select 1 from public.learner_access x where x.learner_id=l.id and x.adult_id=who)) then q.questions end,
          'ops',case when q.kind='set' then (select jsonb_agg(distinct x->>'op') from jsonb_array_elements(q.questions) x) end)
        order by q.queue_at, q.id) from private.learner_queue(l.id) q),'[]'::jsonb)))
    from public.learners l where l.id=any(members) and private.can_read(l.id)
  ),'[]'::jsonb);
end $$;

create or replace function private.queue_front(who uuid, members uuid[]) returns timestamptz language sql stable security definer set search_path='' as $$
  with q as (
    select x learner, q.owner, q.queue_at from unnest(members) x cross join lateral private.learner_queue(x) q
  ), mine as (
    select learner, min(queue_at) first from q where owner=who group by learner
  ), others as (
    -- Other adults' work that waits before this adult's first piece for that learner, or all of it
    -- when this adult has nothing waiting for the learner.
    select max(q.queue_at) last from q left join mine m on m.learner=q.learner
    where q.owner<>who and q.queue_at < coalesce(m.first,'infinity'::timestamptz)
  )
  select case when (select min(first) from mine) is null then null
    else greatest((select min(first) from mine) - interval '1 millisecond', (select last from others) + interval '1 millisecond') end
$$;
