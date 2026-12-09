-- =====================================================================
-- 013: Google Sheets live sync for Content Studio
--
-- Each client's board can be connected to one Google Sheet. A small Apps
-- Script inside that sheet (the app shows it, with this board's token)
-- sends the sheet's cells + the link behind each cell here whenever the
-- sheet changes. The app then updates the board's items to match.
--
-- Run after 012_content_studio.sql.
-- =====================================================================

create table if not exists public.content_sheet_links (
  client_id   uuid primary key references public.clients(id) on delete cascade,
  -- Secret the sheet's script sends with every update. Anyone holding it
  -- can replace this board's sheet snapshot (not read anything).
  token       text not null unique check (length(token) >= 24),
  tab         text,
  -- Where each sheet column goes, keyed by the sheet's header text:
  -- { "targets": { "Topic": "core:title", "Hook": "field:<uuid>", ... } }
  mapping     jsonb,
  -- Last cells the sheet sent: { "tab": "...", "grid": [[...]], "links": [[...]] }
  snapshot    jsonb,
  pushed_at   timestamptz,
  -- Which snapshot the board was last updated from (so only one open
  -- browser applies each update).
  applied_at  timestamptz,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.content_sheet_links enable row level security;

drop policy if exists "content_sheet_links_members" on public.content_sheet_links;
create policy "content_sheet_links_members" on public.content_sheet_links
  for all using (public.is_active_member()) with check (public.is_active_member());

-- ---------------------------------------------------------------------
-- Called by the sheet's Apps Script (no login, so it uses the anon key).
-- Only stores the snapshot for the board whose token matches.
-- ---------------------------------------------------------------------
create or replace function public.studio_sheet_push(p_token text, p_tab text, p_grid jsonb, p_links jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if p_token is null or length(p_token) < 24 then
    return 'bad_token';
  end if;
  if jsonb_typeof(p_grid) is distinct from 'array' then
    return 'bad_data';
  end if;
  if pg_column_size(p_grid) + pg_column_size(coalesce(p_links, '[]'::jsonb)) > 5000000 then
    return 'too_big';
  end if;
  update public.content_sheet_links
     set snapshot  = jsonb_build_object('tab', p_tab, 'grid', p_grid, 'links', coalesce(p_links, '[]'::jsonb)),
         tab       = coalesce(p_tab, tab),
         pushed_at = now()
   where token = p_token;
  get diagnostics n = row_count;
  return case when n = 1 then 'ok' else 'unknown_token' end;
end;
$$;

revoke all on function public.studio_sheet_push(text, text, jsonb, jsonb) from public;
grant execute on function public.studio_sheet_push(text, text, jsonb, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------
-- An open browser calls this before applying a snapshot; it returns true
-- for exactly one caller per snapshot.
-- ---------------------------------------------------------------------
create or replace function public.studio_sheet_claim(p_client uuid, p_pushed timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_active_member() then
    return false;
  end if;
  update public.content_sheet_links
     set applied_at = p_pushed
   where client_id = p_client
     and pushed_at = p_pushed
     and (applied_at is null or applied_at < p_pushed);
  return found;
end;
$$;

revoke all on function public.studio_sheet_claim(uuid, timestamptz) from public;
grant execute on function public.studio_sheet_claim(uuid, timestamptz) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.content_sheet_links;
exception when duplicate_object then null; when undefined_object then null; end $$;

notify pgrst, 'reload schema';
