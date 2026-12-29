import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as XLSX from 'xlsx'
import {
  CalendarDays,
  Columns3,
  Download,
  FileUp,
  KanbanSquare,
  ListChecks,
  RefreshCw,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
  CheckSquare,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { cn } from '../lib/utils'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { useStudio, useTeam } from '../hooks/useStudio'
import { Button, Card, EmptyState, Input, PageHeader, Segmented, Select, Skeleton } from '../components/ui/primitives'
import { ConfirmDialog } from '../components/ui/dialog'
import {
  HIDEABLE_CORE,
  TITLE_LINK,
  titleLinkOf,
  between,
  coreLabel,
  displayValue,
  parseLooseDate,
  toBool,
  type BoardSettings,
  type FieldType,
  type StudioField,
  type StudioItem,
} from '../lib/studio'
import { buildColumns, cellText, getCell, type Column } from '../components/studio/columns'
import { StudioTable, type SortState } from '../components/studio/StudioTable'
import { StudioBoardView, StudioCalendar, StudioList } from '../components/studio/StudioViews'
import { ItemDrawer } from '../components/studio/ItemDrawer'
import { FieldDialog, StatusDialog, type FieldDraft } from '../components/studio/FieldDialogs'
import { ImportDialog } from '../components/studio/ImportDialog'
import { SheetSyncDialog } from '../components/studio/SheetSyncDialog'
import { useSheetSync } from '../hooks/useSheetSync'
import { SHEET_KEY } from '../lib/sheetSync'
import { Chip, Popover } from '../components/studio/Cells'

type View = 'table' | 'board' | 'calendar'
interface ClientRow {
  id: string
  name: string
}

const LAST_CLIENT = 'studio:lastClient'
const LAST_VIEW = 'studio:lastView'

function safeGet(k: string) {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function safeSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* ignore */
  }
}

/** Convert a column's values when its type changes, keeping what still fits. */
function convertValue(value: unknown, from: StudioField, toType: FieldType, toOptions: StudioField['options']): unknown {
  if (value === null || value === undefined || value === '') return undefined
  const text = displayValue(from, value, [])
  switch (toType) {
    case 'text':
    case 'long_text':
    case 'url':
      return from.type === 'person' ? undefined : text
    case 'number': {
      const n = Number(String(text).replace(/,/g, ''))
      return Number.isNaN(n) ? undefined : n
    }
    case 'checkbox':
      return typeof value === 'boolean' ? value : toBool(text)
    case 'date':
      return parseLooseDate(text) ?? undefined
    case 'select': {
      const first = text.split(',')[0]?.trim().toLowerCase()
      return toOptions.find((o) => o.label.toLowerCase() === first)?.id
    }
    case 'multi_select': {
      const ids = text
        .split(',')
        .map((p) => toOptions.find((o) => o.label.toLowerCase() === p.trim().toLowerCase())?.id)
        .filter(Boolean)
      return ids.length ? ids : undefined
    }
    case 'person':
      return from.type === 'person' ? value : undefined
  }
}

export default function ContentStudio() {
  const { profile } = useAuth()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const [clients, setClients] = useState<ClientRow[] | null>(null)
  const clientId = params.get('client') ?? null
  const studio = useStudio(clientId)
  const team = useTeam()
  const { board, fields, items } = studio
  const sheet = useSheetSync(clientId, studio, team, (r) => {
    const parts = [r.added && `${r.added} added`, r.changed && `${r.changed} changed`, r.removed && `${r.removed} removed`].filter(Boolean)
    toast(`Updated from Google Sheet: ${parts.join(', ')}`, 'info')
  })
  const sheetConnected = !!sheet.link?.snapshot && !!sheet.link.mapping

  const [view, setViewState] = useState<View>(() => (safeGet(LAST_VIEW) as View) || 'table')
  const setView = (v: View) => {
    setViewState(v)
    safeSet(LAST_VIEW, v)
  }
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [mine, setMine] = useState(false)
  const [sort, setSort] = useState<SortState>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const fromSheetSelected = useMemo(
    () => studio.items.filter((i) => selected.has(i.id) && i.values?.[SHEET_KEY]).length,
    [studio.items, selected]
  )
  const [openId, setOpenId] = useState<string | null>(null)
  const [fieldDialog, setFieldDialog] = useState<{ col: Column | null } | null>(null)
  const [deleteCol, setDeleteCol] = useState<Column | null>(null)
  const [confirmBulk, setConfirmBulk] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [colsMenu, setColsMenu] = useState(false)
  const colsBtn = useRef<HTMLButtonElement>(null)

  // ---------- Clients ----------
  useEffect(() => {
    supabase
      .from('clients')
      .select('id, name')
      .eq('status', 'active')
      .order('name')
      .then(({ data }) => setClients((data as ClientRow[]) ?? []))
  }, [])

  useEffect(() => {
    if (!clients || clients.length === 0) return
    if (clientId && clients.some((c) => c.id === clientId)) {
      safeSet(LAST_CLIENT, clientId)
      return
    }
    const last = safeGet(LAST_CLIENT)
    const pick = clients.find((c) => c.id === last) ?? clients[0]
    setParams({ client: pick.id }, { replace: true })
  }, [clients, clientId, setParams])

  useEffect(() => {
    setSelected(new Set())
    setOpenId(null)
    setStatusFilter('')
  }, [clientId])

  useEffect(() => {
    if (studio.error) {
      toast(studio.error, 'error')
      studio.clearError()
    }
  }, [studio.error, studio, toast])

  // ---------- Columns / filtering ----------
  const columns = useMemo(() => buildColumns(board, fields), [board, fields])
  const allColumns = useMemo(() => buildColumns(board, fields, { includeHidden: true }), [board, fields])
  const platforms = useMemo(() => Array.from(new Set(items.map((i) => i.platform).filter(Boolean) as string[])), [items])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = items.filter((i) => {
      if (statusFilter && i.status !== statusFilter) return false
      if (mine && i.assignee_id !== profile?.id) return false
      if (!q) return true
      return allColumns.some((c) => cellText(i, c, board, team).toLowerCase().includes(q))
    })
    if (sort) {
      const col = allColumns.find((c) => c.key === sort.key)
      if (col) {
        const statusIndex = (id: string) => board?.statuses.findIndex((s) => s.id === id) ?? 0
        list = [...list].sort((a, b) => {
          let r: number
          if (col.type === 'status') r = statusIndex(a.status) - statusIndex(b.status)
          else if (col.type === 'number') r = Number(getCell(a, col) ?? -Infinity) - Number(getCell(b, col) ?? -Infinity)
          else {
            const x = cellText(a, col, board, team)
            const y = cellText(b, col, board, team)
            if (!x && y) return 1
            if (x && !y) return -1
            r = col.type === 'date' ? String(getCell(a, col) ?? '').localeCompare(String(getCell(b, col) ?? '')) : x.localeCompare(y, undefined, { numeric: true })
          }
          return sort.dir === 'asc' ? r : -r
        })
      }
    }
    return list
  }, [items, query, statusFilter, mine, sort, allColumns, board, team, profile?.id])

  const openItem = items.find((i) => i.id === openId) ?? null
  const usage = useMemo(() => {
    const u: Record<string, number> = {}
    for (const i of items) u[i.status] = (u[i.status] ?? 0) + 1
    return u
  }, [items])
  const doneCount = items.filter((i) => board?.statuses.find((s) => s.id === i.status)?.done).length

  // ---------- Editing ----------
  const onCell = useCallback(
    (item: StudioItem, col: Column, value: unknown) => {
      if (col.core) studio.updateItem(item.id, { [col.core]: value ?? (col.core === 'title' ? '' : null) } as Partial<StudioItem>)
      else studio.setValue(item.id, col.key, value)
    },
    [studio]
  )

  const addItem = async (patch: Partial<StudioItem> = {}) => {
    const it = await studio.createItem(patch)
    if (it && view !== 'table') setOpenId(it.id)
    if (it && view === 'table') {
      requestAnimationFrame(() => {
        const inputs = document.querySelectorAll<HTMLInputElement>('tbody tr td:nth-child(2) input')
        inputs[inputs.length - 1]?.focus()
      })
    }
  }

  const saveCoreSettings = (key: string, patch: { label?: string; hidden?: boolean }) => {
    const settings: BoardSettings = { ...(board?.settings ?? {}) }
    settings.core = { ...(settings.core ?? {}), [key]: { ...(settings.core?.[key as keyof typeof settings.core] ?? {}), ...patch } }
    return studio.saveBoard({ settings })
  }

  const saveField = async (d: FieldDraft) => {
    const col = fieldDialog?.col
    if (col?.core) {
      await saveCoreSettings(col.core, { label: d.name })
    } else if (col?.field) {
      const f = col.field
      await studio.updateField(f.id, { name: d.name, type: d.type, options: d.options })
      if (f.type !== d.type) {
        // Re-shape existing values for the new type.
        for (const it of items) {
          const v = it.values?.[f.id]
          if (v === undefined) continue
          const next = convertValue(v, f, d.type, d.options)
          if (JSON.stringify(next) !== JSON.stringify(v)) studio.setValue(it.id, f.id, next ?? null)
        }
      }
    } else {
      await studio.addField({ name: d.name, type: d.type, options: d.options })
    }
    setFieldDialog(null)
  }

  const moveField = (col: Column, dir: -1 | 1) => {
    const custom = fields
    const i = custom.findIndex((f) => f.id === col.key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= custom.length) return
    const target = custom[j]
    const beyond = custom[j + dir]
    const pos = dir === 1 ? between(target.position, beyond?.position) : between(beyond?.position, target.position)
    studio.updateField(col.key, { position: pos })
  }

  const hideColumn = (col: Column, hidden = true) => {
    if (col.core) saveCoreSettings(col.core, { hidden })
    else studio.updateField(col.key, { hidden })
  }

  const exportBoard = (kind: 'xlsx' | 'csv') => {
    const name = clients?.find((c) => c.id === clientId)?.name ?? 'board'
    const rows = visible.map((i) => Object.fromEntries(columns.map((c) => [c.label, cellText(i, c, board, team)])))
    const ws = XLSX.utils.json_to_sheet(rows, { header: columns.map((c) => c.label) })
    ws['!cols'] = columns.map((c) => ({ wch: Math.max(10, Math.round(c.width / 8)) }))
    // Keep the title's link (e.g. Drive file) as a real hyperlink in Excel.
    const titleCol = columns.findIndex((c) => c.core === 'title')
    if (titleCol >= 0)
      visible.forEach((it, r) => {
        const url = titleLinkOf(it)
        const cell = ws[XLSX.utils.encode_cell({ r: r + 1, c: titleCol })]
        if (url && cell) cell.l = { Target: url }
      })
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Content')
    XLSX.writeFile(wb, `${name} content plan.${kind}`, { bookType: kind })
  }

  const clientName = clients?.find((c) => c.id === clientId)?.name ?? ''

  // ---------- Render ----------
  if (clients && clients.length === 0) {
    return (
      <Card className="mt-6">
        <EmptyState title="No clients yet" description="Add a client on the Clients page first, then plan their content here." />
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Content Studio"
        description="Plan every client’s content in one place, or keep it in step with their Google Sheet."
        actions={
          <>
            <Button variant="secondary" className="flex-1 whitespace-nowrap px-3 sm:flex-none sm:px-4" onClick={() => setSheetOpen(true)} disabled={!board}>
              {sheetConnected ? <span className="h-2 w-2 rounded-full bg-pine-500" /> : <RefreshCw className="h-4 w-4" />} Google Sheet
            </Button>
            <Button variant="secondary" className="flex-1 whitespace-nowrap px-3 sm:flex-none sm:px-4" onClick={() => setImportOpen(true)} disabled={!board}>
              <FileUp className="h-4 w-4" /> Import
            </Button>
            <Button className="flex-1 whitespace-nowrap px-3 sm:flex-none sm:px-4" onClick={() => addItem()} disabled={!board}>
              <Plus className="h-4 w-4" /> New item
            </Button>
          </>
        }
      />

      {/* Client tabs */}
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-[-4px] sm:px-1">
        {(clients ?? []).map((c) => (
          <button
            key={c.id}
            onClick={() => setParams({ client: c.id })}
            className={cn(
              'shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
              c.id === clientId ? 'border-pine-600 bg-pine-600 text-white shadow-btn' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:bg-ink-50'
            )}
          >
            {c.name}
          </button>
        ))}
        {!clients && [0, 1, 2].map((i) => <Skeleton key={i} className="h-8 w-24 rounded-full" />)}
      </div>

      {sheet.link && !studio.needsMigration && (
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className={cn(
            'flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm',
            sheetConnected ? 'border-pine-200 bg-pine-50/70 text-pine-900' : 'border-amber-200 bg-amber-50 text-amber-900'
          )}
        >
          {sheet.syncing ? (
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
          ) : (
            <span className={cn('h-2 w-2 shrink-0 rounded-full', sheetConnected ? 'bg-pine-500' : 'bg-amber-500')} />
          )}
          <span className="min-w-0 flex-1 truncate">
            {!sheet.link.snapshot
              ? 'Google Sheet: waiting for the sheet. Paste the code in Apps Script and run setup.'
              : !sheet.link.mapping
                ? 'Google Sheet connected. Match its columns to finish.'
                : sheet.lastResult?.problem
                  ? `Google Sheet: ${sheet.lastResult.problem}`
                  : `Synced with Google Sheet${sheet.link.snapshot.tab ? ` · ${sheet.link.snapshot.tab}` : ''} · edit those columns in the sheet`}
          </span>
          <span className="shrink-0 font-semibold underline-offset-2 hover:underline">{sheetConnected ? 'Manage' : 'Finish'}</span>
        </button>
      )}

      {studio.needsMigration ? (
        <Card className="p-6">
          <h3 className="text-base font-semibold text-ink-900">One database update needed</h3>
          <p className="mt-1.5 text-sm text-ink-600">
            Run <code className="rounded bg-ink-100 px-1.5 py-0.5 text-xs">supabase/migrations/012_content_studio.sql</code> in the Supabase SQL Editor,
            then reload this page.
          </p>
          <Button className="mt-4" variant="secondary" onClick={studio.reload}>
            I’ve run it, reload
          </Button>
        </Card>
      ) : (
        <>
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<View>
              value={view}
              onChange={setView}
              ariaLabel="View"
              className="w-full sm:w-auto [&>button]:flex-1 [&>button]:justify-center sm:[&>button]:flex-none"
              options={[
                { value: 'table', label: (<><Table2 className="h-4 w-4" /> Table</>) },
                { value: 'board', label: (<><KanbanSquare className="h-4 w-4" /> Board</>) },
                { value: 'calendar', label: (<><CalendarDays className="h-4 w-4" /> Calendar</>) },
              ]}
            />
            <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:max-w-xs sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${clientName || 'board'}…`} className="h-9 pl-9" />
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 min-w-0 flex-1 sm:w-auto sm:flex-none" aria-label="Filter by status">
              <option value="">All statuses</option>
              {board?.statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({usage[s.id] ?? 0})
                </option>
              ))}
            </Select>
            <button
              onClick={() => setMine((m) => !m)}
              className={cn(
                'h-9 flex-1 whitespace-nowrap rounded-lg border px-3 text-sm font-medium transition-colors sm:flex-none',
                mine ? 'border-pine-600 bg-pine-50 text-pine-800' : 'border-ink-200 bg-white text-ink-700 hover:bg-ink-50'
              )}
            >
              Assigned to me
            </button>
            </div>
            <div className="grid w-full grid-cols-3 gap-1.5 sm:ml-auto sm:flex sm:w-auto sm:items-center [&>button]:justify-center max-sm:[&>button]:border max-sm:[&>button]:border-ink-200 max-sm:[&>button]:bg-white">
              <Button variant="ghost" size="sm" onClick={() => setStatusOpen(true)} disabled={!board}>
                <ListChecks className="h-4 w-4" /> Statuses
              </Button>
              <Button ref={colsBtn} variant="ghost" size="sm" onClick={() => setColsMenu((o) => !o)} disabled={!board}>
                <Columns3 className="h-4 w-4" /> Columns
              </Button>
              <Button variant="ghost" size="sm" onClick={() => exportBoard('xlsx')} disabled={!board || visible.length === 0} title="Download as Excel">
                <Download className="h-4 w-4" /> Export
              </Button>
            </div>
          </div>

          {colsMenu && colsBtn.current && (
            <Popover anchor={colsBtn.current} onClose={() => setColsMenu(false)}>
              <p className="px-2 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">Show columns</p>
              {allColumns.map((c) => {
                const locked = c.core === 'title' || c.core === 'status'
                const hidden = c.core ? !columns.some((x) => x.key === c.key) : !!c.field?.hidden
                return (
                  <label key={c.key} className={cn('flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm', locked ? 'text-ink-400' : 'cursor-pointer hover:bg-ink-50')}>
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={!hidden}
                      onChange={() => hideColumn(c, !hidden)}
                      className="h-4 w-4 rounded border-ink-300 text-pine-600"
                    />
                    <span className="truncate">{c.label}</span>
                    {c.core && HIDEABLE_CORE.includes(c.core) && <span className="ml-auto text-[10px] text-ink-400">main</span>}
                  </label>
                )
              })}
              <button
                onClick={() => {
                  setColsMenu(false)
                  setFieldDialog({ col: null })
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-pine-700 hover:bg-pine-50"
              >
                <Plus className="h-4 w-4" /> Add a column
              </button>
            </Popover>
          )}

          {/* Summary + bulk actions */}
          <div className="flex min-h-[32px] flex-wrap items-center gap-2 text-sm text-ink-500">
            {selected.size > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-pine-50 px-3 py-1.5 text-pine-900">
                <b>{selected.size} selected</b>
                {[...selected].some((id) => !visible.some((v) => v.id === id)) && (
                  <span className="text-xs text-pine-700">(includes items hidden by filters)</span>
                )}
                {selected.size < items.length && (
                  <button onClick={() => setSelected(new Set(items.map((i) => i.id)))} className="font-medium text-pine-700 underline-offset-2 hover:underline">
                    Select all {items.length} of {clientName}
                  </button>
                )}
                <Select
                  value=""
                  onChange={(e) => {
                    const s = e.target.value
                    if (!s) return
                    for (const id of selected) studio.updateItem(id, { status: s })
                  }}
                  className="h-8 w-auto bg-white text-xs"
                  aria-label="Set status for selected"
                >
                  <option value="">Set status…</option>
                  {board?.statuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </Select>
                <Button size="sm" variant="ghost" className="text-clay-600 hover:bg-clay-50" onClick={() => setConfirmBulk(true)}>
                  <Trash2 className="h-4 w-4" /> {selected.size === items.length ? 'Delete all' : 'Delete'}
                </Button>
                <button onClick={() => setSelected(new Set())} className="rounded p-1 hover:bg-pine-100" aria-label="Clear selection">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              !studio.loading && (
                <>
                  <span>
                    <b className="text-ink-800">{items.length}</b> item{items.length === 1 ? '' : 's'}
                  </span>
                  <span>·</span>
                  <span>
                    <b className="text-ink-800">{doneCount}</b> done
                  </span>
                  {items.length > 0 && (
                    <>
                      <span>·</span>
                      <button
                        className="inline-flex items-center gap-1 font-medium text-pine-700 hover:underline"
                        onClick={() => setSelected(new Set(items.map((i) => i.id)))}
                        title="Selects every item of this client, even ones hidden by search or filters"
                      >
                        <CheckSquare className="h-3.5 w-3.5" /> Select all {items.length}
                      </button>
                    </>
                  )}
                  {(query || statusFilter || mine) && (
                    <>
                      <span>·</span>
                      <span>{visible.length} shown</span>
                      <button
                        className="font-medium text-pine-700 hover:underline"
                        onClick={() => {
                          setQuery('')
                          setStatusFilter('')
                          setMine(false)
                        }}
                      >
                        Clear filters
                      </button>
                    </>
                  )}
                </>
              )
            )}
          </div>

          {studio.loading || !board ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <Card>
              <EmptyState
                title={`Nothing planned for ${clientName} yet`}
                description="Add your first item, or bring in their existing Google Sheet. Its columns become this board’s columns."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="secondary" onClick={() => setImportOpen(true)}>
                      <FileUp className="h-4 w-4" /> Import their sheet
                    </Button>
                    <Button onClick={() => addItem()}>
                      <Plus className="h-4 w-4" /> New item
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : view === 'table' ? (
            <>
            <div className="md:hidden">
              <StudioList items={visible} board={board} team={team} selected={selected} onSelect={setSelected} onOpen={(i) => setOpenId(i.id)} onAdd={() => addItem(statusFilter ? { status: statusFilter } : {})} />
            </div>
            <div className="hidden md:block">
            <StudioTable
              columns={columns}
              items={visible}
              board={board}
              team={team}
              platforms={platforms}
              selected={selected}
              onSelect={setSelected}
              sort={sort}
              onSort={setSort}
              onCell={onCell}
              onOpen={(i) => setOpenId(i.id)}
              onDuplicate={(i) => studio.duplicateItem(i.id)}
              onAddRow={() => addItem(statusFilter ? { status: statusFilter } : {})}
              actions={{
                edit: (col) => setFieldDialog({ col }),
                hide: (col) => hideColumn(col),
                remove: (col) => setDeleteCol(col),
                move: moveField,
                add: () => setFieldDialog({ col: null }),
              }}
            />
            </div>
            </>
          ) : view === 'board' ? (
            <StudioBoardView
              items={visible}
              board={board}
              team={team}
              onMove={(i, status) => studio.updateItem(i.id, { status })}
              onOpen={(i) => setOpenId(i.id)}
              onAdd={(status) => addItem({ status })}
            />
          ) : (
            <StudioCalendar
              items={visible}
              board={board}
              team={team}
              onMoveDate={(i, post_date) => studio.updateItem(i.id, { post_date })}
              onOpen={(i) => setOpenId(i.id)}
              onAdd={(post_date) => addItem({ post_date })}
            />
          )}
        </>
      )}

      <ItemDrawer
        item={openItem}
        columns={columns}
        board={board}
        team={team}
        platforms={platforms}
        onClose={() => setOpenId(null)}
        onCell={onCell}
        onDuplicate={async (i) => {
          const copy = await studio.duplicateItem(i.id)
          if (copy) setOpenId(copy.id)
        }}
        onTitleLink={(i, url) => studio.setValue(i.id, TITLE_LINK, url)}
        onDelete={(i) => {
          setOpenId(null)
          studio.deleteItems([i.id])
          toast('Item deleted', 'info')
        }}
      />

      <FieldDialog
        open={!!fieldDialog}
        onClose={() => setFieldDialog(null)}
        coreMode={!!fieldDialog?.col?.core}
        initial={
          fieldDialog?.col
            ? fieldDialog.col.core
              ? { name: coreLabel(board, fieldDialog.col.core), type: 'text', options: [] }
              : { name: fieldDialog.col.field!.name, type: fieldDialog.col.field!.type, options: fieldDialog.col.field!.options }
            : null
        }
        onSave={saveField}
        onDelete={
          fieldDialog?.col?.field
            ? () => {
                setDeleteCol(fieldDialog.col)
                setFieldDialog(null)
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={!!deleteCol}
        onClose={() => setDeleteCol(null)}
        title={`Delete “${deleteCol?.label}”?`}
        description="This removes the column and everything typed in it, for everyone. This can’t be undone."
        confirmLabel="Delete column"
        onConfirm={async () => {
          if (deleteCol) await studio.deleteField(deleteCol.key)
          setDeleteCol(null)
        }}
      />

      <ConfirmDialog
        open={confirmBulk}
        onClose={() => setConfirmBulk(false)}
        title={selected.size === items.length && items.length > 1 ? `Delete all ${selected.size} items?` : `Delete ${selected.size} item${selected.size === 1 ? '' : 's'}?`}
        description={
          sheetConnected && fromSheetSelected > 0
            ? `They’re removed for everyone. ${fromSheetSelected} of them came from the Google Sheet and will come back on the next sync. To remove those for good, delete the rows in the sheet (or Stop syncing first). The Google Sheet itself is not changed.`
            : 'They’re removed for everyone. This can’t be undone.'
        }
        confirmLabel="Delete"
        onConfirm={async () => {
          await studio.deleteItems([...selected])
          setSelected(new Set())
          setConfirmBulk(false)
        }}
      />

      {board && (
        <StatusDialog
          open={statusOpen}
          onClose={() => setStatusOpen(false)}
          statuses={board.statuses}
          usage={usage}
          onSave={(statuses) => studio.saveBoard({ statuses })}
        />
      )}

      <SheetSyncDialog
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        sync={sheet}
        studio={studio}
        team={team}
        clientName={clientName}
      />

      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        board={board}
        fields={fields}
        team={team}
        onImport={async ({ newFields, build, newStatuses, grownFields }) => {
          if (newStatuses.length && board) await studio.saveBoard({ statuses: [...board.statuses, ...newStatuses] })
          for (const g of grownFields) await studio.updateField(g.id, { options: g.options })
          const created = await studio.addFields(newFields.map((f) => ({ name: f.name.slice(0, 60), type: f.type, options: f.options })))
          if (newFields.length && created.length !== newFields.length) return { inserted: 0, error: 'Couldn’t create the new columns.' }
          const map = new Map<number, string>()
          newFields.forEach((f, i) => map.set(f.col, created[i].id))
          const res = await studio.importItems(build(map))
          if (!res.error) toast(`Imported ${res.inserted} item${res.inserted === 1 ? '' : 's'}${newFields.length ? ` and ${newFields.length} new column${newFields.length === 1 ? '' : 's'}` : ''}`)
          return res
        }}
      />

      {/* Tiny legend for status colors on narrow screens */}
      {board && view === 'table' && items.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {board.statuses.map((s) => (
            <Chip key={s.id} color={s.color}>
              {s.label} · {usage[s.id] ?? 0}
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}
