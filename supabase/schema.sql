-- English Coach · esquema de Supabase (pegar entero en SQL Editor → Run). Se puede volver a ejecutar.

-- 1) Una fila de progreso por usuario
create table if not exists public.progress (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  state      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2) Row Level Security: cada usuario solo ve y toca su propia fila
alter table public.progress enable row level security;

revoke all on table public.progress from anon, public;
grant select, insert, update on table public.progress to authenticated;   -- sin DELETE

drop policy if exists "progress: leer la propia"       on public.progress;
drop policy if exists "progress: crear la propia"      on public.progress;
drop policy if exists "progress: actualizar la propia" on public.progress;

create policy "progress: leer la propia" on public.progress
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "progress: crear la propia" on public.progress
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "progress: actualizar la propia" on public.progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3) Guardado atómico con «gana el más reciente»: inserta o actualiza la fila del usuario
--    SOLO si el estado que llega no es más antiguo que el guardado. Devuelve true si guardó,
--    false si la nube ya tenía uno más reciente (otra pestaña u otro dispositivo).
--    security invoker: se ejecuta con los permisos del usuario, así que RLS sigue aplicando.
create or replace function public.save_progress(p_state jsonb, p_updated_at timestamptz)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.progress as p (user_id, state, updated_at)
  values (auth.uid(), p_state, p_updated_at)
  on conflict (user_id) do update
    set state = excluded.state, updated_at = excluded.updated_at
    where p.updated_at <= excluded.updated_at;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.save_progress(jsonb, timestamptz) from public, anon;
grant execute on function public.save_progress(jsonb, timestamptz) to authenticated;
