import { useMemo, useRef, useState } from 'react'
import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import { ClipboardPaste, FileSpreadsheet, Link2, Upload } from 'lucide-react'
import { Dialog } from '../ui/dialog'
import { Button, Field, Input, Segmented, Select, Textarea } from '../ui/primitives'
import type { StatusOption, StudioBoard, StudioField, TeamMember } from '../../lib/studio'
import { MappingTable } from './SheetMapping'
import {
  autoTargets,
  clean,
  planImport,
  readHtmlTable,
  readSheet,
  sheetIdOf,
  type Grid,
  type ImportPlan,
  type Target,
} from '../../lib/sheetImport'

type Source = 'paste' | 'file' | 'link'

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
    newFields: ImportPlan['newFields']
    build: ImportPlan['build']
    newStatuses: StatusOption[]
    grownFields: ImportPlan['grownFields']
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

  const loadGrid = (g: Grid, l?: Grid | null) => {
    const { grid: c, links: cl } = clean(g, l)
    if (c.length < 2) {
      setErr('Couldn’t find a header row and at least one row of data.')
      return
    }
    setErr(null)
    setGrid(c)
    setLinks(cl && cl.slice(1).some((r) => r.some(Boolean)) ? cl : null)
    const t = autoTargets(c, cl, board, fields)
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
    const { newFields, build, newStatuses, grownFields } = planImport({ header, body, bodyLinks, targets, board, fields, team })
    const res = await onImport({ newFields, build, newStatuses, grownFields })
    setBusy(false)
    if (res.error) setErr(res.error)
    else close()
  }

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
          <MappingTable
            header={header}
            body={body}
            bodyLinks={bodyLinks}
            targets={targets}
            onChange={(i, v) => setTargets((t) => t.map((x, j) => (j === i ? v : x)))}
            board={board}
            fields={fields}
          />
          {err && <p className="rounded-lg bg-clay-50 px-3 py-2 text-sm text-clay-600">{err}</p>}
        </div>
      )}
    </Dialog>
  )
}
