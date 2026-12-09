// Content Studio: types and helpers shared by the views.
import { format, isValid, parse, parseISO } from 'date-fns'

export type FieldType =
  | 'text'
  | 'long_text'
  | 'number'
  | 'date'
  | 'select'
  | 'multi_select'
  | 'checkbox'
  | 'url'
  | 'person'

export type ChipColor = 'slate' | 'amber' | 'violet' | 'sky' | 'teal' | 'pine' | 'clay' | 'rose' | 'blue' | 'lime'

export const CHIP_COLORS: ChipColor[] = ['slate', 'amber', 'violet', 'sky', 'teal', 'pine', 'clay', 'rose', 'blue', 'lime']

/** Full class strings so Tailwind keeps them. */
export const CHIP_CLASS: Record<ChipColor, string> = {
  slate: 'bg-ink-100 text-ink-700 ring-ink-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200',
  teal: 'bg-teal-50 text-teal-700 ring-teal-200',
  pine: 'bg-pine-50 text-pine-700 ring-pine-100',
  clay: 'bg-clay-50 text-clay-600 ring-clay-100',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  lime: 'bg-lime-50 text-lime-800 ring-lime-200',
}

export const DOT_CLASS: Record<ChipColor, string> = {
  slate: 'bg-ink-400',
  amber: 'bg-amber-500',
  violet: 'bg-violet-500',
  sky: 'bg-sky-500',
  teal: 'bg-teal-500',
  pine: 'bg-pine-500',
  clay: 'bg-clay-500',
  rose: 'bg-rose-500',
  blue: 'bg-blue-500',
  lime: 'bg-lime-500',
}

export interface SelectOption {
  id: string
  label: string
  color: ChipColor
}

export interface StatusOption extends SelectOption {
  /** Counts as finished work (offered to the Daily Log). */
  done: boolean
}

export interface StudioField {
  id: string
  client_id: string
  name: string
  type: FieldType
  options: SelectOption[]
  position: number
  hidden: boolean
  width: number | null
}

export type CoreKey = 'title' | 'post_date' | 'status' | 'assignee_id' | 'platform' | 'content_type' | 'video_format'

export interface BoardSettings {
  core?: Partial<Record<CoreKey, { label?: string; hidden?: boolean }>>
}

export interface StudioBoard {
  client_id: string
  statuses: StatusOption[]
  settings: BoardSettings
}

export type ContentType = 'video' | 'carousel' | 'text_post' | 'other'
export type VideoFormat = 'short' | 'long'

export interface StudioItem {
  id: string
  client_id: string
  title: string
  post_date: string | null
  status: string
  assignee_id: string | null
  platform: string | null
  content_type: ContentType | null
  video_format: VideoFormat | null
  values: Record<string, unknown>
  position: number
  completed_at: string | null
  completed_by: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface TeamMember {
  id: string
  full_name: string
}

export const DEFAULT_STATUSES: StatusOption[] = [
  { id: 'idea', label: 'Idea', color: 'slate', done: false },
  { id: 'in_progress', label: 'In progress', color: 'amber', done: false },
  { id: 'for_review', label: 'For review', color: 'violet', done: false },
  { id: 'approved', label: 'Approved', color: 'sky', done: false },
  { id: 'scheduled', label: 'Scheduled', color: 'teal', done: false },
  { id: 'posted', label: 'Posted', color: 'pine', done: true },
]

export const CORE_DEFAULT_LABEL: Record<CoreKey, string> = {
  title: 'Title',
  post_date: 'Post date',
  status: 'Status',
  assignee_id: 'Assigned to',
  platform: 'Platform',
  content_type: 'Type',
  video_format: 'Video length',
}

/** Core fields that can be hidden (Title and Status always show). */
export const HIDEABLE_CORE: CoreKey[] = ['post_date', 'assignee_id', 'platform', 'content_type', 'video_format']

export const CONTENT_TYPES: { value: ContentType; label: string }[] = [
  { value: 'video', label: 'Video' },
  { value: 'carousel', label: 'Carousel' },
  { value: 'text_post', label: 'Text post' },
  { value: 'other', label: 'Other' },
]

export const VIDEO_FORMATS: { value: VideoFormat; label: string }[] = [
  { value: 'short', label: 'Short-form' },
  { value: 'long', label: 'Long-form' },
]

export const PLATFORM_SUGGESTIONS = ['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'X', 'Threads', 'Pinterest']

export const FIELD_TYPES: { value: FieldType; label: string; hint: string }[] = [
  { value: 'text', label: 'Text', hint: 'Short text, like a hook or CTA' },
  { value: 'long_text', label: 'Long text', hint: 'Captions, scripts, notes' },
  { value: 'number', label: 'Number', hint: 'Budget, duration, count' },
  { value: 'date', label: 'Date', hint: 'Shoot date, deadline' },
  { value: 'select', label: 'Dropdown', hint: 'Pick one, with colors' },
  { value: 'multi_select', label: 'Tags', hint: 'Pick several' },
  { value: 'checkbox', label: 'Checkbox', hint: 'Yes / no' },
  { value: 'url', label: 'Link', hint: 'Canva, Drive, final post' },
  { value: 'person', label: 'Person', hint: 'A team member' },
]

export function coreLabel(board: StudioBoard | null, key: CoreKey) {
  return board?.settings?.core?.[key]?.label?.trim() || CORE_DEFAULT_LABEL[key]
}

export function coreHidden(board: StudioBoard | null, key: CoreKey) {
  if (key === 'title' || key === 'status') return false
  return !!board?.settings?.core?.[key]?.hidden
}

export function statusOf(board: StudioBoard | null, id: string): StatusOption {
  const list = board?.statuses?.length ? board.statuses : DEFAULT_STATUSES
  return list.find((s) => s.id === id) ?? { id, label: id || 'No status', color: 'slate', done: false }
}

export function newOptionId() {
  return Math.random().toString(36).slice(2, 9)
}

export function slugId(label: string) {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24)
  return base || newOptionId()
}

export function nextColor(used: number): ChipColor {
  return CHIP_COLORS[used % CHIP_COLORS.length]
}

/** Position between two neighbours, for drag-and-drop ordering. */
export function between(a: number | undefined, b: number | undefined) {
  if (a === undefined && b === undefined) return 1000
  if (a === undefined) return (b as number) - 1000
  if (b === undefined) return a + 1000
  return (a + b) / 2
}

// ---------- Value display / parsing ----------

export function displayValue(field: StudioField, value: unknown, team: TeamMember[]): string {
  if (value === null || value === undefined || value === '') return ''
  switch (field.type) {
    case 'checkbox':
      return value ? 'Yes' : 'No'
    case 'select':
      return field.options.find((o) => o.id === value)?.label ?? ''
    case 'multi_select':
      return (Array.isArray(value) ? value : [])
        .map((id) => field.options.find((o) => o.id === id)?.label)
        .filter(Boolean)
        .join(', ')
    case 'person':
      return team.find((m) => m.id === value)?.full_name ?? ''
    case 'date':
      return typeof value === 'string' && isValid(parseISO(value)) ? format(parseISO(value), 'MMM d, yyyy') : String(value)
    default:
      return String(value)
  }
}

const DATE_PATTERNS = [
  'yyyy-MM-dd',
  'M/d/yyyy',
  'M/d/yy',
  'MM/dd/yyyy',
  'd/M/yyyy',
  'MMM d, yyyy',
  'MMMM d, yyyy',
  'MMM d yyyy',
  'd MMM yyyy',
  'd MMMM yyyy',
  'EEE, MMM d, yyyy',
  'EEEE, MMMM d, yyyy',
  'MMM d',
  'MMMM d',
  'M/d',
]

/** Turns whatever a sheet had ("3/14/2026", "Mar 14", 46095) into yyyy-MM-dd, or null. */
export function parseLooseDate(raw: unknown, refYear = new Date().getFullYear()): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (raw instanceof Date && isValid(raw)) return format(raw, 'yyyy-MM-dd')
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    // Excel / Sheets serial date
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000))
    return format(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), 'yyyy-MM-dd')
  }
  const s = String(raw).trim()
  if (!s) return null
  const ref = new Date(refYear, 0, 1)
  for (const p of DATE_PATTERNS) {
    const d = parse(s, p, ref)
    if (isValid(d) && d.getFullYear() > 1990 && d.getFullYear() < 2100) return format(d, 'yyyy-MM-dd')
  }
  const d = new Date(s)
  return isValid(d) && d.getFullYear() > 1990 ? format(d, 'yyyy-MM-dd') : null
}

export function looksLikeUrl(s: string) {
  return /^(https?:\/\/|www\.)\S+$/i.test(s.trim())
}

const TRUE_WORDS = ['yes', 'y', 'true', 'done', '✓', '✔', 'x', '1', 'checked', 'oo']
const FALSE_WORDS = ['no', 'n', 'false', '0', '', 'unchecked', 'hindi']

/** Guess a field type from a column's sample values (used by the import). */
export function guessFieldType(header: string, samples: string[]): FieldType {
  const vals = samples.map((v) => v.trim()).filter(Boolean)
  const h = header.toLowerCase()
  if (!vals.length) return /link|url/.test(h) ? 'url' : 'text'
  if (vals.every((v) => looksLikeUrl(v))) return 'url'
  if (vals.every((v) => TRUE_WORDS.includes(v.toLowerCase()) || FALSE_WORDS.includes(v.toLowerCase()))) return 'checkbox'
  if (/date|deadline|due|schedule/.test(h) && vals.every((v) => parseLooseDate(v))) return 'date'
  if (vals.every((v) => /^-?[\d,]+(\.\d+)?$/.test(v))) return 'number'
  const distinct = new Set(vals.map((v) => v.toLowerCase()))
  if (vals.some((v) => v.length > 90)) return 'long_text'
  if (vals.length >= 4 && distinct.size <= Math.max(2, Math.min(12, Math.ceil(vals.length / 2)))) return 'select'
  return 'text'
}

export function toBool(v: string) {
  return TRUE_WORDS.includes(v.trim().toLowerCase())
}

/** Match a sheet's text to one of our content types. */
export function parseContentType(v: string): ContentType | null {
  const s = v.toLowerCase()
  if (!s.trim()) return null
  if (/carousel|slide|album/.test(s)) return 'carousel'
  if (/video|reel|short|tiktok|youtube|vlog|clip/.test(s)) return 'video'
  if (/text|caption|post|status|tweet|thread|static|image|graphic|photo/.test(s)) return 'text_post'
  return 'other'
}

export function parseVideoFormat(v: string): VideoFormat | null {
  const s = v.toLowerCase()
  if (/long|full|vlog|episode|podcast|>\s*1|horizontal|16:9/.test(s)) return 'long'
  if (/short|reel|tiktok|vertical|9:16|story|<\s*1/.test(s)) return 'short'
  return null
}

// ---------- Title link ----------
// A sheet's title cell often links to the Drive file / doc for that post.
// It's kept in the item's values under this reserved key (not a column).
export const TITLE_LINK = '_title_link'

export function normalizeUrl(s: string) {
  const t = s.trim()
  if (!t) return ''
  return /^www\./i.test(t) ? `https://${t}` : t
}

export function titleLinkOf(item: Pick<StudioItem, 'values'>): string | null {
  const v = item.values?.[TITLE_LINK]
  return typeof v === 'string' && /^https?:\/\//i.test(v) ? v : null
}

/** Short name for a link pill, e.g. "Drive", "Canva". */
export function linkLabel(url: string) {
  let host = ''
  try {
    host = new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'Link'
  }
  if (host === 'drive.google.com') return 'Drive'
  if (host === 'docs.google.com') {
    if (url.includes('/spreadsheets/')) return 'Sheets'
    if (url.includes('/presentation/')) return 'Slides'
    return 'Docs'
  }
  if (host.endsWith('canva.com')) return 'Canva'
  if (host.endsWith('youtube.com') || host === 'youtu.be') return 'YouTube'
  if (host.endsWith('dropbox.com')) return 'Dropbox'
  if (host.endsWith('frame.io')) return 'Frame.io'
  if (host.endsWith('notion.so') || host.endsWith('notion.site')) return 'Notion'
  return 'Link'
}
