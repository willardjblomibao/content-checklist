import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Trash2, X } from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import type { StudioBoard, StudioItem, TeamMember } from '../../lib/studio'
import { Button } from '../ui/primitives'
import { CellEditor } from './Cells'
import { getCell, type Column } from './columns'

/** Side panel with every field of one item as a full form. */
export function ItemDrawer({
  item,
  columns,
  board,
  team,
  platforms,
  onClose,
  onCell,
  onDelete,
  onDuplicate,
}: {
  item: StudioItem | null
  columns: Column[]
  board: StudioBoard | null
  team: TeamMember[]
  platforms: string[]
  onClose: () => void
  onCell: (item: StudioItem, col: Column, value: unknown) => void
  onDelete: (item: StudioItem) => void
  onDuplicate: (item: StudioItem) => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    if (item) document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [item, onClose])

  if (!item) return null
  const title = columns.find((c) => c.core === 'title')
  const rest = columns.filter((c) => c.core !== 'title')
  const editor = team.find((m) => m.id === item.updated_by)?.full_name

  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Item details">
      <div className="absolute inset-0 bg-ink-950/25 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col bg-white shadow-softLg">
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3">
          <p className="text-xs font-medium text-ink-500">
            {editor ? `Edited by ${editor} · ` : 'Updated '}
            {formatDistanceToNow(parseISO(item.updated_at), { addSuffix: true })}
          </p>
          <button onClick={onClose} className="rounded-lg p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {title && (
            <div className="-mx-1 text-lg">
              <CellEditor col={title} value={item.title} onChange={(v) => onCell(item, title, v)} board={board} team={team} platforms={platforms} />
            </div>
          )}
          {rest.map((c) => (
            <div key={c.key} className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{c.label}</p>
              <CellEditor
                col={c}
                value={getCell(item, c)}
                onChange={(v) => onCell(item, c, v)}
                board={board}
                team={team}
                platforms={platforms}
                dense={false}
              />
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t border-ink-100 bg-ink-50/50 px-5 py-3">
          <Button variant="ghost" className="text-clay-600 hover:bg-clay-50" onClick={() => onDelete(item)}>
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
          <Button variant="secondary" className="ml-auto" onClick={() => onDuplicate(item)}>
            <Copy className="h-4 w-4" /> Duplicate
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </aside>
    </div>,
    document.body
  )
}
