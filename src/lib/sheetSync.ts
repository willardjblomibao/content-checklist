import { TITLE_LINK, type StatusOption, type StudioBoard, type StudioField, type StudioItem, type TeamMember, type CoreKey } from './studio'
import { clean, planImport, type Grid, type ImportPlan, type Target } from './sheetImport'

// Google Sheets live sync: the sheet is the source of truth for the columns
// it's matched to. Items that came from the sheet carry SHEET_KEY in their
// values; items made in the app don't, and the sync never touches them.

export const SHEET_KEY = '_sheet_key'

export interface SheetLink {
  client_id: string
  token: string
  tab: string | null
  mapping: { targets: Record<string, Target> } | null
  snapshot: { tab?: string; grid: Grid; links?: Grid } | null
  pushed_at: string | null
  applied_at: string | null
}

/** Header names made unique ("Notes", "Notes (2)") so the mapping can be keyed by them. */
export function headerKeys(header: string[]) {
  const seen = new Map<string, number>()
  return header.map((h, i) => {
    const base = h.trim() || `Column ${i + 1}`
    const n = (seen.get(base.toLowerCase()) ?? 0) + 1
    seen.set(base.toLowerCase(), n)
    return n === 1 ? base : `${base} (${n})`
  })
}

export function readSnapshot(snapshot: SheetLink['snapshot']) {
  if (!snapshot?.grid?.length) return { header: [] as string[], keys: [] as string[], body: [] as Grid, bodyLinks: null as Grid | null }
  const { grid, links } = clean(snapshot.grid, snapshot.links ?? null)
  const header = grid[0] ?? []
  return { header, keys: headerKeys(header), body: grid.slice(1), bodyLinks: links ? links.slice(1) : null }
}

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${k}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`
  return JSON.stringify(v ?? null)
}

export interface SyncDiff {
  inserts: Partial<StudioItem>[]
  updates: { id: string; patch: Partial<StudioItem> }[]
  deletes: string[]
  newStatuses: StatusOption[]
  grownFields: ImportPlan['grownFields']
  /** Sheet columns that aren't matched to anything yet. */
  unmapped: string[]
  problem: string | null
}

const CORE_FIELDS: CoreKey[] = ['title', 'post_date', 'status', 'assignee_id', 'platform', 'content_type', 'video_format']

/** Works out what has to change on the board so it matches the sheet. Pure: saves nothing. */
export function diffSheet({
  link,
  board,
  fields,
  items,
  team,
}: {
  link: SheetLink
  board: StudioBoard
  fields: StudioField[]
  items: StudioItem[]
  team: TeamMember[]
}): SyncDiff {
  const empty: SyncDiff = { inserts: [], updates: [], deletes: [], newStatuses: [], grownFields: [], unmapped: [], problem: null }
  const { header, keys, body, bodyLinks } = readSnapshot(link.snapshot)
  const saved = link.mapping?.targets ?? {}
  const targets: Target[] = keys.map((k) => {
    const t = saved[k]
    if (!t || t.startsWith('new:')) return 'skip'
    if (t.startsWith('field:') && !fields.some((f) => f.id === t.slice(6))) return 'skip'
    return t
  })
  const unmapped = keys.filter((k) => !(k in saved))
  if (!header.length) return { ...empty, unmapped, problem: 'The sheet looks empty. Check the tab name in the script.' }
  if (!targets.includes('core:title')) return { ...empty, unmapped, problem: 'No sheet column is matched to Title.' }

  const plan = planImport({ header, body, bodyLinks, targets, board, fields, team })
  const rows = plan.build(new Map())

  const mappedCore = new Set(targets.filter((t) => t.startsWith('core:')).map((t) => t.slice(5) as CoreKey))
  const mappedFields = new Set(targets.filter((t) => t.startsWith('field:')).map((t) => t.slice(6)))

  // A row's identity: the link behind its title, else the title itself.
  const counts = new Map<string, number>()
  const keyed = rows
    .map((r) => {
      const url = r.values?.[TITLE_LINK]
      const title = (r.title ?? '').trim()
      if (!title && !url) return null
      const base = typeof url === 'string' && url ? `l:${url}` : `t:${title.toLowerCase()}`
      const n = (counts.get(base) ?? 0) + 1
      counts.set(base, n)
      return { key: n === 1 ? base : `${base}#${n}`, row: r }
    })
    .filter(Boolean) as { key: string; row: Partial<StudioItem> }[]

  const synced = new Map<string, StudioItem>()
  for (const it of items) {
    const k = it.values?.[SHEET_KEY]
    if (typeof k === 'string') synced.set(k, it)
  }
  // Items imported before syncing was set up: adopt them instead of duplicating.
  const loose = items.filter((it) => typeof it.values?.[SHEET_KEY] !== 'string')
  const adopted = new Set<string>()
  const adopt = (row: Partial<StudioItem>) => {
    const url = row.values?.[TITLE_LINK]
    const title = (row.title ?? '').trim().toLowerCase()
    let hit: StudioItem | undefined
    if (url) hit = loose.find((it) => !adopted.has(it.id) && it.values?.[TITLE_LINK] === url)
    if (!hit && title) hit = loose.find((it) => !adopted.has(it.id) && it.title.trim().toLowerCase() === title)
    if (hit) adopted.add(hit.id)
    return hit ?? null
  }

  const firstStatus = board.statuses[0]?.id ?? 'idea'
  const inserts: Partial<StudioItem>[] = []
  const updates: SyncDiff['updates'] = []
  const seen = new Set<string>()

  for (const { key, row } of keyed) {
    seen.add(key)
    const current = synced.get(key) ?? adopt(row)
    if (!current) {
      inserts.push({ ...row, status: row.status ?? firstStatus, values: { ...(row.values ?? {}), [SHEET_KEY]: key } })
      continue
    }
    const patch: Partial<StudioItem> = {}
    const p = patch as Record<string, unknown>
    const cur = current as unknown as Record<string, unknown>
    const r = row as Record<string, unknown>
    for (const k of CORE_FIELDS) {
      if (!mappedCore.has(k)) continue
      // A blank status cell keeps the current status.
      if (k === 'status' && r.status === undefined) continue
      const next = r[k] ?? (k === 'title' ? '' : null)
      if (next !== cur[k]) p[k] = next
    }
    // Type "video" from the sheet also sets the length when the sheet says it.
    if (mappedCore.has('content_type') && !mappedCore.has('video_format') && r.video_format && r.video_format !== cur.video_format)
      p.video_format = r.video_format

    const values = { ...(current.values ?? {}) }
    for (const fid of mappedFields) {
      if (row.values && fid in row.values) values[fid] = row.values[fid]
      else delete values[fid]
    }
    if (mappedCore.has('title')) {
      if (row.values?.[TITLE_LINK]) values[TITLE_LINK] = row.values[TITLE_LINK]
      else delete values[TITLE_LINK]
    }
    values[SHEET_KEY] = key
    if (stable(values) !== stable(current.values ?? {})) patch.values = values
    if (Object.keys(patch).length) updates.push({ id: current.id, patch })
  }

  // Rows removed from the sheet. If the sheet suddenly has no rows at all,
  // don't wipe the board (more likely the wrong tab or a half-saved sheet).
  const deletes = keyed.length === 0 ? [] : [...synced].filter(([k]) => !seen.has(k)).map(([, it]) => it.id)

  return { inserts, updates, deletes, newStatuses: plan.newStatuses, grownFields: plan.grownFields, unmapped, problem: null }
}

/** Random token for the sheet's script (a-z0-9, 32 chars). */
export function newSheetToken() {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('') + Date.now().toString(36)
}

/** The Apps Script the user pastes into the Google Sheet (Extensions → Apps Script). */
export function appsScript({ url, key, token, tab }: { url: string | undefined; key: string | undefined; token: string; tab: string }) {
  return `// Partnerlee Content Studio — Google Sheet sync
// 1) Paste this into Extensions → Apps Script (replace everything), then Save.
// 2) Pick "setup" in the function menu at the top and press Run. Allow access.
// After that, every change in this sheet updates the Content Studio board.

const STUDIO_URL = ${JSON.stringify(`${(url ?? '').replace(/\/$/, '')}/rest/v1/rpc/studio_sheet_push`)};
const STUDIO_KEY = ${JSON.stringify(key ?? '')};
const STUDIO_TOKEN = ${JSON.stringify(token)};
const STUDIO_TAB = ${JSON.stringify(tab)}; // tab to sync ("" = first tab)

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['studioOnChange', 'studioPush'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  var ss = SpreadsheetApp.getActive();
  ScriptApp.newTrigger('studioOnChange').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('studioOnChange').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('studioPush').timeBased().everyMinutes(5).create();
  studioPush();
  SpreadsheetApp.getActive().toast('Connected to Content Studio ✔', 'Partnerlee', 5);
}

function studioOnChange() {
  // Several quick edits in a row only send once.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try { Utilities.sleep(1500); studioPush(); } finally { lock.releaseLock(); }
}

function studioPush() {
  var ss = SpreadsheetApp.getActive();
  var sh = STUDIO_TAB ? ss.getSheetByName(STUDIO_TAB) : ss.getSheets()[0];
  if (!sh) throw new Error('Content Studio: no tab named "' + STUDIO_TAB + '"');
  var range = sh.getDataRange();
  var values = range.getDisplayValues();
  var rich = range.getRichTextValues();
  var formulas = range.getFormulas();
  var links = values.map(function (row, r) {
    return row.map(function (_, c) {
      var url = '';
      var rt = rich[r][c];
      if (rt) {
        url = rt.getLinkUrl() || '';
        if (!url) {
          var runs = rt.getRuns();
          for (var i = 0; i < runs.length && !url; i++) url = runs[i].getLinkUrl() || '';
        }
      }
      if (!url) {
        var m = /HYPERLINK\\(\\s*"([^"]+)"/i.exec(formulas[r][c] || '');
        if (m) url = m[1];
      }
      return url;
    });
  });
  var res = UrlFetchApp.fetch(STUDIO_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: STUDIO_KEY, Authorization: 'Bearer ' + STUDIO_KEY },
    payload: JSON.stringify({ p_token: STUDIO_TOKEN, p_tab: sh.getName(), p_grid: values, p_links: links }),
    muteHttpExceptions: true,
  });
  var out = res.getContentText();
  if (res.getResponseCode() >= 300 || JSON.parse(out) !== 'ok') throw new Error('Content Studio: ' + out);
}
`
}
