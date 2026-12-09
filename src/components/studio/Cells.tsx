import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, ExternalLink } from 'lucide-react'
import { format, parseISO, isValid } from 'date-fns'
import { cn } from '../../lib/utils'
import {
  CHIP_CLASS,
  CONTENT_TYPES,
  DOT_CLASS,
  PLATFORM_SUGGESTIONS,
  VIDEO_FORMATS,
  linkLabel,
  type ChipColor,
  type SelectOption,
  type StudioBoard,
  type TeamMember,
} from '../../lib/studio'
import type { Column } from './columns'

/** Small tappable pill that opens a link in a new tab (e.g. the title's Drive file). */
export function LinkPill({ url, className }: { url: string; className?: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      title={url}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-200 hover:bg-sky-100 active:bg-sky-200',
        className
      )}
    >
      <ExternalLink className="h-3 w-3" />
      {linkLabel(url)}
    </a>
  )
}

export function Chip({ color, children, className }: { color: ChipColor; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 truncate rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset',
        CHIP_CLASS[color] ?? CHIP_CLASS.slate,
        className
      )}
    >
      {children}
    </span>
  )
}

export function Dot({ color }: { color: ChipColor }) {
  return <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT_CLASS[color] ?? DOT_CLASS.slate)} />
}

/** A chip that opens the phone/OS picker: a real <select> laid invisibly on top. */
function ChipSelect({
  value,
  options,
  onChange,
  placeholder,
  ariaLabel,
  dense,
}: {
  value: string | null
  options: (SelectOption & { group?: string })[]
  onChange: (v: string | null) => void
  placeholder: string
  ariaLabel: string
  dense: boolean
}) {
  const current = options.find((o) => o.id === value)
  return (
    <div className={cn('relative flex min-w-0 items-center', dense ? 'h-full px-2' : 'h-10 rounded-lg border border-ink-200 bg-white px-2.5')}>
      {current ? (
        <Chip color={current.color}>
          <Dot color={current.color} />
          {current.label}
        </Chip>
      ) : (
        <span className="truncate text-sm text-ink-400">{placeholder}</span>
      )}
      {!dense && <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-ink-400" />}
      <select
        aria-label={ariaLabel}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Text that saves on blur / Enter, and reverts on Escape. */
function TextCell({
  value,
  onCommit,
  type = 'text',
  placeholder,
  dense,
  bold,
  multiline,
  ariaLabel,
  list,
}: {
  list?: string
  value: string
  onCommit: (v: string) => void
  type?: 'text' | 'number' | 'url'
  placeholder?: string
  dense: boolean
  bold?: boolean
  multiline?: boolean
  ariaLabel: string
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => {
    if (draft !== value) onCommit(draft)
  }
  const cls = cn(
    'w-full bg-transparent text-sm text-ink-900 placeholder:text-ink-300 focus:outline-none',
    dense ? 'h-full px-2' : 'rounded-lg border border-ink-200 bg-white px-3 focus:border-pine-500 focus:ring-2 focus:ring-pine-500/15',
    bold && 'font-semibold'
  )
  if (multiline && !dense) {
    return (
      <textarea
        aria-label={ariaLabel}
        value={draft}
        placeholder={placeholder}
        rows={4}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        className={cn(cls, 'py-2.5 resize-y')}
      />
    )
  }
  return (
    <input
      aria-label={ariaLabel}
      list={list}
      type="text"
      inputMode={type === 'number' ? 'decimal' : undefined}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setDraft(value)
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur())
        }
      }}
      className={cn(cls, !dense && 'h-10')}
      title={dense && draft.length > 30 ? draft : undefined}
    />
  )
}

/** Small popover anchored to a button (used for Tags). */
export function Popover({ anchor, onClose, children }: { anchor: HTMLElement; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const rect = anchor.getBoundingClientRect()
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [anchor, onClose])
  const top = Math.min(rect.bottom + 4, window.innerHeight - 280)
  const left = Math.min(rect.left, window.innerWidth - 236)
  return createPortal(
    <div
      ref={ref}
      style={{ top, left }}
      className="fixed z-50 max-h-72 w-56 overflow-auto rounded-xl border border-ink-100 bg-white p-1.5 shadow-softLg"
    >
      {children}
    </div>,
    document.body
  )
}

function TagsCell({
  value,
  options,
  onChange,
  dense,
  ariaLabel,
}: {
  value: string[]
  options: SelectOption[]
  onChange: (v: string[]) => void
  dense: boolean
  ariaLabel: string
}) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const chosen = options.filter((o) => value.includes(o.id))
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex w-full min-w-0 items-center gap-1 overflow-hidden text-left',
          dense ? 'h-full px-2' : 'min-h-10 flex-wrap rounded-lg border border-ink-200 bg-white px-2.5 py-1.5'
        )}
      >
        {chosen.length ? (
          chosen.map((o) => (
            <Chip key={o.id} color={o.color}>
              {o.label}
            </Chip>
          ))
        ) : (
          <span className="text-sm text-ink-400">{dense ? '' : 'Choose…'}</span>
        )}
      </button>
      {open && btn.current && (
        <Popover anchor={btn.current} onClose={() => setOpen(false)}>
          {options.length === 0 && <p className="px-2 py-1.5 text-xs text-ink-500">No options yet. Add some in the column menu.</p>}
          {options.map((o) => {
            const on = value.includes(o.id)
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-ink-50"
              >
                <span
                  className={cn(
                    'flex h-4 w-4 items-center justify-center rounded border',
                    on ? 'border-pine-600 bg-pine-600 text-white' : 'border-ink-300'
                  )}
                >
                  {on && <Check className="h-3 w-3" />}
                </span>
                <Chip color={o.color}>{o.label}</Chip>
              </button>
            )
          })}
        </Popover>
      )}
    </>
  )
}

/**
 * Shows and edits one cell. `dense` = inside the table (borderless);
 * otherwise a full form control (item details panel).
 */
export function CellEditor({
  col,
  value,
  onChange,
  board,
  team,
  platforms,
  dense = true,
}: {
  col: Column
  value: unknown
  onChange: (v: unknown) => void
  board: StudioBoard | null
  team: TeamMember[]
  platforms: string[]
  dense?: boolean
}) {
  const label = col.label
  const str = value === null || value === undefined ? '' : String(value)

  switch (col.type) {
    case 'title':
      return <TextCell value={str} onCommit={onChange} placeholder="Untitled" dense={dense} bold ariaLabel={label} />
    case 'text':
      return <TextCell value={str} onCommit={(v) => onChange(v)} dense={dense} ariaLabel={label} />
    case 'long_text':
      return <TextCell value={str} onCommit={(v) => onChange(v)} dense={dense} multiline ariaLabel={label} />
    case 'number':
      return (
        <TextCell
          value={str}
          type="number"
          onCommit={(v) => {
            const n = Number(v.replace(/,/g, ''))
            onChange(v.trim() === '' || Number.isNaN(n) ? null : n)
          }}
          dense={dense}
          ariaLabel={label}
        />
      )
    case 'url': {
      return (
        <div className={cn('flex min-w-0 items-center', dense ? 'h-full' : 'gap-2')}>
          <TextCell value={str} type="url" onCommit={(v) => onChange(v.trim())} placeholder={dense ? '' : 'https://'} dense={dense} ariaLabel={label} />
          {str && (
            <a
              href={/^https?:\/\//i.test(str) ? str : `https://${str}`}
              target="_blank"
              rel="noreferrer"
              className="mr-1.5 shrink-0 rounded p-1 text-pine-600 hover:bg-pine-50"
              aria-label="Open link"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )
    }
    case 'date': {
      const ok = str && isValid(parseISO(str))
      return (
        <div className={cn('relative flex items-center', dense ? 'h-full px-2' : 'h-10 rounded-lg border border-ink-200 bg-white px-3')}>
          <span className={cn('text-sm', ok ? 'text-ink-900' : 'text-ink-300')}>{ok ? format(parseISO(str), 'EEE, MMM d') : dense ? '' : 'Pick a date'}</span>
          <input
            type="date"
            aria-label={label}
            value={ok ? str : ''}
            onChange={(e) => onChange(e.target.value || null)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
      )
    }
    case 'checkbox':
      return (
        <label className={cn('flex cursor-pointer items-center', dense ? 'h-full justify-center' : 'h-10 gap-2')}>
          <input
            type="checkbox"
            checked={!!value}
            onChange={(e) => onChange(e.target.checked)}
            className="h-4 w-4 rounded border-ink-300 text-pine-600 focus:ring-pine-500"
            aria-label={label}
          />
          {!dense && <span className="text-sm text-ink-700">{value ? 'Yes' : 'No'}</span>}
        </label>
      )
    case 'status':
      return (
        <ChipSelect
          value={str || null}
          options={board?.statuses ?? []}
          onChange={(v) => v && onChange(v)}
          placeholder="Status"
          ariaLabel={label}
          dense={dense}
        />
      )
    case 'select':
      return (
        <ChipSelect
          value={str || null}
          options={col.field?.options ?? []}
          onChange={onChange}
          placeholder={dense ? '' : 'Choose…'}
          ariaLabel={label}
          dense={dense}
        />
      )
    case 'multi_select':
      return (
        <TagsCell
          value={Array.isArray(value) ? (value as string[]) : []}
          options={col.field?.options ?? []}
          onChange={onChange}
          dense={dense}
          ariaLabel={label}
        />
      )
    case 'person':
      return (
        <ChipSelect
          value={str || null}
          options={team.map((m) => ({ id: m.id, label: m.full_name || 'Unnamed', color: 'slate' as ChipColor }))}
          onChange={onChange}
          placeholder={dense ? '' : 'Unassigned'}
          ariaLabel={label}
          dense={dense}
        />
      )
    case 'content_type':
      return (
        <ChipSelect
          value={str || null}
          options={CONTENT_TYPES.map((t, i) => ({ id: t.value, label: t.label, color: (['rose', 'blue', 'amber', 'slate'] as ChipColor[])[i] }))}
          onChange={onChange}
          placeholder={dense ? '' : 'Choose…'}
          ariaLabel={label}
          dense={dense}
        />
      )
    case 'video_format':
      return (
        <ChipSelect
          value={str || null}
          options={VIDEO_FORMATS.map((t, i) => ({ id: t.value, label: t.label, color: (['teal', 'violet'] as ChipColor[])[i] }))}
          onChange={onChange}
          placeholder={dense ? '' : 'Choose…'}
          ariaLabel={label}
          dense={dense}
        />
      )
    case 'platform': {
      const list = Array.from(new Set([...PLATFORM_SUGGESTIONS, ...platforms])).sort()
      return (
        <>
          <TextCell
            value={str}
            onCommit={(v) => onChange(v.trim() || null)}
            dense={dense}
            placeholder={dense ? '' : 'Facebook, TikTok…'}
            ariaLabel={label}
            list={`platforms-${col.key}`}
          />
          <datalist id={`platforms-${col.key}`}>
            {list.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </>
      )
    }
    default:
      return <span className="px-2 text-sm">{str}</span>
  }
}
