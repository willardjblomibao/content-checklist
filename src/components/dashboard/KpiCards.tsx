import { Video, GalleryHorizontal, FileText, Repeat, Layers, CalendarDays } from 'lucide-react'
import { CountUp } from '../ui/motion'
import { format } from 'date-fns'
import { Segmented, StatCard } from '../ui/primitives'
import { percentChange } from '../../lib/utils'

export type RangeKey = 'today' | 'week' | 'month' | 'custom'

const COMPARE_LABEL: Record<RangeKey, string> = {
  today: 'vs yesterday',
  week: 'vs last week',
  month: 'vs last month',
  custom: 'vs previous period',
}

function sum(t: Record<string, number>, keys: string[]) {
  return keys.reduce((s, k) => s + (t[k] ?? 0), 0)
}

const TILES = [
  { label: 'Videos edited', keys: ['videos_edited_count'], icon: Video },
  { label: 'Carousels edited', keys: ['carousels_edited_count'], icon: GalleryHorizontal },
  { label: 'Text posts prepared', keys: ['text_posts_prepared_count'], icon: FileText },
  {
    label: 'Re-edits',
    keys: ['videos_reedited_count', 'carousels_reedited_count', 'text_posts_reedited_count'],
    icon: Repeat,
    // Fewer re-edits is the good direction.
    lowerIsBetter: true,
  },
] as const

/**
 * Production totals for the selected range: a highlighted "Total items" tile
 * plus one tile per content type. Re-edits for all three types are rolled
 * into one tile. When `previous` is given, each tile shows the change
 * against the same span one period earlier.
 */
export function KpiCards({
  totals,
  previous,
  range,
  videoSplit,
}: {
  totals: Record<string, number>
  previous?: Record<string, number>
  range: RangeKey
  /** Short/long-form split of the "Videos edited" tile. */
  videoSplit?: { short: number; long: number }
}) {
  const allKeys = Object.keys(totals)
  const tiles = [
    { label: 'Total items', keys: allKeys as readonly string[], icon: Layers, highlight: true, lowerIsBetter: false },
    ...TILES.map((t) => ({ ...t, highlight: false, lowerIsBetter: 'lowerIsBetter' in t ? t.lowerIsBetter : false })),
  ]

  return (
    <div className="stagger grid grid-cols-2 lg:grid-cols-5 gap-3">
      {tiles.map((tile, i) => {
        const value = sum(totals, [...tile.keys])
        let delta: string | undefined
        let hint: 'up' | 'down' | 'flat' | undefined
        let good: boolean | undefined
        if (previous) {
          const prev = sum(previous, [...tile.keys])
          const pct = percentChange(value, prev)
          if (pct === null) {
            delta = `New ${COMPARE_LABEL[range]}`
            hint = 'up'
            good = !tile.lowerIsBetter
          } else if (pct === 0) {
            delta = `Same as ${COMPARE_LABEL[range].replace('vs ', '')}`
            hint = 'flat'
          } else {
            delta = `${Math.abs(pct)}% ${COMPARE_LABEL[range]}`
            hint = pct > 0 ? 'up' : 'down'
            good = tile.lowerIsBetter ? pct < 0 : pct > 0
          }
        }
        const Icon = tile.icon
        return (
          <StatCard
            key={tile.label}
            label={tile.label}
            value={<CountUp value={value} />}
            delta={delta}
            hint={hint}
            deltaGood={good}
            icon={<Icon className="h-3.5 w-3.5" />}
            highlight={tile.highlight}
            sub={
              tile.label === 'Videos edited' && videoSplit && videoSplit.short + videoSplit.long > 0
                ? `${videoSplit.short} short · ${videoSplit.long} long`
                : undefined
            }
            className={i === 0 ? 'col-span-2 lg:col-span-1' : ''}
          />
        )
      })}
    </div>
  )
}

export interface CustomRange {
  from: string
  to: string
}

/**
 * Today / This week / This month / Custom. Choosing Custom reveals From and
 * To date fields; the range only applies once both are set and From <= To.
 */
export function RangeSwitcher({
  value,
  onChange,
  custom,
  onCustomChange,
}: {
  value: RangeKey
  onChange: (v: RangeKey) => void
  custom?: CustomRange
  onCustomChange?: (r: CustomRange) => void
}) {
  const today = format(new Date(), 'yyyy-MM-dd')
  return (
    <div className="flex flex-wrap items-center gap-2 justify-end">
      {value === 'custom' && custom && onCustomChange && (
        <div className="flex items-center gap-1.5 rounded-[10px] bg-white border border-ink-200 px-2 py-1 shadow-card">
          <CalendarDays className="h-3.5 w-3.5 text-ink-400" />
          <input
            type="date"
            aria-label="From date"
            value={custom.from}
            max={custom.to || today}
            onChange={(e) => e.target.value && onCustomChange({ ...custom, from: e.target.value })}
            className="bg-transparent text-[13px] font-medium text-ink-800 outline-none w-[124px]"
          />
          <span className="text-ink-300">→</span>
          <input
            type="date"
            aria-label="To date"
            value={custom.to}
            min={custom.from}
            max={today}
            onChange={(e) => e.target.value && onCustomChange({ ...custom, to: e.target.value })}
            className="bg-transparent text-[13px] font-medium text-ink-800 outline-none w-[124px]"
          />
        </div>
      )}
      <Segmented
        ariaLabel="Date range"
        value={value}
        onChange={onChange}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'week', label: 'This week' },
          { value: 'month', label: 'This month' },
          { value: 'custom', label: 'Custom' },
        ]}
      />
    </div>
  )
}
