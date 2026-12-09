import { useRef, useState } from 'react'
import {
  ArrowDownAZ,
  ArrowUpAZ,
  ChevronLeft,
  ChevronRight,
  Copy,
  EyeOff,
  Maximize2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { titleLinkOf, type StudioBoard, type StudioItem, type TeamMember } from '../../lib/studio'
import { CellEditor, LinkPill, Popover } from './Cells'
import { getCell, type Column } from './columns'

export type SortState = { key: string; dir: 'asc' | 'desc' } | null

export interface ColumnActions {
  edit: (col: Column) => void
  hide: (col: Column) => void
  remove: (col: Column) => void
  move: (col: Column, dir: -1 | 1) => void
  add: () => void
}

function ColumnHeader({
  col,
  index,
  customCount,
  firstCustomIndex,
  sort,
  onSort,
  actions,
}: {
  col: Column
  index: number
  customCount: number
  firstCustomIndex: number
  sort: SortState
  onSort: (s: SortState) => void
  actions: ColumnActions
}) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const sorted = sort?.key === col.key ? sort.dir : null
  const customPos = index - firstCustomIndex
  const item = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-ink-700 hover:bg-ink-50'
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-full w-full items-center gap-1.5 px-2 text-left text-xs font-semibold uppercase tracking-wide text-ink-500 hover:bg-ink-100/60 hover:text-ink-800"
      >
        <span className="truncate">{col.label}</span>
        {sorted === 'asc' && <ArrowDownAZ className="h-3.5 w-3.5 shrink-0 text-pine-600" />}
        {sorted === 'desc' && <ArrowUpAZ className="h-3.5 w-3.5 shrink-0 text-pine-600" />}
      </button>
      {open && btn.current && (
        <Popover anchor={btn.current} onClose={() => setOpen(false)}>
          <button className={item} onClick={() => (setOpen(false), actions.edit(col))}>
            <Pencil className="h-4 w-4 text-ink-400" /> {col.core ? 'Rename' : 'Edit column'}
          </button>
          <button className={item} onClick={() => (setOpen(false), onSort(sorted === 'asc' ? null : { key: col.key, dir: 'asc' }))}>
            <ArrowDownAZ className="h-4 w-4 text-ink-400" /> {sorted === 'asc' ? 'Clear sort' : 'Sort A → Z'}
          </button>
          <button className={item} onClick={() => (setOpen(false), onSort(sorted === 'desc' ? null : { key: col.key, dir: 'desc' }))}>
            <ArrowUpAZ className="h-4 w-4 text-ink-400" /> {sorted === 'desc' ? 'Clear sort' : 'Sort Z → A'}
          </button>
          {!col.core && customCount > 1 && (
            <>
              <button className={item} disabled={customPos <= 0} onClick={() => (setOpen(false), actions.move(col, -1))}>
                <ChevronLeft className="h-4 w-4 text-ink-400" /> Move left
              </button>
              <button className={item} disabled={customPos >= customCount - 1} onClick={() => (setOpen(false), actions.move(col, 1))}>
                <ChevronRight className="h-4 w-4 text-ink-400" /> Move right
              </button>
            </>
          )}
          {col.core !== 'title' && col.core !== 'status' && (
            <button className={item} onClick={() => (setOpen(false), actions.hide(col))}>
              <EyeOff className="h-4 w-4 text-ink-400" /> Hide column
            </button>
          )}
          {!col.core && (
            <button className={cn(item, 'text-clay-600 hover:bg-clay-50')} onClick={() => (setOpen(false), actions.remove(col))}>
              <Trash2 className="h-4 w-4" /> Delete column
            </button>
          )}
        </Popover>
      )}
    </>
  )
}

/** The spreadsheet view: every cell is editable in place. */
export function StudioTable({
  columns,
  items,
  board,
  team,
  platforms,
  selected,
  onSelect,
  sort,
  onSort,
  onCell,
  onOpen,
  onDuplicate,
  onAddRow,
  actions,
}: {
  columns: Column[]
  items: StudioItem[]
  board: StudioBoard | null
  team: TeamMember[]
  platforms: string[]
  selected: Set<string>
  onSelect: (ids: Set<string>) => void
  sort: SortState
  onSort: (s: SortState) => void
  onCell: (item: StudioItem, col: Column, value: unknown) => void
  onOpen: (item: StudioItem) => void
  onDuplicate: (item: StudioItem) => void
  onAddRow: () => void
  actions: ColumnActions
}) {
  const firstCustomIndex = columns.findIndex((c) => !c.core)
  const customCount = columns.filter((c) => !c.core).length
  const allOn = items.length > 0 && items.every((i) => selected.has(i.id))
  const totalWidth = 44 + columns.reduce((s, c) => s + c.width, 0) + 56 + 72

  return (
    <div className="overflow-x-auto rounded-xl border border-ink-200 bg-white shadow-card">
      <table className="table-fixed border-collapse text-sm" style={{ width: totalWidth }}>
        <colgroup>
          <col style={{ width: 44 }} />
          {columns.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
          <col style={{ width: 56 }} />
          <col style={{ width: 72 }} />
        </colgroup>
        <thead>
          <tr className="h-9 border-b border-ink-200 bg-ink-50/80">
            <th className="sticky left-0 z-20 bg-ink-50 px-0">
              <input
                type="checkbox"
                aria-label="Select all"
                checked={allOn}
                onChange={() => onSelect(allOn ? new Set() : new Set(items.map((i) => i.id)))}
                className="h-4 w-4 rounded border-ink-300 text-pine-600"
              />
            </th>
            {columns.map((c, i) => (
              <th
                key={c.key}
                className={cn('border-l border-ink-100 p-0', c.core === 'title' && 'sticky left-[44px] z-20 bg-ink-50')}
              >
                <ColumnHeader
                  col={c}
                  index={i}
                  customCount={customCount}
                  firstCustomIndex={firstCustomIndex}
                  sort={sort}
                  onSort={onSort}
                  actions={actions}
                />
              </th>
            ))}
            <th className="border-l border-ink-100 p-0">
              <button
                type="button"
                onClick={actions.add}
                className="flex h-9 w-full items-center justify-center text-ink-400 hover:bg-pine-50 hover:text-pine-700"
                aria-label="Add a column"
                title="Add a column"
              >
                <Plus className="h-4 w-4" />
              </button>
            </th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const on = selected.has(item.id)
            return (
              <tr key={item.id} className={cn('group h-10 border-b border-ink-100 last:border-0', on ? 'bg-pine-50/60' : 'hover:bg-ink-50/50')}>
                <td className={cn('sticky left-0 z-10 text-center', on ? 'bg-pine-50' : 'bg-white group-hover:bg-ink-50')}>
                  <input
                    type="checkbox"
                    aria-label="Select row"
                    checked={on}
                    onChange={() => {
                      const next = new Set(selected)
                      if (on) next.delete(item.id)
                      else next.add(item.id)
                      onSelect(next)
                    }}
                    className="h-4 w-4 rounded border-ink-300 text-pine-600"
                  />
                </td>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      'h-10 overflow-hidden border-l border-ink-100 p-0 focus-within:bg-white focus-within:ring-2 focus-within:ring-inset focus-within:ring-pine-500',
                      c.core === 'title' && cn('sticky left-[44px] z-10', on ? 'bg-pine-50' : 'bg-white group-hover:bg-ink-50')
                    )}
                  >
                    {c.core === 'title' && titleLinkOf(item) ? (
                      <div className="flex h-full items-center">
                        <div className="min-w-0 flex-1">
                          <CellEditor col={c} value={getCell(item, c)} onChange={(v) => onCell(item, c, v)} board={board} team={team} platforms={platforms} />
                        </div>
                        <LinkPill url={titleLinkOf(item)!} className="mr-2" />
                      </div>
                    ) : (
                      <CellEditor
                        col={c}
                        value={getCell(item, c)}
                        onChange={(v) => onCell(item, c, v)}
                        board={board}
                        team={team}
                        platforms={platforms}
                      />
                    )}
                  </td>
                ))}
                <td className="border-l border-ink-100" />
                <td className="px-1">
                  <div className="flex items-center justify-end gap-0.5 opacity-60 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => onDuplicate(item)}
                      className="rounded p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                      aria-label="Duplicate"
                      title="Duplicate"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      className="rounded p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                      aria-label="Open details"
                      title="Open details"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
          <tr>
            <td colSpan={columns.length + 3} className="p-0">
              <button
                type="button"
                onClick={onAddRow}
                className="flex h-10 w-full items-center gap-2 px-3 text-sm font-medium text-ink-500 hover:bg-pine-50 hover:text-pine-700"
              >
                <Plus className="h-4 w-4" /> New item
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
