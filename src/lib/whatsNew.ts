// Bump this whenever you add a new batch of items below — that's what
// makes the popup show up again for everyone, exactly once, until they
// dismiss it. Old version strings are harmless to leave in git history.
export const WHATS_NEW_VERSION = '2026-12-partnerlee-2.4'

export interface WhatsNewItem {
  title: string
  description: string
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: '🔄 Live Google Sheet sync',
    description:
      'Connect a client\'s Google Sheet once (Content Studio → Google Sheet) and their board updates by itself whenever the sheet changes: new rows, edits, deleted rows, and the Drive link behind each title, which shows as a tap-to-open pill. Works with private sheets.',
  },
  {
    title: '🗂️ Content Studio',
    description:
      'Plan every client\'s content right here instead of separate Google Sheets. Each client gets its own board: add, rename or remove columns (text, dropdowns, dates, people, links, checkboxes…), rename statuses, and switch between Table, Board and Calendar views. Bring an existing sheet in with Import sheet — paste it, upload the file or drop the link. Everyone with an account can edit, and changes show up live for the whole team.',
  },
  {
    title: '🎉 Celebrations',
    description:
      'Confetti when you save a log, a big celebration when you hit a streak milestone (3, 7, 14, 30 and 60 days), and another when you log every workday in a month.',
  },
  {
    title: '⚡ Smoother and livelier',
    description:
      'Numbers count up, pages fade in, loading shows placeholder shapes instead of a spinner, cards lift when you hover, and the log calendar slides between months. Turn on "reduce motion" in your device settings to switch the animations off.',
  },
  {
    title: '📅 Log calendar: spot missed days',
    description:
      'Your dashboard now has a calendar of the month. Days you logged are green, missed workdays are red, and clicking a missed day opens the Daily Log for that date. Admins can see every assistant\'s calendar and who missed days.',
  },
  {
    title: '🗓️ Custom date ranges',
    description:
      'Pick any From/To dates on the dashboard, History and Growth reports, alongside quick ranges like This week and Last 30 days.',
  },
  {
    title: '✨ Every page refreshed',
    description:
      'History, Weekly input, Team, Clients, Platforms, Settings, the Activity log, Growth reports and the client report link all have the new 2.0 design.',
  },
  {
    title: '🎬 Short-form vs long-form videos',
    description:
      'When you log videos, count short-form and long-form separately. Dashboards, Production Reports and CSV exports now show the split. Older logs show their videos as "not specified" until edited.',
  },
  {
    title: '✨ Partnerlee 2.0: a fresh new look',
    description:
      'A cleaner layout across the whole app. The sidebar is grouped (Workspace, Growth, Admin), Growth pages have tabs along the top, and "Log today\'s work" is always one click away.',
  },
  {
    title: '🏠 A "Today" card on your dashboard',
    description:
      'See what you\'ve logged today, your streak, and how this week compares with last week at a glance.',
  },
  {
    title: '➕ Faster daily logging',
    description:
      'Tap – / + to count each content type, set its status with one tap, and pick Today or Yesterday in a click. A save bar stays at the bottom, and you\'ll see anything you already logged that day.',
  },
  {
    title: '⌨️ Shortcuts and a mobile tab bar',
    description:
      'Press ⌘K (Ctrl+K on Windows) to jump to any page, or N to start a new log. On phones, a bottom tab bar replaces the old full-screen menu.',
  },
  {
    title: '📥 Import Monthly Report',
    description:
      'Weekly Growth Input now has an "Import Monthly Report" option that reads a copy-paste straight from a "20XX Growth"-style sheet (two header rows, per-platform Views/Followers columns) — no reformatting needed.',
  },
  {
    title: '🆚 Platform vs Platform',
    description:
      'Pick any two platforms for a client and compare Views, Followers, Views-per-Follower and Followers-per-Day side by side, month by month — with CSV, Excel and PDF export built in.',
  },
  {
    title: '⚡ Content Impact',
    description:
      'A new page under Growth that lines up your Daily Log output against Weekly Growth results, week by week — plus a correlation score that tells you whether more content actually moves views (same week, or with a delay).',
  },
  {
    title: '👥 Multiple clients per employee',
    description: 'Assign one employee to several clients from the Team page — they\'ll get a client switcher scoped to just their own list.',
  },
  {
    title: '📊 12-KPI Growth Dashboard',
    description: 'Platform and month-range filters, plus Peak Audience, Audience Added, Best Week, and more — matching the original workbook\'s DASHBOARD tab.',
  },
]
