-- Aggregate private group scores across every subject and award points by difficulty.
-- Difficulty values are easy=0, medium=1, hard=2.
create or replace function private.class_board(room uuid, topic int, difficulty int)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_adult();
  if not private.in_class(room) then
    raise exception 'Not your class' using errcode='42501';
  end if;

  return jsonb_build_object(
    'message','This week · all subjects · easy 1, medium 2, hard 3 · max 20 distinct facts per day',
    'rows',coalesce((
      with unique_facts as (
        select distinct v.learner_id, v.fact, v.difficulty,
          (v.recorded_at at time zone 'UTC')::date fact_day
        from public.verified_attempts v
        join public.class_members m on m.learner_id=v.learner_id
        join public.learners l on l.id=v.learner_id
        where m.class_id=room and l.comparisons
          and v.difficulty between 0 and 2
          and v.correct and not v.helped
          and v.recorded_at >= date_trunc('week',now() at time zone 'UTC') at time zone 'UTC'
      ),
      capped as (
        select *, row_number() over(partition by learner_id,fact_day order by fact,difficulty) n
        from unique_facts
      ),
      totals as (
        select learner_id,
          count(*) filter(where difficulty=0)::int easy_questions,
          count(*) filter(where difficulty=1)::int medium_questions,
          count(*) filter(where difficulty=2)::int hard_questions,
          count(*)::int questions,
          sum(case difficulty when 0 then 1 when 1 then 2 else 3 end)::int points
        from capped where n<=20 group by learner_id
      ),
      board_rows as (
        select l.nickname,
          coalesce(t.points,0) points,
          coalesce(t.questions,0) questions,
          coalesce(t.easy_questions,0) easy_questions,
          coalesce(t.medium_questions,0) medium_questions,
          coalesce(t.hard_questions,0) hard_questions
        from public.learners l
        join public.class_members m on m.learner_id=l.id
        left join totals t on t.learner_id=l.id
        where m.class_id=room and l.comparisons
        order by coalesce(t.points,0) desc,l.nickname
        limit 100
      )
      select jsonb_agg(to_jsonb(board_rows)) from board_rows
    ),'[]'::jsonb)
  );
end $$;

create or replace function public.class_board(room uuid,topic int,difficulty int)
returns jsonb language sql security invoker set search_path='' as $$
  select private.class_board(room,topic,difficulty)
$$;
