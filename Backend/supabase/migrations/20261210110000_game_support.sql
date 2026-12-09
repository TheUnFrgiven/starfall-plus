-- The oldest game version the server still accepts for online play. Older builds keep playing offline
-- and ask for an update; their answers wait on the device. Builds before 0.2.0 do not ask and are
-- still served as before. To require an update, raise min_version, for example:
--   update private.game_settings set min_version = '0.2.0';

create table private.game_settings (
  only_row boolean primary key default true check (only_row),
  min_version text not null default '0.1.1' check (min_version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$')
);
insert into private.game_settings default values;
revoke all on private.game_settings from public, anon, authenticated;

-- Asked before sign-in, so it is open to anonymous callers and reveals nothing else.
create function public.game_support() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('min_version', coalesce((select min_version from private.game_settings), '0.0.0'))
$$;
revoke execute on function public.game_support() from public;
grant execute on function public.game_support() to anon, authenticated;
