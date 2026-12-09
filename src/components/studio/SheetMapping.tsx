import { CORE_DEFAULT_LABEL, FIELD_TYPES, coreLabel, type StudioBoard, type StudioField } from '../../lib/studio'
import { CORE_KEYS, type Grid, type Target } from '../../lib/sheetImport'
import { cn } from '../../lib/utils'
import { Select } from '../ui/primitives'

/** "Sheet column → goes to" table, shared by Import sheet and Google Sheet sync. */
export function MappingTable({
  header,
  body,
  bodyLinks,
  targets,
  onChange,
  board,
  fields,
  allowNew = true,
  skipLabel = 'Don’t import',
}: {
  header: string[]
  body: Grid
  bodyLinks: Grid | null
  targets: Target[]
  onChange: (col: number, target: Target) => void
  board: StudioBoard | null
  fields: StudioField[]
  allowNew?: boolean
  skipLabel?: string
}) {
  const linkCount = (col: number) => (bodyLinks ? bodyLinks.filter((r) => r[col]).length : 0)
  const options = (
    <>
      <option value="skip">{skipLabel}</option>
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
      {allowNew && (
        <optgroup label="Add as a new column">
          {FIELD_TYPES.map((t) => (
            <option key={t.value} value={`new:${t.value}`}>
              New column · {t.label}
            </option>
          ))}
        </optgroup>
      )}
    </>
  )
  return (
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
                      <td className="max-w-[200px] px-3 py-2 text-ink-500" title={example}>
                        <span className="block truncate">{example}</span>
                        {linkCount(i) > 0 && (
                          <span className="text-[11px] font-medium text-sky-700">
                            🔗 {linkCount(i)} link{linkCount(i) === 1 ? '' : 's'}
                            {targets[i] === 'core:title' ? ' · opens from the title' : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        <Select
                          value={targets[i] ?? 'skip'}
                          onChange={(e) => onChange(i, e.target.value)}
                          className="h-9"
                        >
                          {options}
                        </Select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
  )
}
