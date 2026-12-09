# Content Team Production Tracker

A React + TypeScript + Tailwind app backed by Supabase (Auth, Postgres, RLS) that
replaces the "Content Assistant Checklist" spreadsheet with a real internal tool.

## What's included

- Email/password auth via Supabase Auth, with role-based routing (admin vs assistant)
- `profiles`, `clients`, `production_logs` tables with indexes, triggers, and full RLS policies
- Assistant dashboard (personal totals, recent activity) and Admin dashboard (team totals + per-assistant table)
- Daily Log form (fast entry, auto day-of-week, live running total)
- History page: filter by assistant/client/date, sort, paginate, edit/delete, CSV export
- Team management (add/edit/deactivate — never hard-deletes someone with history)
- Client management (active/inactive; inactive clients drop out of the logging dropdown but stay on old records)
- Reports: production by assistant / client / content type, completed vs in-progress, production over time, CSV export
- CSV import mapped to your existing spreadsheet columns
- Content Studio: a content plan per client with your own columns and statuses, Table / Board / Calendar views, Google Sheet import and Excel export
- Toasts, confirm-before-delete dialogs, empty states, loading states, responsive layout (desktop sidebar / mobile menu)

## What you'll need to do yourself

This was built in an environment with no network access, so it's delivered as
source, not a deployed app. Getting it live takes about 15 minutes:

1. **Create a Supabase project** at [supabase.com](https://supabase.com) (free tier is fine).
2. **Run the schema.** Open your project → SQL Editor → New Query → paste the
   contents of `supabase/schema.sql` → Run. This creates all tables, indexes,
   triggers, and RLS policies in one go.
3. **Turn off "Confirm email"** (Authentication → Providers → Email → toggle off
   "Confirm email") so accounts created from the app's "Add Member" dialog can log
   in immediately without clicking an email link. If you'd rather keep email
   confirmation on, new members just need to confirm once before their first login.
4. **Copy your API keys.** Project Settings → API → copy the Project URL and the
   `anon public` key.
5. **Configure the app.** Copy `.env.example` to `.env` and paste those two values in.
6. **Install and run:**
   ```bash
   npm install
   npm run dev
   ```
7. **Create your first account.** Sign up (or have the app auto-create your account
   the first time you sign in via Supabase's Auth UI, or simplest: go to
   Authentication → Users → Add User in the Supabase dashboard, using your own
   email/password). **The very first user created automatically becomes admin**
   (see the `handle_new_user` trigger in the schema) — everyone after that starts
   as an assistant. Promote anyone to admin later from the Team page.
8. **Deploy.** `npm run build` produces a `dist/` folder — drag it into Netlify,
   or connect the repo to Vercel. Add the same two env vars in your host's
   dashboard.

## A note on adding team members from the app

The "Add Member" dialog in Team uses Supabase's public sign-up call, which is the
only option available without a server. It works well, but two things to know:

- It briefly logs the new account in as itself during creation, then Supabase
  switches back automatically — this is standard `supabase-js` behavior, not a bug.
- For a cleaner flow with no session juggling, the production-grade approach is a
  Supabase Edge Function that uses the **service role key** to call
  `supabase.auth.admin.createUser()` server-side. That's a ~20-line function if you
  want to add it later; the current dialog is a fully working stand-in.

## Other Work entries (no client, still counts toward your streak)

The Daily Log form has a "Client Work" / "Other Work" toggle. Other Work is
for days that weren't client production — internal tasks, training, admin,
helping a teammate, etc. — where picking a client and typing production
counts wouldn't make sense:

- Client is optional — pick one from the dropdown if the work relates to a client, or leave it blank
- Production counts/statuses are hidden and saved as zero
- The Notes box becomes required — a short description of what was worked on
- It still counts as an active day for the streak and contribution heatmap,
  so logging a non-production day doesn't cost you your streak

Run `supabase/migrations/008_other_work_logs.sql` after the earlier
migrations to add this (it makes `production_logs.client_id` nullable and
adds an `is_other_work` flag with a check constraint enforcing that a row is
either normal client production or a flagged, client-less Other Work entry —
never neither, never both). History and Reports both got an "Other Work"
filter option and label to match.

Run `supabase/migrations/009_other_work_optional_client.sql` after 008 to
allow an optional client on Other Work entries (client work still requires
one). It also excludes Other Work from the public view-only client report, so
tagged internal work never shows up to clients. History/Reports/dashboards
show these as "Other Work · Client name", and picking that client in a filter
includes them.

Run `supabase/migrations/010_other_work_client_name_and_items.sql` after 009.
Other Work entries can now also carry item counts (optional — they show up in
totals, dashboards and History), and the client dropdown has an "Other — not in
list" option that lets the assistant type a client's name (`other_client_name`).
Only Other Work rows that have items appear in a client's public report.

**Short-form vs long-form videos:** run `supabase/migrations/011_video_formats.sql`
after 010. It adds `videos_edited_short_count`, `videos_edited_long_count`,
`videos_reedited_short_count` and `videos_reedited_long_count`. The existing
`videos_edited_count` / `videos_reedited_count` stay the totals (so nothing else
changes); the new columns say how many of them were short-form or long-form.
Logs saved before this show their videos as "not specified". Until the
migration is run, the Daily Log still saves, just without the format split.

**Move notes to Other Work:** on a Client Work entry, once Notes has text, a
"Move to Other Work" button creates a separate Other Work entry for the same
date (tagged to the same client, no items) using that text, and clears the note
on the client entry.

**Dashboards:** Other Work has its own amber-styled section, separate from the
green production widgets. Assistants see *Your Other Work* (their entries in the
selected range, with client tag and what they worked on). Admins see *Team Other
Work* (entries per assistant plus recent entries with names) and an extra
"Other Work" column in the Individual Performance table.

## Content Studio (content planning per client)

Run `supabase/migrations/012_content_studio.sql` after 011. Until it's run, the
Content Studio page shows a card asking for it; nothing else is affected.

Content Studio replaces the per-client Google Sheets used for content planning.
Each client gets its own board:

- **Columns you choose.** Every board starts with Title, Post date, Status,
  Assigned to, Platform, Type and Video length. Add your own columns (text, long
  text, number, date, dropdown, tags, checkbox, link, person) from the "+" at the
  end of the table header. Rename, reorder, hide or delete them from each
  column's menu. Built-in columns (except Title and Status) can be renamed or
  hidden too.
- **Your own statuses.** "Statuses" lets you rename, recolor, reorder, add or
  remove statuses and mark which ones count as done.
- **Three views.** Table (edit in place), Board (drag cards between statuses)
  and Calendar (drag to change the post date). Clicking an item opens all of its
  fields in a side panel.
- **Import sheet.** Paste rows straight from Google Sheets, upload an .xlsx/.csv
  file, or paste a Google Sheet link (the sheet must be shared as "Anyone with
  the link"). Each sheet column is matched to an existing column or becomes a
  new one, and statuses and people are matched by name. **Export** downloads
  the board as Excel.
- **Google Sheet sync (live).** Run `supabase/migrations/013_studio_sheet_sync.sql`
  after 012. Then on a client's board click **Google Sheet → Connect**, copy
  the code it shows, and in that client's sheet open **Extensions → Apps
  Script**, paste it, press Save, pick `setup` and press **Run** (allow access;
  if Google says the app isn't verified, choose Advanced → Go to …, since it's
  your own script). The app then asks where each sheet column goes, once.
  From then on, every edit in the sheet (new rows, changed cells, deleted rows,
  and the link behind each title) updates the board within seconds while
  someone has Content Studio open, or the next time anyone opens it. The sheet
  stays the main copy for the matched columns; items and columns added in the
  app are left alone. Rows are matched by the title's link (or the title if
  it has no link), so items imported earlier are picked up instead of
  duplicated. Works with private sheets. The sheet also re-sends every 5
  minutes as a safety net.
- **Who can edit:** every active account (admins and assistants) can view and
  edit every client's board, including the columns and statuses. Clients'
  share links don't include Content Studio. Changes appear live for everyone.

## Client view-only report links

Each client (Clients page → the link icon on a row) can get a **view-only Growth
Tracker report** — no client login required. It mirrors the internal Growth
Tracker module (Dashboard, Monthly Summary, Content Impact, Platform vs
Platform), read-only, with the same filters, charts, and tables:

- Filterable per tab (year, platform, month range, comparison year, etc.)
- Printable (`Print this view` opens the browser print dialog with filters and
  tab nav hidden) and exportable to CSV per tab
- Shows only that one client's data — never other clients, never the raw
  production log, never internal notes, never which assistant did the work
- Revocable any time; generating a new link retires the old one automatically

This is implemented as a random token (`client_share_links` table) checked by
security-definer Postgres RPCs (`get_client_report_info`,
`get_client_growth_platforms`, `get_client_growth_weekly_metrics`,
`get_client_growth_production_summary`) rather than RLS on the base tables, so
anonymous visitors never get direct table access — only whatever those
functions choose to return. Run `supabase/migrations/006_client_share_links.sql`
and `supabase/migrations/007_client_growth_report.sql` after the base schema
(and after the Growth Tracker migrations) to add this.

## CSV import — mapping your spreadsheet

Your existing file has one tab per assistant (`Regine DG`, `Jasmin`, `Nimfa`) with
columns `Date, Day, Client Name, Videos Edited, Videos Re-edited, Carousels Edited,
Carousels Re-edited, Text Posts Prepared, Text Posts Re-edited` (each with
Count/Checked/Submitted sub-columns).

To import a tab:

1. In Google Sheets/Excel, export that one tab as CSV.
2. Add an `Assistant` column to the CSV with that person's exact full name (matching
   their `full_name` in the Team page) — the importer needs this since the original
   sheet only implied the assistant via the tab name.
3. On the **Reports** page, click **Import CSV** and select the file.

The importer matches columns by header name (`Client Name` or `Client`, `Videos
Edited`, `Videos Re-edited`, etc.), creates any client it doesn't recognize, treats
`X` as Completed and `/` as In Progress in the `*Checked` columns (defaulting to
Completed if left blank), and skips rows missing a date, client, or assistant name
— reporting how many rows it skipped so you can fix and re-import them.

## Design notes

The UI uses hand-built Tailwind components (Button, Card, Badge, Dialog, etc.)
styled in the shadcn/ui spirit rather than pulling in Radix primitives — this kept
the dependency list installable without a live network check. If you'd like the
full shadcn/ui CLI-managed components instead, run `npx shadcn@latest init` and
swap the imports in `src/components/ui/` at your own pace; the rest of the app
doesn't care which Button implementation it's using.

## Project structure

```
src/
  components/     UI primitives, dialogs, layout (sidebar, app shell), dashboard widgets
  contexts/       Auth + Toast providers
  hooks/          useProductionLogs (filtering/pagination)
  lib/            Supabase client, utils
  pages/          One file per route
  types/          Database types + shared constants (PRODUCTION_FIELDS, totalItems)
supabase/
  schema.sql      Tables, indexes, triggers, RLS — run this once in the SQL editor
```
