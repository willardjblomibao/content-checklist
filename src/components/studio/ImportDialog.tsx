import { useMemo, useState } from 'react'
import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import { ClipboardPaste, FileSpreadsheet, Link2, Upload } from 'lucide-react'
import { Dialog } from '../ui/dialog'
import { Button, Field, Input, Segmented, Select, Textarea } from '../ui/primitives'
import { cn } from '../../lib/utils'
import {
  CORE_DEFAULT_LABEL,
  FIELD_TYPES,
  coreLabel,
  guessFieldType,
  newOptionId,
  nextColor,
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

function clean(grid: Grid): Grid {
  const rows = grid.map((r) => r.map((c) => (c ?? '').toString().trim()))
  // Drop empty rows and leading blank rows; header = first row with 2+ filled cells.
  const nonEmpty = rows.filter((r) => r.some((c) => c))
  const headerIdx = nonEmpty.findIndex((r) => r.filter((c) => c).length >= 2)
  const body = headerIdx >= 0 ? nonEmpty.slice(headerIdx) : nonEmpty
  const width = Math.max(0, ...body.map((r) => r.length))
  // Drop columns that are empty all the way down.
  const keep = Array.from({ length: width }, (_, i) => i).filter((i) => body.some((r) => r[i]))
  return body.map((r) => keep.map((i) => r[i] ?? ''))
}

function sheetLinkToCsv(link: string) {
  const m = link.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  if (!m) return null
  const gid = link.match(/[#&?]gid=(\d+)/)?.[1]
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`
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
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null)
  const [sheetName, setSheetName] = useState('')
  const [targets, setTargets] = useState<Target[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const reset = () => {
    setGrid(null)
    setTargets([])
    setErr(null)
    setWorkbook(null)
  }
  const close = () => {
    reset()
    setPasted('')
    setLink('')
    onClose()
  }

  const header = grid?.[0] ?? []
  const body = useMemo(() => (grid ? grid.slice(1).filter((r) => r.some((c) => c)) : []), [grid])

  const loadGrid = (g: Grid) => {
    const c = clean(g)
    if (c.length < 2) {
      setErr('Couldn’t find a header row and at least one row of data.')
      return
    }
    setErr(null)
    setGrid(c)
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
      return `new:${guessFieldType(h, samples)}`
    })
    // If nothing became the title, use the first text-ish new column.
    if (!t.includes('core:title')) {
      const i = t.findIndex((x) => x === 'new:text' || x === 'new:long_text')
      if (i >= 0) t[i] = 'core:title'
    }
    setTargets(t)
  }

  const fromWorkbook = (wb: XLSX.WorkBook, name: string) => {
    const ws = wb.Sheets[name]
    const rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '' })
    loadGrid(rows as Grid)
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
    const text = pasted.replace(/\r/g, '')
    const delim = text.includes('\t') ? '\t' : ','
    const res = Papa.parse<string[]>(text, { delimiter: delim, skipEmptyLines: false })
    loadGrid(res.data)
  }

  const readLink = async () => {
    const url = sheetLinkToCsv(link.trim())
    if (!url) {
      setErr('That doesn’t look like a Google Sheets link.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch(url)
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
      body.map((r) => {
        const item: Partial<StudioItem> = { values: {} }
        const values: Record<string, unknown> = {}
        targets.forEach((t, col) => {
          const raw = (r[col] ?? '').trim()
          if (!raw || t === 'skip') return
          if (t.startsWith('core:')) {
            const k = t.slice(5) as CoreKey
            if (k === 'title') item.title = item.title ? `${item.title} · ${raw}` : raw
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
                onChange={(e) => setPasted(e.target.value)}
                placeholder={'Date\tTopic\tStatus\tHook\n3/14/2026\tBehind the scenes\tPosted\tYou won’t believe…'}
                className="font-mono text-xs"
              />
            </Field>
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
                      <td className="max-w-[200px] truncate px-3 py-2 text-ink-500" title={example}>
                        {example}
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
