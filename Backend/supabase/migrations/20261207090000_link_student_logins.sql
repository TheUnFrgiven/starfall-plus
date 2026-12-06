-- Supabase Auth can write app_metadata after it inserts the user, so the insert trigger may not see
-- starfall_learner. A teacher-made student login then became an ordinary account with an empty
-- profile and could not reach its class. Link the login whenever the marker appears, and repair
-- accounts created that way. Only the server can set app_metadata.

create function private.link_student_login(account uuid, learner uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if account is null or learner is null
    or not exists(select 1 from public.learners where id = learner)
    or exists(select 1 from private.student_logins s where s.account_id = account or s.learner_id = learner) then
    return;
  end if;
  update public.accounts set is_student = true, portal_role = null where id = account;
  if not found then return; end if;
  insert into private.student_logins(account_id, learner_id) values(account, learner);
  -- Remove the empty profile made for an ordinary account, but never one with any recorded use.
  delete from public.learners l
  where l.owner_id = account and l.claim_code is null
    and not exists(select 1 from public.device_attempts x where x.learner_id = l.id)
    and not exists(select 1 from public.verified_attempts x where x.learner_id = l.id)
    and not exists(select 1 from public.game_snapshots x where x.learner_id = l.id)
    and not exists(select 1 from public.class_members x where x.learner_id = l.id)
    and not exists(select 1 from public.learner_access x where x.learner_id = l.id)
    and not exists(select 1 from private.challenges x where x.learner_id = l.id)
    and not exists(select 1 from private.focus_plans x where x.learner_id = l.id);
end $$;

create function private.student_marker_added() returns trigger
language plpgsql security definer set search_path = '' as $$
declare marker text := new.raw_app_meta_data->>'starfall_learner';
begin
  if marker ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform private.link_student_login(new.id, marker::uuid);
  end if;
  return new;
end $$;

create trigger link_student_login after update of raw_app_meta_data on auth.users for each row
  when (new.raw_app_meta_data->>'starfall_learner' is distinct from old.raw_app_meta_data->>'starfall_learner')
  execute function private.student_marker_added();

-- Repair logins that were created before this fix.
select private.link_student_login(u.id, (u.raw_app_meta_data->>'starfall_learner')::uuid)
from auth.users u
where u.raw_app_meta_data->>'starfall_learner' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

revoke execute on function private.link_student_login(uuid, uuid), private.student_marker_added() from public, anon, authenticated;
