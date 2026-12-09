import * as XLSX from 'xlsx'
import {
  TITLE_LINK,
  coreLabel,
  guessFieldType,
  looksLikeUrl,
  newOptionId,
  nextColor,
  normalizeUrl,
  parseContentType,
  parseLooseDate,
  parseVideoFormat,
  slugId,
  toBool,
  type CoreKey,
  type FieldType,
  type SelectOption,
  type StatusOption,
  type StudioBoard,
  type StudioField,
  type StudioItem,
  type TeamMember,
} from './studio'

// Shared by "Import sheet" (one-off) and Google Sheet sync (automatic).

export type Grid = string[][]

/** "skip" | "core:post_date" | "field:<id>" | "new:<type>" */
export type Target = string

export const CORE_KEYS: CoreKey[] = ['title', 'post_date', 'status', 'assignee_id', 'platform', 'content_type', 'video_format']

export const CORE_HINTS: Record<CoreKey, RegExp> = {
  title: /^(title|topic|content|post|idea|headline|subject|concept|description|caption title|video title)$/i,
  post_date: /(post(ing)? ?date|publish|schedule|go.?live|^date$|^day$|upload date)/i,
  status: /^(status|stage|progress|state)$/i,
  assignee_id: /(assign|editor|owner|^va$|responsible|designer|who|in.?charge|person)/i,
  platform: /(platform|channel|network|social|where)/i,
  content_type: /^(type|content type|format|post type|kind)$/i,
  video_format: /(length|duration|short.?long|video type|video format)/i,
}

/** Trims the grid to the header row + data, and drops empty columns. `links` (same shape) follows along. */
export function clean(grid: Grid, links?: Grid | null): { grid: Grid; links: Grid | null } {
  const rows = grid.map((r) => r.map((c) => (c ?? '').toString().trim()))
  // Drop empty rows and leading blank rows; header = first row with 2+ filled cells.
  const nonEmpty = rows.map((_, i) => i).filter((i) => rows[i].some((c) => c))
  const headerPos = nonEmpty.findIndex((i) => rows[i].filter((c) => c).length >= 2)
  const use = headerPos >= 0 ? nonEmpty.slice(headerPos) : nonEmpty
  const width = Math.max(0, ...use.map((i) => rows[i].length))
  // Drop columns that are empty all the way down.
  const keep = Array.from({ length: width }, (_, c) => c).filter((c) => use.some((i) => rows[i][c]))
  return {
    grid: use.map((i) => keep.map((c) => rows[i][c] ?? '')),
    links: links ? use.map((i) => keep.map((c) => (links[i]?.[c] ?? '').trim())) : null,
  }
}

export function sheetIdOf(link: string) {
  const m = link.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  if (!m) return null
  return { id: m[1], gid: link.match(/[#&?]gid=(\d+)/)?.[1] }
}

/** Reads a worksheet into text + the hyperlink behind each cell (cell links and =HYPERLINK()). */
export function readSheet(ws: XLSX.WorkSheet): { grid: Grid; links: Grid } {
  const ref = ws['!ref']
  if (!ref) return { grid: [], links: [] }
  const range = XLSX.utils.decode_range(ref)
  const grid: Grid = []
  const links: Grid = []
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = []
    const lrow: string[] = []
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
      row.push(cell ? XLSX.utils.format_cell(cell) : '')
      let l = cell?.l?.Target ?? ''
      if (!l && cell?.f) l = cell.f.match(/HYPERLINK\(\s*"([^"]+)"/i)?.[1] ?? ''
      lrow.push(/^(https?:|www\.)/i.test(l) ? normalizeUrl(l) : '')
    }
    grid.push(row)
    links.push(lrow)
  }
  return { grid, links }
}

/** Google Sheets puts an HTML table on the clipboard; it keeps the links that plain text loses. */
export function readHtmlTable(html: string): { grid: Grid; links: Grid } | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const table = doc.querySelector('table')
  if (!table) return null
  const grid: Grid = []
  const links: Grid = []
  table.querySelectorAll('tr').forEach((tr) => {
    const row: string[] = []
    const lrow: string[] = []
    tr.querySelectorAll('td, th').forEach((td) => {
      td.querySelectorAll('br').forEach((b) => b.replaceWith('\n'))
      const href = td.querySelector('a[href]')?.getAttribute('href') ?? ''
      const span = Math.max(1, Number(td.getAttribute('colspan')) || 1)
      row.push((td.textContent ?? '').trim())
      lrow.push(/^(https?:|www\.)/i.test(href) ? normalizeUrl(href) : '')
      for (let k = 1; k < span; k++) {
        row.push('')
        lrow.push('')
      }
    })
    grid.push(row)
    links.push(lrow)
  })
  return grid.length ? { grid, links } : null
}

/** Guesses where each sheet column should go (main field, existing column, or a new column of a guessed type). */
export function autoTargets(c: Grid, cl: Grid | null, board: StudioBoard | null, fields: StudioField[]): Target[] {
  const hasLinks = !!cl && cl.slice(1).some((r) => r.some(Boolean))
  // Auto-match each column.
  const used = new Set<string>()
  const t = c[0].map((h, i) => {
    const exact = fields.find((f) => f.name.trim().toLowerCase() === h.toLowerCase())
    if (exact && !used.has(`field:${exact.id}`)) {
      used.add(`field:${exact.id}`)
      return `field:${exact.id}`
    }
    for (const k of CORE_KEYS) {
      const label = coreLabel(board, k).toLowerCase()
      if ((h.toLowerCase() === label || CORE_HINTS[k].test(h)) && !used.has(`core:${k}`)) {
        used.add(`core:${k}`)
        return `core:${k}`
      }
    }
    const samples = c.slice(1, 60).map((r) => r[i] ?? '')
    const guess = guessFieldType(h, samples)
    // A text column whose cells are mostly links (e.g. "Raw footage" → Drive) keeps the links.
    if (hasLinks && (guess === 'text' || guess === 'long_text')) {
      const filled = c.slice(1).filter((r) => r[i]).length
      const linked = cl!.slice(1).filter((r, j) => c[j + 1][i] && r[i]).length
      if (filled > 0 && linked / filled >= 0.5) return 'new:url'
    }
    return `new:${guess}`
  })
  // If nothing became the title, use the first text-ish new column.
  if (!t.includes('core:title')) {
    let i = t.findIndex((x) => x === 'new:text' || x === 'new:long_text')
    // Linked titles (text that links to the Drive file) also count.
    if (i < 0 && hasLinks) i = t.findIndex((x, j) => x === 'new:url' && c.slice(1).some((r) => r[j] && !looksLikeUrl(r[j])))
    if (i >= 0) t[i] = 'core:title'
  }
  return t
}

export interface ImportPlan {
  newFields: { col: number; name: string; type: FieldType; options: SelectOption[] }[]
  newStatuses: StatusOption[]
  /** Existing dropdown columns that gained choices from the sheet (full new option lists). */
  grownFields: { id: string; options: SelectOption[] }[]
  build: (fieldIdForCol: Map<number, string>) => Partial<StudioItem>[]
}

/** Turns sheet rows into items for the chosen targets. Pure: nothing is saved here. */
export function planImport({
  header,
  body,
  bodyLinks,
  targets,
  board,
  fields,
  team,
}: {
  header: string[]
  body: Grid
  bodyLinks: Grid | null
  targets: Target[]
  board: StudioBoard
  fields: StudioField[]
  team: TeamMember[]
}): ImportPlan {
  const statuses = [...board.statuses]
  const newStatuses: StatusOption[] = []
  const statusFor = (label: string) => {
    const l = label.trim()
    if (!l) return statuses[0]?.id ?? 'idea'
    const found = statuses.find((s) => s.label.toLowerCase() === l.toLowerCase() || s.id === l.toLowerCase())
    if (found) return found.id
    const created: StatusOption = {
      id: `${slugId(l)}_${newOptionId().slice(0, 3)}`,
      label: l,
      color: nextColor(statuses.length),
      done: /done|posted|published|live|complete|uploaded/i.test(l),
    }
    statuses.push(created)
    newStatuses.push(created)
    return created.id
  }
  const personFor = (name: string) => {
    const n = name.trim().toLowerCase()
    if (!n) return null
    return (
      team.find((m) => m.full_name.toLowerCase() === n)?.id ??
      team.find((m) => m.full_name.toLowerCase().split(/\s+/)[0] === n.split(/\s+/)[0])?.id ??
      null
    )
  }

  // New custom columns, with dropdown choices taken from the data.
  const newFields = targets
    .map((t, col) => ({ t, col }))
    .filter(({ t }) => t.startsWith('new:'))
    .map(({ t, col }) => {
      const type = t.slice(4) as FieldType
      let options: StudioField['options'] = []
      if (type === 'select' || type === 'multi_select') {
        const distinct: string[] = []
        for (const r of body) {
          const parts = type === 'multi_select' ? (r[col] ?? '').split(/[,;]/) : [r[col] ?? '']
          for (const p of parts.map((x) => x.trim()).filter(Boolean)) if (!distinct.some((d) => d.toLowerCase() === p.toLowerCase())) distinct.push(p)
        }
        options = distinct.slice(0, 50).map((label, i) => ({ id: newOptionId(), label, color: nextColor(i) }))
      }
      return { col, name: header[col] || `Column ${col + 1}`, type, options }
    })

  // Register any statuses the sheet uses that the board doesn't have yet
  // now, so they're saved to the board before the rows go in.
  targets.forEach((t, col) => {
    if (t === 'core:status') for (const r of body) if ((r[col] ?? '').trim()) statusFor(r[col])
  })

  const optionsByCol = new Map<number, StudioField['options']>()
  for (const nf of newFields) optionsByCol.set(nf.col, nf.options)

  // Existing dropdown columns: add any choices the sheet uses that they don't have yet.
  const grown = new Map<string, SelectOption[]>()
  targets.forEach((t, col) => {
    if (!t.startsWith('field:')) return
    const f = fields.find((x) => x.id === t.slice(6))
    if (!f || (f.type !== 'select' && f.type !== 'multi_select')) return
    const opts = [...(grown.get(f.id) ?? f.options ?? [])]
    for (const r of body) {
      const parts = f.type === 'multi_select' ? (r[col] ?? '').split(/[,;]/) : [r[col] ?? '']
      for (const p of parts.map((x) => x.trim()).filter(Boolean))
        if (!opts.some((o) => o.label.toLowerCase() === p.toLowerCase())) opts.push({ id: newOptionId(), label: p, color: nextColor(opts.length) })
    }
    if (opts.length !== (f.options ?? []).length) grown.set(f.id, opts.slice(0, 80))
  })
  const grownFields = [...grown].map(([id, options]) => ({ id, options }))

  const build = (fieldIdForCol: Map<number, string>) =>
    body.map((r, ri) => {
      const item: Partial<StudioItem> = { values: {} }
      const values: Record<string, unknown> = {}
      targets.forEach((t, col) => {
        const raw = (r[col] ?? '').trim()
        const href = bodyLinks?.[ri]?.[col] ?? ''
        if (!raw || t === 'skip') return
        if (t.startsWith('core:')) {
          const k = t.slice(5) as CoreKey
          if (k === 'title') {
            item.title = item.title ? `${item.title} · ${raw}` : raw
            const url = href || (looksLikeUrl(raw) ? normalizeUrl(raw) : '')
            if (url && !values[TITLE_LINK]) values[TITLE_LINK] = url
          }
          else if (k === 'post_date') item.post_date = parseLooseDate(raw)
          else if (k === 'status') item.status = statusFor(raw)
          else if (k === 'assignee_id') item.assignee_id = personFor(raw)
          else if (k === 'platform') item.platform = raw
          else if (k === 'content_type') {
            item.content_type = parseContentType(raw)
            if (item.content_type === 'video' && !item.video_format) item.video_format = parseVideoFormat(raw)
          } else if (k === 'video_format') item.video_format = parseVideoFormat(raw)
          return
        }
        const fieldId = t.startsWith('field:') ? t.slice(6) : fieldIdForCol.get(col)
        if (!fieldId) return
        const field = fields.find((f) => f.id === fieldId)
        const type = (field?.type ?? t.slice(4)) as FieldType
        const options = (field && grown.get(field.id)) ?? field?.options ?? optionsByCol.get(col) ?? []
        switch (type) {
          case 'number': {
            const n = Number(raw.replace(/[,₱$\s]/g, ''))
            if (!Number.isNaN(n)) values[fieldId] = n
            break
          }
          case 'checkbox':
            values[fieldId] = toBool(raw)
            break
          case 'date': {
            const d = parseLooseDate(raw)
            if (d) values[fieldId] = d
            break
          }
          case 'select': {
            const o = options.find((x) => x.label.toLowerCase() === raw.toLowerCase())
            if (o) values[fieldId] = o.id
            break
          }
          case 'multi_select': {
            const ids = raw
              .split(/[,;]/)
              .map((p) => options.find((x) => x.label.toLowerCase() === p.trim().toLowerCase())?.id)
              .filter(Boolean)
            if (ids.length) values[fieldId] = ids
            break
          }
          case 'person': {
            const p = personFor(raw)
            if (p) values[fieldId] = p
            break
          }
          case 'url':
            values[fieldId] = href || normalizeUrl(raw)
            break
          default:
            values[fieldId] = raw
        }
      })
      item.values = values
      return item
    })

  return { newFields, newStatuses, grownFields, build }
}
