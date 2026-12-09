import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Dialog } from '../ui/dialog'
import { Button, Field, Input, Select } from '../ui/primitives'
import { cn } from '../../lib/utils'
import {
  CHIP_COLORS,
  DOT_CLASS,
  FIELD_TYPES,
  newOptionId,
  nextColor,
  slugId,
  type ChipColor,
  type FieldType,
  type SelectOption,
  type StatusOption,
} from '../../lib/studio'
import { Chip } from './Cells'

function ColorPicker({ value, onChange }: { value: ChipColor; onChange: (c: ChipColor) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {CHIP_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={c}
          className={cn('h-5 w-5 rounded-full ring-offset-1', DOT_CLASS[c], value === c && 'ring-2 ring-ink-700')}
        />
      ))}
    </div>
  )
}

/** Edits a list of labelled, coloured options (dropdown choices or statuses). */
function OptionList<T extends SelectOption>({
  options,
  onChange,
  make,
  extra,
}: {
  options: T[]
  onChange: (o: T[]) => void
  make: (label: string, color: ChipColor) => T
  extra?: (o: T, set: (patch: Partial<T>) => void) => React.ReactNode
}) {
  const [newLabel, setNewLabel] = useState('')
  const [colorFor, setColorFor] = useState<string | null>(null)
  const set = (id: string, patch: Partial<T>) => onChange(options.map((o) => (o.id === id ? { ...o, ...patch } : o)))
  const move = (i: number, d: -1 | 1) => {
    const next = [...options]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  const add = () => {
    const label = newLabel.trim()
    if (!label) return
    onChange([...options, make(label, nextColor(options.length))])
    setNewLabel('')
  }
  return (
    <div className="space-y-1.5">
      {options.map((o, i) => (
        <div key={o.id} className="rounded-lg border border-ink-100 bg-ink-50/40 p-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setColorFor(colorFor === o.id ? null : o.id)}
              className={cn('h-5 w-5 shrink-0 rounded-full', DOT_CLASS[o.color])}
              aria-label="Change color"
            />
            <Input value={o.label} onChange={(e) => set(o.id, { label: e.target.value } as Partial<T>)} className="h-8" aria-label="Option name" />
            {extra?.(o, (patch) => set(o.id, patch))}
            <button type="button" onClick={() => move(i, -1)} className="rounded p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Move up">
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => move(i, 1)} className="rounded p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Move down">
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChange(options.filter((x) => x.id !== o.id))}
              className="rounded p-1 text-ink-400 hover:bg-clay-50 hover:text-clay-600"
              aria-label="Remove option"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {colorFor === o.id && (
            <div className="mt-1.5 pl-7">
              <ColorPicker
                value={o.color}
                onChange={(c) => {
                  set(o.id, { color: c } as Partial<T>)
                  setColorFor(null)
                }}
              />
            </div>
          )}
        </div>
      ))}
      <div className="flex gap-1.5">
        <Input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          placeholder="Add an option…"
          className="h-8"
        />
        <Button type="button" size="sm" variant="secondary" onClick={add} disabled={!newLabel.trim()}>
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>
    </div>
  )
}

export interface FieldDraft {
  name: string
  type: FieldType
  options: SelectOption[]
}

/** Create a new column, or edit a custom one (name, type, dropdown choices). */
export function FieldDialog({
  open,
  onClose,
  initial,
  onSave,
  onDelete,
  coreMode,
}: {
  open: boolean
  onClose: () => void
  initial?: FieldDraft | null
  onSave: (d: FieldDraft) => void | Promise<void>
  onDelete?: () => void
  /** Core fields: only the label can change. */
  coreMode?: boolean
}) {
  const [draft, setDraft] = useState<FieldDraft>({ name: '', type: 'text', options: [] })
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (open) setDraft(initial ?? { name: '', type: 'text', options: [] })
  }, [open, initial])

  const hasOptions = draft.type === 'select' || draft.type === 'multi_select'
  const changingAway = initial && initial.type !== draft.type && !coreMode

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? (coreMode ? 'Rename column' : 'Edit column') : 'Add a column'}
      footer={
        <>
          {onDelete && (
            <Button variant="ghost" className="mr-auto text-clay-600 hover:bg-clay-50" onClick={onDelete}>
              <Trash2 className="h-4 w-4" /> Delete column
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={saving}
            disabled={!draft.name.trim()}
            onClick={async () => {
              setSaving(true)
              await onSave({ ...draft, name: draft.name.trim(), options: draft.options.filter((o) => o.label.trim()) })
              setSaving(false)
            }}
          >
            {initial ? 'Save' : 'Add column'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Column name">
          <Input
            autoFocus
            value={draft.name}
            maxLength={60}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="e.g. Hook, CTA, Product, Canva link"
          />
        </Field>

        {!coreMode && (
          <Field label="Type" hint={FIELD_TYPES.find((t) => t.value === draft.type)?.hint}>
            <div className="grid grid-cols-3 gap-1.5">
              {FIELD_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setDraft({ ...draft, type: t.value })}
                  className={cn(
                    'rounded-lg border px-2 py-2 text-left text-sm font-medium transition-colors',
                    draft.type === t.value ? 'border-pine-500 bg-pine-50 text-pine-800' : 'border-ink-200 text-ink-700 hover:bg-ink-50'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </Field>
        )}

        {changingAway && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Changing the type keeps values that still fit and clears the ones that don't.
          </p>
        )}

        {hasOptions && !coreMode && (
          <Field label="Choices">
            <OptionList
              options={draft.options}
              onChange={(options) => setDraft({ ...draft, options })}
              make={(label, color) => ({ id: newOptionId(), label, color })}
            />
          </Field>
        )}
      </div>
    </Dialog>
  )
}

/** Edit the board's status list: names, colors, order, and which count as done. */
export function StatusDialog({
  open,
  onClose,
  statuses,
  onSave,
  usage,
}: {
  open: boolean
  onClose: () => void
  statuses: StatusOption[]
  onSave: (s: StatusOption[]) => void | Promise<void>
  usage: Record<string, number>
}) {
  const [list, setList] = useState<StatusOption[]>(statuses)
  useEffect(() => {
    if (open) setList(statuses)
  }, [open, statuses])
  const removedInUse = statuses.filter((s) => !list.some((x) => x.id === s.id) && (usage[s.id] ?? 0) > 0)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Statuses"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={list.filter((s) => s.label.trim()).length === 0}
            onClick={async () => {
              await onSave(list.filter((s) => s.label.trim()))
              onClose()
            }}
          >
            Save statuses
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-ink-500">
        The steps a piece of content goes through for this client. Tick <b>Done</b> on the ones that count as finished work, so
        the Daily Log can offer to log them.
      </p>
      <OptionList
        options={list}
        onChange={setList}
        make={(label, color) => ({ id: `${slugId(label)}_${newOptionId().slice(0, 3)}`, label, color, done: false })}
        extra={(o, set) => (
          <label className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs font-medium text-ink-600">
            <input
              type="checkbox"
              checked={o.done}
              onChange={(e) => set({ done: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-ink-300 text-pine-600"
            />
            Done
          </label>
        )}
      />
      {removedInUse.length > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {removedInUse.map((s) => `${s.label} (${usage[s.id]})`).join(', ')} still {removedInUse.length === 1 ? 'has' : 'have'} items.
          They'll keep the old status until you change them.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {list.map((s) => (
          <Chip key={s.id} color={s.color}>
            {s.label || '…'}
            {s.done && ' ✓'}
          </Chip>
        ))}
      </div>
    </Dialog>
  )
}
