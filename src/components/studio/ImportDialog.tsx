import { useMemo, useRef, useState } from 'react'
import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import { ClipboardPaste, FileSpreadsheet, Link2, Upload } from 'lucide-react'
import { Dialog } from '../ui/dialog'
import { Button, Field, Input, Segmented, Select, Textarea } from '../ui/primitives'
import { cn } from '../../lib/utils'
import {
  CORE_DEFAULT_LABEL,
  FIELD_TYPES,
  TITLE_LINK,
  coreLabel,
  guessFieldType,
  newOptionId,
  nextColor,
  normalizeUrl,
  looksLikeUrl,
  parseContentType,
  parseLooseDate,
  parseVideoFormat,
  slugId,
  toBool,
  type CoreKey,
  type FieldType,
  type StatusOption,
  type StudioBoard,
  type StudioField,
  type StudioItem,
  type TeamMember,
} from '../../lib/studio'

type Source = 'paste' | 'file' | 'link'
type Grid = string[][]

/** "skip" | "core:post_date" | "field:<id>" | "new:<type>" */
type Target = string

const CORE_KEYS: CoreKey[] = ['title', 'post_date', 'status', 'assignee_id', 'platform', 'content_type', 'video_format']

const CORE_HINTS: Record<CoreKey, RegExp> = {
  title: /^(title|topic|content|post|idea|headline|subject|concept|description|caption title|video title)$/i,
  post_date: /(post(ing)? ?date|publish|schedule|go.?live|^date$|^day$|upload date)/i,
  status: /^(status|stage|progress|state)$/i,
  assignee_id: /(assign|editor|owner|^va$|responsible|designer|who|in.?charge|person)/i,
  platform: /(platform|channel|network|social|where)/i,
  content_type: /^(type|content type|format|post type|kind)$/i,
  video_format: /(length|duration|short.?long|video type|video format)/i,
}

/** Trims the grid to the header row + data, and drops empty columns. `links` (same shape) follows along. */
function clean(grid: Grid, links?: Grid | null): { grid: Grid; links: Grid | null } {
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

function sheetIdOf(link: string) {
  const m = link.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  if (!m) return null
  return { id: m[1], gid: link.match(/[#&?]gid=(\d+)/)?.[1] }
}

/** Reads a worksheet into text + the hyperlink behind each cell (cell links and =HYPERLINK()). */
function readSheet(ws: XLSX.WorkSheet): { grid: Grid; links: Grid } {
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
function readHtmlTable(html: string): { grid: Grid; links: Grid } | null {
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


export function ImportDialog({
  open,
  onClose,
  board,
  fields,
  team,
  onImport,
}: {
  open: boolean
  onClose: () => void
  board: StudioBoard | null
  fields: StudioField[]
  team: TeamMember[]
  onImport: (args: {
    newFields: { col: number; name: string; type: FieldType; options: StudioField['options'] }[]
    build: (fieldIdForCol: Map<number, string>) => Partial<StudioItem>[]
    newStatuses: StatusOption[]
  }) => Promise<{ inserted: number; error: string | null }>
}) {
  const [source, setSource] = useState<Source>('paste')
  const [pasted, setPasted] = useState('')
  const [link, setLink] = useState('')
  const [grid, setGrid] = useState<Grid | null>(null)
  const [links, setLinks] = useState<Grid | null>(null)
  const [htmlPaste, setHtmlPaste] = useState<{ grid: Grid; links: Grid } | null>(null)
  const justPasted = useRef(false)
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null)
  const [sheetName, setSheetName] = useState('')
  const [targets, setTargets] = useState<Target[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const reset = () => {
    setGrid(null)
    setLinks(null)
    setTargets([])
    setErr(null)
    setWorkbook(null)
  }
  const close = () => {
    reset()
    setPasted('')
    setHtmlPaste(null)
    setLink('')
    onClose()
  }

  const header = grid?.[0] ?? []
  const body = useMemo(() => (grid ? grid.slice(1) : []), [grid])
  const bodyLinks = useMemo(() => (links ? links.slice(1) : null), [links])
  const linkCount = (col: number) => (bodyLinks ? bodyLinks.filter((r) => r[col]).length : 0)

  const loadGrid = (g: Grid, l?: Grid | null) => {
    const { grid: c, links: cl } = clean(g, l)
    if (c.length < 2) {
      setErr('Couldn’t find a header row and at least one row of data.')
      return
    }
    setErr(null)
    setGrid(c)
    const hasLinks = !!cl && cl.slice(1).some((r) => r.some(Boolean))
    setLinks(hasLinks ? cl : null)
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
    setTargets(t)
  }

  const fromWorkbook = (wb: XLSX.WorkBook, name: string) => {
    const { grid: g, links: l } = readSheet(wb.Sheets[name])
    loadGrid(g, l)
  }

  const readFile = async (file: File) => {
    setErr(null)
    if (/\.(csv|tsv|txt)$/i.test(file.name)) {
      const text = await file.text()
      const res = Papa.parse<string[]>(text, { skipEmptyLines: false })
      loadGrid(res.data)
      return
    }
    const buf = await file.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array', cellDates: false })
    setWorkbook(wb)
    setSheetName(wb.SheetNames[0])
    fromWorkbook(wb, wb.SheetNames[0])
  }

  const readPaste = () => {
    if (htmlPaste) {
      loadGrid(htmlPaste.grid, htmlPaste.links)
      return
    }
    const text = pasted.replace(/\r/g, '')
    const delim = text.includes('\t') ? '\t' : ','
    const res = Papa.parse<string[]>(text, { delimiter: delim, skipEmptyLines: false })
    loadGrid(res.data)
  }

  const readLink = async () => {
    const sheet = sheetIdOf(link.trim())
    if (!sheet) {
      setErr('That doesn’t look like a Google Sheets link.')
      return
    }
    setBusy(true)
    setErr(null)
    // The Excel export keeps the links behind cells; CSV is the fallback.
    try {
      const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheet.id}/export?format=xlsx`)
      if (!res.ok || /text\/html/i.test(res.headers.get('content-type') ?? '')) throw new Error('private')
      const wb = XLSX.read(await res.arrayBuffer(), { type: 'array' })
      setWorkbook(wb)
      setSheetName(wb.SheetNames[0])
      fromWorkbook(wb, wb.SheetNames[0])
      setBusy(false)
      return
    } catch {
      // try CSV below
    }
    try {
      const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheet.id}/export?format=csv${sheet.gid ? `&gid=${sheet.gid}` : ''}`)
      const text = await res.text()
      if (!res.ok || /<html/i.test(text.slice(0, 200))) throw new Error('private')
      loadGrid(Papa.parse<string[]>(text).data)
    } catch {
      setErr(
        'Couldn’t open that sheet. It’s probably private (that’s fine). Use “Copy & paste” instead: select the cells in Google Sheets, press Ctrl+C (⌘C), and paste them here.'
      )
    } finally {
      setBusy(false)
    }
  }

  const doImport = async () => {
    if (!grid || !board) return
    setBusy(true)
    setErr(null)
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
          const options = field?.options ?? optionsByCol.get(col) ?? []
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

    const res = await onImport({ newFields, build, newStatuses })
    setBusy(false)
    if (res.error) setErr(res.error)
    else close()
  }

  const targetOptions = (
    <>
      <option value="skip">Don’t import</option>
      <optgroup label="Main fields">
        {CORE_KEYS.map((k) => (
          <option key={k} value={`core:${k}`}>
            {coreLabel(board, k)}
            {coreLabel(board, k) !== CORE_DEFAULT_LABEL[k] ? ` (${CORE_DEFAULT_LABEL[k]})` : ''}
          </option>
        ))}
      </optgroup>
      {fields.length > 0 && (
        <optgroup label="This board’s columns">
          {fields.map((f) => (
            <option key={f.id} value={`field:${f.id}`}>
              {f.name}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="Add as a new column">
        {FIELD_TYPES.map((t) => (
          <option key={t.value} value={`new:${t.value}`}>
            New column · {t.label}
          </option>
        ))}
      </optgroup>
    </>
  )

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Import from Google Sheets"
      width="max-w-3xl"
      footer={
        grid ? (
          <>
            <Button variant="ghost" className="mr-auto" onClick={reset}>
              Back
            </Button>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button loading={busy} onClick={doImport} disabled={!targets.some((t) => t !== 'skip')}>
              Import {body.length} row{body.length === 1 ? '' : 's'}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            {source === 'paste' && (
              <Button onClick={readPaste} disabled={!pasted.trim()}>
                Next
              </Button>
            )}
            {source === 'link' && (
              <Button onClick={readLink} loading={busy} disabled={!link.trim()}>
                Next
              </Button>
            )}
          </>
        )
      }
    >
      {!grid ? (
        <div className="space-y-4">
          <Segmented<Source>
            value={source}
            onChange={(v) => {
              setSource(v)
              setErr(null)
            }}
            options={[
              { value: 'paste', label: (<><ClipboardPaste className="h-3.5 w-3.5" /> Copy &amp; paste</>) },
              { value: 'file', label: (<><FileSpreadsheet className="h-3.5 w-3.5" /> Upload file</>) },
              { value: 'link', label: (<><Link2 className="h-3.5 w-3.5" /> Sheet link</>) },
            ]}
          />
          {source === 'paste' && (
            <Field
              label="Paste the cells here"
              hint="In Google Sheets, select the cells including the header row, press Ctrl+C (⌘C on Mac), then click here and press Ctrl+V."
            >
              <Textarea
                autoFocus
                rows={9}
                value={pasted}
                onPaste={(e) => {
                  const html = e.clipboardData.getData('text/html')
                  const parsed = html ? readHtmlTable(html) : null
                  setHtmlPaste(parsed && parsed.links.some((r) => r.some(Boolean)) ? parsed : null)
                  justPasted.current = true
                }}
                onChange={(e) => {
                  // Typing over the pasted cells means the plain text wins.
                  if (!justPasted.current) setHtmlPaste(null)
                  justPasted.current = false
                  setPasted(e.target.value)
                }}
                placeholder={'Date\tTopic\tStatus\tHook\n3/14/2026\tBehind the scenes\tPosted\tYou won’t believe…'}
                className="font-mono text-xs"
              />
            </Field>
          )}
          {source === 'paste' && htmlPaste && (
            <p className="-mt-2 text-xs font-medium text-sky-700">🔗 Links found in the pasted cells. They’ll be kept.</p>
          )}
          {source === 'file' && (
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-200 px-6 py-10 text-center hover:border-pine-400 hover:bg-pine-50/40">
              <Upload className="h-6 w-6 text-pine-600" />
              <span className="text-sm font-semibold text-ink-800">Choose an .xlsx or .csv file</span>
              <span className="text-xs text-ink-500">In Google Sheets: File → Download → Microsoft Excel (.xlsx)</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.tsv"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
              />
            </label>
          )}
          {source === 'link' && (
            <Field label="Google Sheets link" hint="Works when the sheet is shared as “Anyone with the link can view”. Private sheets: use Copy & paste.">
              <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
            </Field>
          )}
          {err && <p className="rounded-lg bg-clay-50 px-3 py-2 text-sm text-clay-600">{err}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {workbook && workbook.SheetNames.length > 1 && (
            <Field label="Tab">
              <Select
                value={sheetName}
                onChange={(e) => {
                  setSheetName(e.target.value)
                  fromWorkbook(workbook, e.target.value)
                }}
              >
                {workbook.SheetNames.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            </Field>
          )}
          <p className="text-sm text-ink-600">
            Found <b>{body.length}</b> rows and <b>{header.length}</b> columns. Choose where each column goes. Columns you don’t
            have yet become new columns on this board.
          </p>
          <div className="max-h-[52vh] overflow-y-auto rounded-xl border border-ink-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-50 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="px-3 py-2">Sheet column</th>
                  <th className="px-3 py-2">Example</th>
                  <th className="px-3 py-2">Goes to</th>
                </tr>
              </thead>
              <tbody>
                {header.map((h, i) => {
                  const example = body.find((r) => r[i])?.[i] ?? ''
                  return (
                    <tr key={i} className={cn('border-t border-ink-100', targets[i] === 'skip' && 'opacity-50')}>
                      <td className="px-3 py-2 font-medium text-ink-900">{h || <span className="text-ink-400">Column {i + 1}</span>}</td>
                      <td className="max-w-[200px] px-3 py-2 text-ink-500" title={example}>
                        <span className="block truncate">{example}</span>
                        {linkCount(i) > 0 && (
                          <span className="text-[11px] font-medium text-sky-700">
                            🔗 {linkCount(i)} link{linkCount(i) === 1 ? '' : 's'}
                            {targets[i] === 'core:title' ? ' · opens from the title' : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        <Select
                          value={targets[i] ?? 'skip'}
                          onChange={(e) => setTargets((t) => t.map((x, j) => (j === i ? e.target.value : x)))}
                          className="h-9"
                        >
                          {targetOptions}
                        </Select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {err && <p className="rounded-lg bg-clay-50 px-3 py-2 text-sm text-clay-600">{err}</p>}
        </div>
      )}
    </Dialog>
  )
}
