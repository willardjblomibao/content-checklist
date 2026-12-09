import {
  CONTENT_TYPES,
  VIDEO_FORMATS,
  coreHidden,
  coreLabel,
  displayValue,
  statusOf,
  type CoreKey,
  type FieldType,
  type StudioBoard,
  type StudioField,
  type StudioItem,
  type TeamMember,
} from '../../lib/studio'

export type ColumnType = FieldType | 'title' | 'status' | 'platform' | 'content_type' | 'video_format'

/** One column of the board, either a core field or a custom one. */
export interface Column {
  key: string
  label: string
  type: ColumnType
  core: CoreKey | null
  field: StudioField | null
  width: number
}

const CORE_ORDER: CoreKey[] = ['title', 'post_date', 'status', 'assignee_id', 'platform', 'content_type', 'video_format']

const CORE_TYPE: Record<CoreKey, ColumnType> = {
  title: 'title',
  post_date: 'date',
  status: 'status',
  assignee_id: 'person',
  platform: 'platform',
  content_type: 'content_type',
  video_format: 'video_format',
}

const WIDTH: Record<ColumnType, number> = {
  title: 260,
  status: 150,
  date: 140,
  person: 160,
  platform: 140,
  content_type: 130,
  video_format: 130,
  text: 180,
  long_text: 260,
  number: 110,
  select: 150,
  multi_select: 200,
  checkbox: 100,
  url: 200,
}

export function buildColumns(board: StudioBoard | null, fields: StudioField[], { includeHidden = false } = {}): Column[] {
  const core: Column[] = CORE_ORDER.filter((k) => includeHidden || !coreHidden(board, k)).map((k) => ({
    key: k,
    label: coreLabel(board, k),
    type: CORE_TYPE[k],
    core: k,
    field: null,
    width: WIDTH[CORE_TYPE[k]],
  }))
  const custom: Column[] = fields
    .filter((f) => includeHidden || !f.hidden)
    .map((f) => ({ key: f.id, label: f.name, type: f.type, core: null, field: f, width: f.width ?? WIDTH[f.type] }))
  return [...core, ...custom]
}

export function getCell(item: StudioItem, col: Column): unknown {
  if (col.core) return item[col.core]
  return item.values?.[col.key]
}

/** Plain text for search, sorting and export. */
export function cellText(item: StudioItem, col: Column, board: StudioBoard | null, team: TeamMember[]): string {
  const v = getCell(item, col)
  if (v === null || v === undefined || v === '') return ''
  switch (col.type) {
    case 'status':
      return statusOf(board, String(v)).label
    case 'content_type':
      return CONTENT_TYPES.find((t) => t.value === v)?.label ?? String(v)
    case 'video_format':
      return VIDEO_FORMATS.find((t) => t.value === v)?.label ?? String(v)
    case 'person':
      return team.find((m) => m.id === v)?.full_name ?? ''
    case 'title':
    case 'platform':
      return String(v)
    default:
      return col.field ? displayValue(col.field, v, team) : String(v)
  }
}
