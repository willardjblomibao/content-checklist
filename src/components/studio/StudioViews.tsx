import { useMemo, useState } from 'react'
import { Plus, ChevronLeft, ChevronRight, ExternalLink, Film, Images, Type, User } from 'lucide-react'
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { cn } from '../../lib/utils'
import { DOT_CLASS, statusOf, titleLinkOf, type StudioBoard, type StudioItem, type TeamMember } from '../../lib/studio'
import { Chip, Dot, LinkPill } from './Cells'

const TYPE_ICON = { video: Film, carousel: Images, text_post: Type, other: Type } as const

function initialsOf(name?: string) {
  if (!name) return ''
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}

function ItemCard({
  item,
  board,
  team,
  onOpen,
  compact,
  showStatus,
}: {
  item: StudioItem
  board: StudioBoard | null
  team: TeamMember[]
  onOpen: () => void
  compact?: boolean
  showStatus?: boolean
}) {
  const st = statusOf(board, item.status)
  const who = team.find((m) => m.id === item.assignee_id)?.full_name
  const Icon = item.content_type ? TYPE_ICON[item.content_type] : null
  const link = titleLinkOf(item)
  return (
    <div
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/item', item.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onClick={onOpen}
      className={cn(
        'w-full cursor-pointer rounded-lg border border-ink-200 bg-white text-left shadow-card transition hover:border-pine-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-pine-500 active:scale-[0.99]',
        compact ? 'px-1.5 py-1' : 'p-2.5'
      )}
    >
      {compact ? (
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-ink-800">
          <Dot color={st.color} />
          <span className="truncate">{item.title || 'Untitled'}</span>
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="ml-auto shrink-0 text-sky-600 hover:text-sky-800"
              aria-label="Open link"
              title={link}
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </span>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <p className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold text-ink-900">{item.title || <span className="text-ink-400">Untitled</span>}</p>
            {link && <LinkPill url={link} className="mt-px" />}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
            {showStatus && <Chip color={st.color}>{st.label}</Chip>}
            {item.post_date && <span className="font-medium text-ink-700">{format(parseISO(item.post_date), 'MMM d')}</span>}
            {item.platform && <span className="rounded bg-ink-100 px-1.5 py-0.5 font-medium text-ink-700">{item.platform}</span>}
            {Icon && (
              <span className="inline-flex items-center gap-0.5">
                <Icon className="h-3 w-3" />
                {item.content_type === 'video' && item.video_format ? (item.video_format === 'short' ? 'Short' : 'Long') : ''}
              </span>
            )}
            {who && (
              <span
                className="ml-auto flex h-5 w-5 items-center justify-center rounded-full bg-pine-100 text-[9px] font-bold text-pine-800"
                title={who}
              >
                {initialsOf(who) || <User className="h-3 w-3" />}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** Phone layout for the Table view: one card per item, tap to open. */
export function StudioList({
  items,
  board,
  team,
  onOpen,
  onAdd,
}: {
  items: StudioItem[]
  board: StudioBoard | null
  team: TeamMember[]
  onOpen: (item: StudioItem) => void
  onAdd: () => void
}) {
  return (
    <div className="space-y-2">
      {items.map((it) => (
        <ItemCard key={it.id} item={it} board={board} team={team} onOpen={() => onOpen(it)} showStatus />
      ))}
      <button
        type="button"
        onClick={onAdd}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-ink-300 py-3 text-sm font-medium text-ink-600 active:bg-ink-50"
      >
        <Plus className="h-4 w-4" /> New item
      </button>
    </div>
  )
}

/** Kanban: one column per status; drag cards between them. */
export function StudioBoardView({
  items,
  board,
  team,
  onMove,
  onOpen,
  onAdd,
}: {
  items: StudioItem[]
  board: StudioBoard | null
  team: TeamMember[]
  onMove: (item: StudioItem, status: string) => void
  onOpen: (item: StudioItem) => void
  onAdd: (status: string) => void
}) {
  const [over, setOver] = useState<string | null>(null)
  const statuses = board?.statuses ?? []
  const known = new Set(statuses.map((s) => s.id))
  const orphans = items.filter((i) => !known.has(i.status))
  const columns = [...statuses, ...(orphans.length ? [{ id: '__other', label: 'Other status', color: 'slate' as const, done: false }] : [])]

  return (
    <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:mx-[-4px] sm:snap-none sm:px-1">
      {columns.map((s) => {
        const list = s.id === '__other' ? orphans : items.filter((i) => i.status === s.id)
        return (
          <div
            key={s.id}
            onDragOver={(e) => {
              if (s.id === '__other') return
              e.preventDefault()
              setOver(s.id)
            }}
            onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              const id = e.dataTransfer.getData('text/item')
              const it = items.find((x) => x.id === id)
              if (it && s.id !== '__other' && it.status !== s.id) onMove(it, s.id)
            }}
            className={cn(
              'flex w-[82vw] max-w-[300px] shrink-0 snap-start flex-col rounded-xl border bg-ink-50/70 transition-colors sm:w-[272px]',
              over === s.id ? 'border-pine-400 bg-pine-50/70' : 'border-ink-100'
            )}
          >
            <div className="flex items-center gap-2 px-3 pb-2 pt-3">
              <span className={cn('h-2 w-2 rounded-full', DOT_CLASS[s.color])} />
              <span className="text-sm font-semibold text-ink-800">{s.label}</span>
              <span className="text-xs font-medium text-ink-400">{list.length}</span>
              {s.done && <Chip color="pine" className="ml-auto">Done</Chip>}
            </div>
            <div className="flex min-h-[60px] flex-1 flex-col gap-2 px-2 pb-2">
              {list.map((it) => (
                <ItemCard key={it.id} item={it} board={board} team={team} onOpen={() => onOpen(it)} />
              ))}
            </div>
            {s.id !== '__other' && (
              <button
                type="button"
                onClick={() => onAdd(s.id)}
                className="mx-2 mb-2 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-ink-500 hover:bg-white hover:text-pine-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Month calendar by post date; drag items to another day. */
export function StudioCalendar({
  items,
  board,
  team,
  onMoveDate,
  onOpen,
  onAdd,
}: {
  items: StudioItem[]
  board: StudioBoard | null
  team: TeamMember[]
  onMoveDate: (item: StudioItem, date: string) => void
  onOpen: (item: StudioItem) => void
  onAdd: (date: string) => void
}) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [over, setOver] = useState<string | null>(null)
  const [picked, setPicked] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month))
    const end = endOfWeek(endOfMonth(month))
    const out: Date[] = []
    for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
    return out
  }, [month])
  const byDay = useMemo(() => {
    const m = new Map<string, StudioItem[]>()
    for (const it of items) {
      if (!it.post_date) continue
      const list = m.get(it.post_date) ?? []
      list.push(it)
      m.set(it.post_date, list)
    }
    return m
  }, [items])
  const undated = items.filter((i) => !i.post_date)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setMonth((m) => addMonths(m, -1))}
          className="rounded-lg border border-ink-200 bg-white p-1.5 text-ink-600 hover:bg-ink-50"
          aria-label="Previous month"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <h3 className="min-w-[140px] flex-1 text-center sm:flex-none text-base font-semibold text-ink-900">{format(month, 'MMMM yyyy')}</h3>
        <button
          onClick={() => setMonth((m) => addMonths(m, 1))}
          className="rounded-lg border border-ink-200 bg-white p-1.5 text-ink-600 hover:bg-ink-50"
          aria-label="Next month"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          onClick={() => {
            setMonth(startOfMonth(new Date()))
            setPicked(format(new Date(), 'yyyy-MM-dd'))
          }}
          className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-pine-700 hover:bg-pine-50">
          Today
        </button>
        {undated.length > 0 && <span className="w-full text-xs text-ink-500 sm:ml-auto sm:w-auto">{undated.length} without a date (see Table)</span>}
      </div>
      {/* Phones: compact month with dots, and the picked day's items below */}
      <div className="md:hidden">
        <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-ink-200 bg-white">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <div key={i} className="border-b border-ink-100 bg-ink-50 py-1.5 text-center text-[11px] font-semibold text-ink-500">
              {d}
            </div>
          ))}
          {days.map((d) => {
            const key = format(d, 'yyyy-MM-dd')
            const list = byDay.get(key) ?? []
            const inMonth = isSameMonth(d, month)
            const active = key === picked
            return (
              <button
                key={key}
                type="button"
                onClick={() => setPicked(key)}
                className={cn('flex h-[52px] flex-col items-center justify-start gap-1 pt-1.5', !inMonth && 'bg-ink-50/60')}
                aria-label={`${format(d, 'MMM d')}, ${list.length} item${list.length === 1 ? '' : 's'}`}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                    active ? 'bg-pine-600 text-white' : isToday(d) ? 'text-pine-700 ring-1 ring-pine-300' : inMonth ? 'text-ink-700' : 'text-ink-300'
                  )}
                >
                  {format(d, 'd')}
                </span>
                <span className="flex h-1.5 gap-0.5">
                  {list.slice(0, 3).map((it) => (
                    <span key={it.id} className={cn('h-1.5 w-1.5 rounded-full', DOT_CLASS[statusOf(board, it.status).color])} />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-3 space-y-2">
          <p className="text-sm font-semibold text-ink-800">{format(parseISO(picked), 'EEEE, MMM d')}</p>
          {(byDay.get(picked) ?? []).map((it) => (
            <ItemCard key={it.id} item={it} board={board} team={team} onOpen={() => onOpen(it)} showStatus />
          ))}
          {(byDay.get(picked) ?? []).length === 0 && <p className="text-sm text-ink-500">Nothing planned for this day.</p>}
          <button
            type="button"
            onClick={() => onAdd(picked)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-ink-300 py-3 text-sm font-medium text-ink-600 active:bg-ink-50"
          >
            <Plus className="h-4 w-4" /> Add on {format(parseISO(picked), 'MMM d')}
          </button>
        </div>
      </div>

      <div className="hidden overflow-x-auto md:block">
        <div className="grid min-w-[720px] grid-cols-7 overflow-hidden rounded-xl border border-ink-200 bg-ink-200 gap-px">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="bg-ink-50 px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
              {d}
            </div>
          ))}
          {days.map((d) => {
            const key = format(d, 'yyyy-MM-dd')
            const list = byDay.get(key) ?? []
            const inMonth = isSameMonth(d, month)
            return (
              <div
                key={key}
                onDragOver={(e) => {
                  e.preventDefault()
                  setOver(key)
                }}
                onDragLeave={() => setOver((o) => (o === key ? null : o))}
                onDrop={(e) => {
                  e.preventDefault()
                  setOver(null)
                  const it = items.find((x) => x.id === e.dataTransfer.getData('text/item'))
                  if (it && it.post_date !== key) onMoveDate(it, key)
                }}
                className={cn(
                  'group min-h-[108px] p-1.5 transition-colors',
                  inMonth ? 'bg-white' : 'bg-ink-50/70',
                  over === key && 'bg-pine-50'
                )}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={cn(
                      'flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold',
                      isToday(d) ? 'bg-pine-600 text-white' : inMonth ? 'text-ink-700' : 'text-ink-300'
                    )}
                  >
                    {format(d, 'd')}
                  </span>
                  <button
                    onClick={() => onAdd(key)}
                    className="rounded p-0.5 text-ink-300 opacity-0 hover:bg-pine-50 hover:text-pine-700 group-hover:opacity-100 focus:opacity-100"
                    aria-label={`Add item on ${format(d, 'MMM d')}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-1">
                  {list.slice(0, 4).map((it) => (
                    <ItemCard key={it.id} item={it} board={board} team={team} onOpen={() => onOpen(it)} compact />
                  ))}
                  {list.length > 4 && <p className="px-1 text-[11px] font-medium text-ink-500">+{list.length - 4} more</p>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
