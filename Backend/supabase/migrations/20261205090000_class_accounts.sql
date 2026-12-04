-- Teachers create student accounts for their class. Until a parent takes one over with its parent code,
-- the teacher manages it. Groups become exclusive so the dashboard can move students between them.

-- A parent code marks a profile the class teacher manages. Taking it over clears the code.
alter table public.learners add column claim_code text unique check (claim_code ~ '^[A-HJ-NP-Z2-9]{10}$');

-- Profiles the teacher manages are played only through their own student login, never through the teacher's account.
create or replace function private.plays(learner uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (private.owns(learner) and not exists(select 1 from public.learners where id=learner and claim_code is not null))
    or exists(select 1 from private.student_logins where account_id=auth.uid() and learner_id=learner)
$$;

-- Ten characters from an alphabet without look-alike letters, drawn from the fully random bytes of a v4 UUID.
create function private.new_claim_code() returns text language plpgsql volatile set search_path='' as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; raw bytea; code text; i int;
begin
  loop
    raw := uuid_send(gen_random_uuid()); code := '';
    foreach i in array array[0,1,2,3,4,5,7,9,10,11] loop code := code || substr(alphabet, get_byte(raw,i) % 32 + 1, 1); end loop;
    exit when not exists(select 1 from public.learners where claim_code=code);
  end loop;
  return code;
end $$;

create function private.create_class_students(room uuid, names text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_teacher(room); nick text; learner uuid; code text; result jsonb := '[]'::jsonb;
begin
  if names is null or cardinality(names)=0 then raise exception 'Add at least one student name'; end if;
  if cardinality(names)>60 then raise exception 'Add up to 60 students at a time'; end if;
  foreach nick in array names loop
    nick := trim(coalesce(nick,''));
    if length(nick) not between 1 and 20 then raise exception 'Use student names of 1 to 20 characters'; end if;
    code := private.new_claim_code();
    insert into public.learners(owner_id,nickname,claim_code) values(who,nick,code) returning id into learner;
    insert into public.class_members(class_id,learner_id) values(room,learner);
    result := result || jsonb_build_array(jsonb_build_object('id',learner,'nickname',nick,'claim_code',code));
  end loop;
  return result;
end $$;
create function public.create_class_students(room uuid, names text[]) returns jsonb language sql set search_path='' as $$
  select private.create_class_students(room,names)
$$;

-- A parent enters the code from the teacher. The parent becomes the owner; the teacher keeps access through the class.
create function private.claim_learner(code text) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); clean text := upper(regexp_replace(coalesce(code,''),'[^A-Za-z0-9]','','g'));
  learner uuid; previous uuid;
begin
  if length(clean)<>10 then raise exception 'Enter the 10-character parent code from the teacher'; end if;
  select l.id, l.owner_id into learner, previous from public.learners l where l.claim_code=clean for update;
  if learner is null then raise exception 'Check the parent code from the teacher'; end if;
  if previous=who then raise exception 'Your account already manages this student'; end if;
  update public.learners set owner_id=who, claim_code=null where id=learner;
  return learner;
end $$;
create function public.claim_learner(code text) returns uuid language sql set search_path='' as $$ select private.claim_learner(code) $$;

create function private.renew_claim_code(learner uuid) returns text language plpgsql security definer set search_path='' as $$
declare code text := private.new_claim_code();
begin
  perform private.require_adult();
  update public.learners l set claim_code=code where l.id=learner and l.claim_code is not null and private.owns(l.id);
  if not found then raise exception 'Only the teacher who manages this student can make a new parent code' using errcode='42501'; end if;
  return code;
end $$;
create function public.renew_claim_code(learner uuid) returns text language sql set search_path='' as $$ select private.renew_claim_code(learner) $$;

-- Gateway only: delete a profile the caller manages, returning its student login so the gateway removes that too.
create function public.student_remove(adult uuid, learner uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare login uuid; room uuid;
begin
  if not exists(select 1 from public.learners l join auth.users u on u.id=l.owner_id
    where l.id=learner and l.owner_id=adult and l.claim_code is not null and u.email_confirmed_at is not null) then
    raise exception 'Only the teacher who created this account can delete it, before a parent takes it over' using errcode='42501';
  end if;
  select account_id into login from private.student_logins where learner_id=learner;
  update private.class_groups g set learners=array_remove(g.learners,learner) where learner=any(g.learners);
  delete from public.learners where id=learner;
  return login;
end $$;

-- While the teacher manages a profile, using quiet focus is the teacher's permission; a parent who takes over sees it on.
create or replace function private.assign_focus(members uuid[], skill int, level int, strength int, amount int, until date) returns int language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult(); x uuid; n int := 0;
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
    -- One focus at a time: a new plan replaces the current one.
    update private.focus_plans set stopped_at=now() where learner_id=x and stopped_at is null and ends_on>=current_date;
    insert into private.focus_plans(learner_id,created_by,topic,difficulty,intensity,target,ends_on)
      values(x,who,skill,level,strength,amount,until);
    n := n+1;
  end loop;
  return n;
end $$;

-- Each student is in at most one group. Keep the earliest group for anyone already in several.
update private.class_groups g set learners=array(select x from unnest(g.learners) x where not exists(
  select 1 from private.class_groups o where o.class_id=g.class_id and x=any(o.learners) and (o.created_at,o.id)<(g.created_at,g.id)));

-- Groups may be empty so a board column can exist before students are moved in.
create or replace function private.save_group(room uuid, grp uuid, label text, members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare clean uuid[]; result uuid;
begin
  perform private.require_teacher(room);
  clean := coalesce(private.class_learners(room,members),'{}'::uuid[]);
  if length(trim(coalesce(label,''))) not between 1 and 40 then raise exception 'Name the group with up to 40 characters'; end if;
  if grp is null then
    if (select count(*) from private.class_groups where class_id=room)>=30 then raise exception 'A class can have up to 30 groups'; end if;
    insert into private.class_groups(class_id,name,learners) values(room,trim(label),clean) returning id into result;
  else
    update private.class_groups g set name=trim(label), learners=clean where g.id=grp and g.class_id=room returning g.id into result;
    if result is null then raise exception 'That group no longer exists'; end if;
  end if;
  update private.class_groups g set learners=array(select x from unnest(g.learners) x where x<>all(clean))
    where g.class_id=room and g.id<>result and g.learners && clean;
  return result;
end $$;

-- Move one student to a group, or out of every group when grp is null.
create function private.move_to_group(room uuid, learner uuid, grp uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.require_teacher(room);
  if not exists(select 1 from public.class_members m where m.class_id=room and m.learner_id=learner) then raise exception 'Choose a student from this class'; end if;
  if grp is not null and not exists(select 1 from private.class_groups g where g.id=grp and g.class_id=room) then raise exception 'That group no longer exists'; end if;
  update private.class_groups g set learners=array_remove(g.learners,learner)
    where g.class_id=room and learner=any(g.learners) and g.id is distinct from grp;
  if grp is not null then
    update private.class_groups g set learners=g.learners||learner where g.id=grp and not learner=any(g.learners);
  end if;
end $$;
create function public.move_to_group(room uuid, learner uuid, grp uuid) returns void language sql set search_path='' as $$
  select private.move_to_group(room,learner,grp)
$$;

-- Same as before, plus whether the teacher still manages each profile and, for its manager, the parent code.
create or replace function private.portal_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid := private.require_adult();
begin
  return jsonb_build_object(
    'username',(select username from public.accounts where id=who),
    'role',(select portal_role from public.accounts where id=who),
    'learners',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'nickname',l.nickname,'owner',l.owner_id=who,'comparisons',l.comparisons,
      'focus_allowed',l.focus_allowed,'login',case when l.owner_id=who then a.username end,
      'managed',l.claim_code is not null,'claim_code',case when l.owner_id=who then l.claim_code end) order by l.nickname,l.id)
      from public.learners l left join private.student_logins s on s.learner_id=l.id left join public.accounts a on a.id=s.account_id
      where private.can_read(l.id)),'[]'::jsonb),
    'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'owner',c.teacher_id=who,'teacher',a.username,
      'size',(select count(*) from public.class_members m where m.class_id=c.id)) order by c.name,c.id)
      from public.classrooms c join public.accounts a on a.id=c.teacher_id where private.in_class(c.id)),'[]'::jsonb),
    'members',coalesce((select jsonb_agg(to_jsonb(m)) from public.class_members m join public.classrooms c on c.id=m.class_id
      where c.teacher_id=who or private.owns(m.learner_id)),'[]'::jsonb),
    'accesses',coalesce((select jsonb_agg(jsonb_build_object('learner',a.learner_id,'adult',a.adult_id,'username',u.username,'kind',a.access_role))
      from public.learner_access a join public.accounts u on u.id=a.adult_id where private.owns(a.learner_id)),'[]'::jsonb),
    'activities',coalesce((select jsonb_agg(case when c.teacher_id=who then to_jsonb(a) else to_jsonb(a)-'learners' end
        || jsonb_build_object('room',c.name) order by a.created_at desc)
      from private.class_activities a join public.classrooms c on c.id=a.class_id
      where c.teacher_id=who or (private.in_class(c.id) and (a.learners is null
        or exists(select 1 from unnest(a.learners) x where private.owns(x))))),'[]'::jsonb),
    'assignments',coalesce((select jsonb_agg(case when c.teacher_id=who then to_jsonb(a) else to_jsonb(a)-'learners' end order by a.due_on)
      from public.assignments a join public.classrooms c on c.id=a.class_id
      where c.teacher_id=who or (private.in_class(c.id) and (a.learners is null
        or exists(select 1 from unnest(a.learners) x where private.owns(x))))),'[]'::jsonb),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'class_id',g.class_id,'name',g.name,'learners',g.learners) order by g.created_at)
      from private.class_groups g join public.classrooms c on c.id=g.class_id where c.teacher_id=who),'[]'::jsonb),
    'focus',coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at desc)
      from private.focus_rows(array(select l.id from public.learners l where private.can_read(l.id))) f
      where f.status in ('active','paused') or f.created_at>=now()-interval '60 days'),'[]'::jsonb)
  );
end $$;

revoke execute on function private.new_claim_code(), private.create_class_students(uuid,text[]), private.claim_learner(text),
  private.renew_claim_code(uuid), private.move_to_group(uuid,uuid,uuid), public.student_remove(uuid,uuid),
  public.create_class_students(uuid,text[]), public.claim_learner(text), public.renew_claim_code(uuid), public.move_to_group(uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function private.create_class_students(uuid,text[]), private.claim_learner(text),
  private.renew_claim_code(uuid), private.move_to_group(uuid,uuid,uuid),
  public.create_class_students(uuid,text[]), public.claim_learner(text), public.renew_claim_code(uuid), public.move_to_group(uuid,uuid,uuid)
  to authenticated;
grant execute on function public.student_remove(uuid,uuid) to service_role;
