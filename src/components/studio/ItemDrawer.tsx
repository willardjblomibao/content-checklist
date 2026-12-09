import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Link2, RefreshCw, Trash2, X } from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { normalizeUrl, titleLinkOf, type StudioBoard, type StudioItem, type TeamMember } from '../../lib/studio'
import { Button } from '../ui/primitives'
import { CellEditor, LinkPill } from './Cells'
import { SHEET_KEY } from '../../lib/sheetSync'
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
  onTitleLink,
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
  onTitleLink: (item: StudioItem, url: string | null) => void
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
          {typeof item.values?.[SHEET_KEY] === 'string' ? (
            <div className="space-y-2">
              {titleLinkOf(item) && <LinkPill url={titleLinkOf(item)!} className="px-2.5 py-1.5 text-xs" />}
              <p className="flex items-start gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
                <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                From the Google Sheet. Edit the sheet’s columns (and the title’s link) in the sheet: changes there replace edits made here.
              </p>
            </div>
          ) : (
            <TitleLinkField key={item.id} item={item} onSave={(url) => onTitleLink(item, url)} />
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

/** The link behind the title (e.g. the Drive file), editable and tappable. */
function TitleLinkField({ item, onSave }: { item: StudioItem; onSave: (url: string | null) => void }) {
  const current = titleLinkOf(item) ?? ''
  const [draft, setDraft] = useState(current)
  useEffect(() => setDraft(current), [current])
  const commit = () => {
    const next = normalizeUrl(draft)
    if (next === current) return
    if (next && !/^https?:\/\//i.test(next)) {
      setDraft(current)
      return
    }
    onSave(next || null)
  }
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Title link</p>
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            type="url"
            inputMode="url"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') {
                e.stopPropagation()
                setDraft(current)
              }
            }}
            placeholder="Paste the Drive / Canva link"
            className="h-10 w-full rounded-lg border border-ink-200 bg-white pl-9 pr-3 text-sm text-ink-900 placeholder:text-ink-400 focus:border-pine-500 focus:outline-none focus:ring-2 focus:ring-pine-500/20"
          />
        </div>
        {current && <LinkPill url={current} className="px-2.5 py-1.5 text-xs" />}
      </div>
    </div>
  )
}
