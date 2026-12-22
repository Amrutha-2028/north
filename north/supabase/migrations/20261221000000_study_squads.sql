-- Study squads for North's Compass.
--
-- A squad is a small group of friends who focus "together": they share a
-- 6-character code, see each other focusing live (Supabase Realtime presence,
-- no table needed) and work toward a weekly team goal of focus minutes.
--
-- Privacy model: the browser never reads or writes these tables directly.
-- Row level security is on with no policies, and the only way in is through
-- the three functions below, which each touch a single squad you already
-- know the code for. Nobody can list squads or read another squad's members.
-- Members are identified by a random id made on their device plus a display
-- name they choose (a first name or nickname); no accounts, no emails.

create table if not exists public.squads (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  weekly_goal_minutes integer not null default 300 check (weekly_goal_minutes between 30 and 3000),
  created_at timestamptz not null default now()
);

create table if not exists public.squad_sessions (
  id bigint generated always as identity primary key,
  squad_code text not null references public.squads (code) on delete cascade,
  member_id uuid not null,
  member_name text not null check (char_length(btrim(member_name)) between 1 and 24),
  minutes integer not null check (minutes between 1 and 240),
  planet text check (planet is null or char_length(planet) <= 20),
  created_at timestamptz not null default now()
);

create index if not exists squad_sessions_code_time on public.squad_sessions (squad_code, created_at desc);
create index if not exists squad_sessions_member_time on public.squad_sessions (member_id, created_at desc);

alter table public.squads enable row level security;
alter table public.squad_sessions enable row level security;
revoke all on public.squads, public.squad_sessions from anon, authenticated;

-- Create a squad. The code comes from the server, using gen_random_uuid()
-- (cryptographically random) over an alphabet without look-alike characters.
create or replace function public.create_squad(p_name text, p_goal integer default 300)
returns table (code text, name text, weekly_goal_minutes integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea;
  new_code text;
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 40 then
    raise exception 'Squad name must be 1 to 40 characters';
  end if;
  for attempt in 1..10 loop
    raw := uuid_send(gen_random_uuid());
    new_code := '';
    for i in 0..5 loop
      new_code := new_code || substr(alphabet, 1 + (get_byte(raw, i) % 32), 1);
    end loop;
    begin
      insert into squads (code, name, weekly_goal_minutes)
      values (new_code, btrim(p_name), least(greatest(coalesce(p_goal, 300), 30), 3000));
      return query select s.code, s.name, s.weekly_goal_minutes from squads s where s.code = new_code;
      return;
    exception when unique_violation then
      -- Collision: try another code.
    end;
  end loop;
  raise exception 'Could not make a squad code. Try again.';
end;
$$;

-- Look up one squad by code, with this week's team total and each member's
-- minutes (weeks start Monday, UTC).
create or replace function public.get_squad(p_code text)
returns table (code text, name text, weekly_goal_minutes integer, week_minutes integer, members jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.code,
    s.name,
    s.weekly_goal_minutes,
    coalesce((
      select sum(x.minutes)::integer from squad_sessions x
      where x.squad_code = s.code and x.created_at >= date_trunc('week', now())
    ), 0),
    coalesce((
      select jsonb_agg(m order by m.minutes desc)
      from (
        select x.member_id, (array_agg(x.member_name order by x.created_at desc))[1] as name, sum(x.minutes)::integer as minutes
        from squad_sessions x
        where x.squad_code = s.code and x.created_at >= date_trunc('week', now())
        group by x.member_id
      ) m
    ), '[]'::jsonb)
  from squads s
  where s.code = upper(btrim(p_code));
$$;

-- Log a finished focus session for a member of a squad.
create or replace function public.log_squad_session(
  p_code text,
  p_member uuid,
  p_name text,
  p_minutes integer,
  p_planet text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  squad_code_clean text := upper(btrim(p_code));
begin
  if not exists (select 1 from squads where squads.code = squad_code_clean) then
    raise exception 'No squad with that code';
  end if;
  -- At most 12 hours a day per member, so the team total stays honest.
  if (
    select coalesce(sum(x.minutes), 0) from squad_sessions x
    where x.member_id = p_member and x.created_at > now() - interval '1 day'
  ) + p_minutes > 720 then
    raise exception 'Daily focus limit reached';
  end if;
  insert into squad_sessions (squad_code, member_id, member_name, minutes, planet)
  values (squad_code_clean, p_member, btrim(p_name), p_minutes, nullif(btrim(p_planet), ''));
end;
$$;

revoke execute on function public.create_squad(text, integer) from public;
revoke execute on function public.get_squad(text) from public;
revoke execute on function public.log_squad_session(text, uuid, text, integer, text) from public;
grant execute on function public.create_squad(text, integer) to anon, authenticated;
grant execute on function public.get_squad(text) to anon, authenticated;
grant execute on function public.log_squad_session(text, uuid, text, integer, text) to anon, authenticated;
