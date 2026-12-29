-- Replace only the selected adult's still-waiting work. The existing public routines
-- enforce ownership, classroom membership, content validation and queue priority.
-- A failure anywhere in this RPC rolls back all withdrawals and the new assignment.
create function private.replace_waiting_work(
  room uuid, members uuid[], recipients uuid[], removals jsonb, kind text,
  skill int, level int, amount int, title text, questions jsonb, due date, first boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  adult uuid := private.require_adult();
  queues jsonb;
  entry jsonb;
  affected uuid[];
  result uuid;
begin
  if coalesce(cardinality(recipients),0)=0 or array_position(recipients,null) is not null
     or (members is null and room is null)
     or (members is not null and not (members @> recipients and recipients @> members))
     or jsonb_typeof(removals) is distinct from 'array' or jsonb_array_length(removals)=0
  then raise exception 'Check the selected students and work'; end if;

  if members is null then
    perform private.require_teacher(room);
    affected := private.work_learners(room,null);
    if not (affected @> recipients and recipients @> affected) then
      raise exception 'The class list changed. Refresh and try again.';
    end if;
  end if;
  -- Serialize two submissions from the same adult before reading remaining work.
  -- This transaction ends immediately after the write, never during the UI confirmation.
  perform 1 from public.accounts where id=adult for update;
  queues := public.learner_queues(recipients);
  for entry in select distinct value from jsonb_array_elements(removals) order by value loop
    select array_agg((v->>'learner')::uuid) into affected
    from jsonb_array_elements(queues) v
    cross join lateral jsonb_array_elements(v->'items') i
    where (i->>'mine')::boolean and i->>'kind'=entry->>'kind' and i->>'id'=entry->>'id'
      and (i->>'total')::int > (i->>'done')::int;
    if affected is null then raise exception 'Waiting work changed. Review it and try again.'; end if;
    perform public.withdraw_work(entry->>'kind',(entry->>'id')::uuid,affected);
  end loop;

  if kind='topic' then
    result := public.assign_practice(room,skill,level,amount,due,members,first);
  elsif kind='set' then
    result := public.publish_activity(room,title,questions,members,due,first);
  else raise exception 'Unknown kind of work';
  end if;
  if result is null then raise exception 'No work was created'; end if;
  return result;
end $$;

revoke execute on function private.replace_waiting_work(uuid,uuid[],uuid[],jsonb,text,int,int,int,text,jsonb,date,boolean) from public, anon;
grant execute on function private.replace_waiting_work(uuid,uuid[],uuid[],jsonb,text,int,int,int,text,jsonb,date,boolean) to authenticated;

create function public.replace_waiting_work(
  room uuid, members uuid[], recipients uuid[], removals jsonb, kind text,
  skill int, level int, amount int, title text, questions jsonb, due date, first boolean
) returns uuid language sql security invoker set search_path = '' as $$
  select private.replace_waiting_work(room,members,recipients,removals,kind,skill,level,amount,title,questions,due,first)
$$;
revoke execute on function public.replace_waiting_work(uuid,uuid[],uuid[],jsonb,text,int,int,int,text,jsonb,date,boolean) from public, anon;
grant execute on function public.replace_waiting_work(uuid,uuid[],uuid[],jsonb,text,int,int,int,text,jsonb,date,boolean) to authenticated;
