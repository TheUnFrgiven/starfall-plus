-- Let a signed-in learner view opted-in classmates' weekly scores without a parent class code.
create or replace function private.student_class_board(learner uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not private.plays(learner) then
    raise exception 'Sign in as this learner' using errcode='42501';
  end if;

  return jsonb_build_object('rows',coalesce((
    with unique_facts as (
      select distinct v.learner_id,v.fact,v.difficulty,(v.recorded_at at time zone 'UTC')::date fact_day
      from public.verified_attempts v
      join public.class_members m on m.learner_id=v.learner_id
      join public.learners l on l.id=v.learner_id
      where m.class_id in (select own.class_id from public.class_members own where own.learner_id=student_class_board.learner)
        and l.comparisons and v.difficulty between 0 and 2 and v.correct and not v.helped
        and v.recorded_at >= date_trunc('week',now() at time zone 'UTC') at time zone 'UTC'
    ),
    capped as (
      select *,row_number() over(partition by learner_id,fact_day order by fact,difficulty) n from unique_facts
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
      select l.nickname,coalesce(t.points,0) points,coalesce(t.questions,0) questions,
        coalesce(t.easy_questions,0) easy_questions,coalesce(t.medium_questions,0) medium_questions,
        coalesce(t.hard_questions,0) hard_questions
      from public.learners l
      join public.class_members m on m.learner_id=l.id
      left join totals t on t.learner_id=l.id
      where m.class_id in (select own.class_id from public.class_members own where own.learner_id=student_class_board.learner)
        and l.comparisons
      group by l.id,l.nickname,t.points,t.questions,t.easy_questions,t.medium_questions,t.hard_questions
      order by coalesce(t.points,0) desc,l.nickname
      limit 100
    )
    select jsonb_agg(to_jsonb(board_rows)) from board_rows
  ),'[]'::jsonb));
end $$;

create or replace function public.student_class_board(learner uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select private.student_class_board(learner)
$$;

revoke execute on function private.student_class_board(uuid),public.student_class_board(uuid) from public,anon;
grant execute on function private.student_class_board(uuid),public.student_class_board(uuid) to authenticated;
