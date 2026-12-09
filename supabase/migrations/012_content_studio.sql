-- =====================================================================
-- 012: Content Studio
--
-- One content board per client, replacing the per-client Google Sheets.
-- Every board has a few core fields the app understands (title, post
-- date, status, assignee, platform, content type, short/long video),
-- plus any number of CUSTOM fields the team adds themselves
-- ("Hook", "CTA", "Product", …), because every client's sheet looks
-- different.
--
-- Who can do what: everyone with an active account (admins and
-- assistants) can view and edit every board, add/rename/reorder/delete
-- fields, and change a board's status list. Clients without an account
-- (share links) get no access here.
--
-- Run AFTER 011_video_formats.sql. Safe to run more than once.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Helper: is the signed-in user an active team member?
-- ---------------------------------------------------------------------
create or replace function public.is_active_member()
returns boolean as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active'
  );
$$ language sql security definer stable set search_path = public;

grant execute on function public.is_active_member() to authenticated;

-- Team members' names, for the "Assigned to" field. Profiles are private
-- to admins under RLS, so this exposes only id + name of active members.
create or replace function public.list_team_members()
returns table (id uuid, full_name text) as $$
  select p.id, p.full_name
  from public.profiles p
  where p.status = 'active' and public.is_active_member()
  order by p.full_name;
$$ language sql security definer stable set search_path = public;

grant execute on function public.list_team_members() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Boards: one per client. Holds the board's status list and the
--    labels/visibility of the core fields.
--
--    statuses: [{ "id": "idea", "label": "Idea", "color": "slate", "done": false }, …]
--    "done": true marks statuses that count as finished work (the Daily
--    Log offers to log items that reach one).
-- ---------------------------------------------------------------------
create table if not exists public.content_boards (
  client_id uuid primary key references public.clients(id) on delete cascade,
  statuses jsonb not null default '[
    {"id":"idea","label":"Idea","color":"slate","done":false},
    {"id":"in_progress","label":"In progress","color":"amber","done":false},
    {"id":"for_review","label":"For review","color":"violet","done":false},
    {"id":"approved","label":"Approved","color":"sky","done":false},
    {"id":"scheduled","label":"Scheduled","color":"teal","done":false},
    {"id":"posted","label":"Posted","color":"pine","done":true}
  ]'::jsonb,
  -- { "core": { "platform": { "label": "Channel", "hidden": false }, … }, "order": ["title", "<field uuid>", …] }
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

-- ---------------------------------------------------------------------
-- 3. Custom fields per client.
--    type: text | long_text | number | date | select | multi_select |
--          checkbox | url | person
--    options (select / multi_select): [{ "id": "a1", "label": "Reel", "color": "pine" }, …]
-- ---------------------------------------------------------------------
create table if not exists public.content_fields (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  type text not null default 'text'
    check (type in ('text','long_text','number','date','select','multi_select','checkbox','url','person')),
  options jsonb not null default '[]'::jsonb,
  position double precision not null default 0,
  hidden boolean not null default false,
  width integer,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_content_fields_client on public.content_fields (client_id, position);

-- ---------------------------------------------------------------------
-- 4. Content items (one row = one planned post/video/carousel).
--    Custom field values live in "values", keyed by content_fields.id.
-- ---------------------------------------------------------------------
create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  title text not null default '',
  post_date date,
  status text not null default 'idea',
  assignee_id uuid references public.profiles(id) on delete set null,
  platform text,
  -- video | carousel | text_post | other
  content_type text check (content_type is null or content_type in ('video','carousel','text_post','other')),
  -- short | long (videos only)
  video_format text check (video_format is null or video_format in ('short','long')),
  "values" jsonb not null default '{}'::jsonb,
  position double precision not null default 0,
  -- Set when the item reaches a "done" status; cleared if it moves back.
  completed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_content_items_client_date on public.content_items (client_id, post_date);
create index if not exists idx_content_items_assignee on public.content_items (assignee_id);
create index if not exists idx_content_items_completed on public.content_items (completed_by, completed_at);

-- updated_at bookkeeping (set_updated_at() comes from schema.sql)
drop trigger if exists trg_content_boards_updated on public.content_boards;
create trigger trg_content_boards_updated before update on public.content_boards
  for each row execute function public.set_updated_at();
drop trigger if exists trg_content_fields_updated on public.content_fields;
create trigger trg_content_fields_updated before update on public.content_fields
  for each row execute function public.set_updated_at();
drop trigger if exists trg_content_items_updated on public.content_items;
create trigger trg_content_items_updated before update on public.content_items
  for each row execute function public.set_updated_at();

-- When a field is deleted, drop its values from every item of that client.
create or replace function public.content_fields_cleanup()
returns trigger as $$
begin
  update public.content_items
    set "values" = "values" - old.id::text
    where client_id = old.client_id and "values" ? old.id::text;
  return old;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_content_fields_cleanup on public.content_fields;
create trigger trg_content_fields_cleanup after delete on public.content_fields
  for each row execute function public.content_fields_cleanup();

-- ---------------------------------------------------------------------
-- 5. Row level security: every active member can read and write.
-- ---------------------------------------------------------------------
alter table public.content_boards enable row level security;
alter table public.content_fields enable row level security;
alter table public.content_items enable row level security;

drop policy if exists "content_boards_members" on public.content_boards;
create policy "content_boards_members" on public.content_boards
  for all using (public.is_active_member()) with check (public.is_active_member());

drop policy if exists "content_fields_members" on public.content_fields;
create policy "content_fields_members" on public.content_fields
  for all using (public.is_active_member()) with check (public.is_active_member());

drop policy if exists "content_items_members" on public.content_items;
create policy "content_items_members" on public.content_items
  for all using (public.is_active_member()) with check (public.is_active_member());

-- ---------------------------------------------------------------------
-- 6. Live updates, so several people can edit the same board at once.
-- ---------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.content_items;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.content_fields;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.content_boards;
exception when duplicate_object then null; when undefined_object then null; end $$;

notify pgrst, 'reload schema';
