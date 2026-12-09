import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import {
  DEFAULT_STATUSES,
  type BoardSettings,
  type StatusOption,
  type StudioBoard,
  type StudioField,
  type StudioItem,
  type TeamMember,
} from '../lib/studio'

// The generated Database type doesn't know the Content Studio tables yet.
const db = supabase as unknown as SupabaseClient

function isMissingTable(err: { message?: string; code?: string } | null) {
  if (!err) return false
  return err.code === '42P01' || err.code === 'PGRST205' || /does not exist|could not find the table|schema cache/i.test(err.message ?? '')
}

let teamCache: TeamMember[] | null = null

/** Everyone on the team (name + id), for "Assigned to" and Person fields. */
export function useTeam() {
  const [team, setTeam] = useState<TeamMember[]>(teamCache ?? [])
  useEffect(() => {
    if (teamCache) return
    db.rpc('list_team_members').then(({ data }) => {
      teamCache = (data as TeamMember[]) ?? []
      setTeam(teamCache)
    })
  }, [])
  return team
}

/**
 * One client's content board: its fields, items and status list, kept
 * live so several people can edit at once. Every signed-in member can
 * change anything (enforced by RLS in migration 012).
 */
export function useStudio(clientId: string | null) {
  const { profile } = useAuth()
  const me = profile?.id ?? null
  const [board, setBoard] = useState<StudioBoard | null>(null)
  const [fields, setFields] = useState<StudioField[]>([])
  const [items, setItems] = useState<StudioItem[]>([])
  const [loading, setLoading] = useState(true)
  const [needsMigration, setNeedsMigration] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const boardRef = useRef<StudioBoard | null>(null)
  boardRef.current = board

  const load = useCallback(async () => {
    if (!clientId) return
    setLoading(true)
    setError(null)
    // Make sure the board exists (first visit creates it with default statuses).
    const ins = await db.from('content_boards').upsert({ client_id: clientId }, { onConflict: 'client_id', ignoreDuplicates: true })
    if (isMissingTable(ins.error)) {
      setNeedsMigration(true)
      setLoading(false)
      return
    }
    const [b, f, i] = await Promise.all([
      db.from('content_boards').select('*').eq('client_id', clientId).maybeSingle(),
      db.from('content_fields').select('*').eq('client_id', clientId).order('position'),
      db
        .from('content_items')
        .select('*')
        .eq('client_id', clientId)
        .order('post_date', { ascending: true, nullsFirst: false })
        .order('position'),
    ])
    if (b.error || f.error || i.error) {
      const e = b.error || f.error || i.error
      if (isMissingTable(e)) setNeedsMigration(true)
      else setError(e?.message ?? 'Could not load the board.')
      setLoading(false)
      return
    }
    const raw = b.data as StudioBoard | null
    setBoard({
      client_id: clientId,
      statuses: raw?.statuses?.length ? raw.statuses : DEFAULT_STATUSES,
      settings: raw?.settings ?? {},
    })
    setFields((f.data as StudioField[]) ?? [])
    setItems((i.data as StudioItem[]) ?? [])
    setNeedsMigration(false)
    setLoading(false)
  }, [clientId])

  useEffect(() => {
    setBoard(null)
    setFields([])
    setItems([])
    load()
  }, [load])

  // ---------- Live updates from teammates ----------
  useEffect(() => {
    if (!clientId || needsMigration) return
    const filter = `client_id=eq.${clientId}`
    const channel = db
      .channel(`studio:${clientId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'content_items', filter }, (p) => {
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id?: string }).id
          setItems((prev) => prev.filter((x) => x.id !== id))
          return
        }
        const row = p.new as StudioItem
        setItems((prev) => (prev.some((x) => x.id === row.id) ? prev.map((x) => (x.id === row.id ? row : x)) : [...prev, row]))
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'content_fields', filter }, (p) => {
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id?: string }).id
          setFields((prev) => prev.filter((x) => x.id !== id))
          return
        }
        const row = p.new as StudioField
        setFields((prev) =>
          (prev.some((x) => x.id === row.id) ? prev.map((x) => (x.id === row.id ? row : x)) : [...prev, row]).sort(
            (a, b) => a.position - b.position
          )
        )
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'content_boards', filter }, (p) => {
        const row = p.new as StudioBoard
        setBoard({ client_id: row.client_id, statuses: row.statuses?.length ? row.statuses : DEFAULT_STATUSES, settings: row.settings ?? {} })
      })
      .subscribe()
    return () => {
      db.removeChannel(channel)
    }
  }, [clientId, needsMigration])

  // ---------- Items ----------
  const createItem = useCallback(
    async (patch: Partial<StudioItem> = {}) => {
      if (!clientId) return null
      const maxPos = items.reduce((m, x) => Math.max(m, x.position), 0)
      const firstStatus = boardRef.current?.statuses[0]?.id ?? 'idea'
      const row = {
        client_id: clientId,
        title: '',
        status: firstStatus,
        position: maxPos + 1000,
        created_by: me,
        updated_by: me,
        ...patch,
      }
      const { data, error: err } = await db.from('content_items').insert(row).select().single()
      if (err) {
        setError(err.message)
        return null
      }
      const item = data as StudioItem
      setItems((prev) => (prev.some((x) => x.id === item.id) ? prev : [...prev, item]))
      return item
    },
    [clientId, items, me]
  )

  const updateItem = useCallback(
    async (id: string, patch: Partial<StudioItem>) => {
      const current = items.find((x) => x.id === id)
      const full: Partial<StudioItem> = { ...patch, updated_by: me }
      // Track when work is finished, so the Daily Log can offer it.
      if (patch.status !== undefined && current && patch.status !== current.status) {
        const done = boardRef.current?.statuses.find((s) => s.id === patch.status)?.done
        const wasDone = boardRef.current?.statuses.find((s) => s.id === current.status)?.done
        if (done && !wasDone) {
          full.completed_at = new Date().toISOString()
          full.completed_by = current.assignee_id ?? me
        } else if (!done && wasDone) {
          full.completed_at = null
          full.completed_by = null
        }
      }
      setItems((prev) => prev.map((x) => (x.id === id ? { ...x, ...full } : x)))
      const { error: err } = await db.from('content_items').update(full).eq('id', id)
      if (err) {
        setError(err.message)
        if (current) setItems((prev) => prev.map((x) => (x.id === id ? current : x)))
      }
    },
    [items, me]
  )

  const setValue = useCallback(
    (id: string, fieldId: string, value: unknown) => {
      const current = items.find((x) => x.id === id)
      if (!current) return
      const values = { ...(current.values ?? {}) }
      if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete values[fieldId]
      else values[fieldId] = value
      return updateItem(id, { values })
    },
    [items, updateItem]
  )

  const deleteItems = useCallback(async (ids: string[]) => {
    const removed = new Set(ids)
    let backup: StudioItem[] = []
    setItems((prev) => {
      backup = prev
      return prev.filter((x) => !removed.has(x.id))
    })
    const { error: err } = await db.from('content_items').delete().in('id', ids)
    if (err) {
      setError(err.message)
      setItems(backup)
    }
  }, [])

  const duplicateItem = useCallback(
    async (id: string) => {
      const src = items.find((x) => x.id === id)
      if (!src) return null
      return createItem({
        title: src.title ? `${src.title} (copy)` : '',
        post_date: src.post_date,
        status: boardRef.current?.statuses[0]?.id ?? src.status,
        assignee_id: src.assignee_id,
        platform: src.platform,
        content_type: src.content_type,
        video_format: src.video_format,
        values: src.values,
      })
    },
    [items, createItem]
  )

  /** Insert many rows at once (Google Sheet import). */
  const importItems = useCallback(
    async (rows: Partial<StudioItem>[]) => {
      if (!clientId) return { inserted: 0, error: 'No client selected.' }
      let pos = items.reduce((m, x) => Math.max(m, x.position), 0)
      const payload = rows.map((r) => ({
        client_id: clientId,
        title: '',
        status: boardRef.current?.statuses[0]?.id ?? 'idea',
        created_by: me,
        updated_by: me,
        ...r,
        position: (pos += 1000),
      }))
      let inserted = 0
      for (let i = 0; i < payload.length; i += 200) {
        const { data, error: err } = await db.from('content_items').insert(payload.slice(i, i + 200)).select()
        if (err) return { inserted, error: err.message }
        inserted += data?.length ?? 0
        setItems((prev) => {
          const have = new Set(prev.map((x) => x.id))
          return [...prev, ...((data as StudioItem[]) ?? []).filter((x) => !have.has(x.id))]
        })
      }
      return { inserted, error: null }
    },
    [clientId, items, me]
  )

  // ---------- Fields ----------
  const addField = useCallback(
    async (f: Pick<StudioField, 'name' | 'type'> & Partial<StudioField>) => {
      if (!clientId) return null
      const maxPos = fields.reduce((m, x) => Math.max(m, x.position), 0)
      const { data, error: err } = await db
        .from('content_fields')
        .insert({ client_id: clientId, options: [], position: maxPos + 1000, created_by: me, ...f })
        .select()
        .single()
      if (err) {
        setError(err.message)
        return null
      }
      const field = data as StudioField
      setFields((prev) => (prev.some((x) => x.id === field.id) ? prev : [...prev, field]))
      return field
    },
    [clientId, fields, me]
  )

  /** Several fields in one go (import). Returns them in the same order. */
  const addFields = useCallback(
    async (list: (Pick<StudioField, 'name' | 'type'> & Partial<StudioField>)[]) => {
      if (!clientId || list.length === 0) return []
      let pos = fields.reduce((m, x) => Math.max(m, x.position), 0)
      const { data, error: err } = await db
        .from('content_fields')
        .insert(list.map((f) => ({ client_id: clientId, options: [], created_by: me, ...f, position: (pos += 1000) })))
        .select()
      if (err) {
        setError(err.message)
        return []
      }
      const created = (data as StudioField[]) ?? []
      setFields((prev) => {
        const have = new Set(prev.map((x) => x.id))
        return [...prev, ...created.filter((x) => !have.has(x.id))].sort((a, b) => a.position - b.position)
      })
      return created.sort((a, b) => a.position - b.position)
    },
    [clientId, fields, me]
  )

  const updateField = useCallback(
    async (id: string, patch: Partial<StudioField>) => {
      const current = fields.find((x) => x.id === id)
      setFields((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)).sort((a, b) => a.position - b.position))
      const { error: err } = await db.from('content_fields').update(patch).eq('id', id)
      if (err) {
        setError(err.message)
        if (current) setFields((prev) => prev.map((x) => (x.id === id ? current : x)))
      }
    },
    [fields]
  )

  const deleteField = useCallback(async (id: string) => {
    setFields((prev) => prev.filter((x) => x.id !== id))
    setItems((prev) =>
      prev.map((x) => {
        if (!(id in (x.values ?? {}))) return x
        const values = { ...x.values }
        delete values[id]
        return { ...x, values }
      })
    )
    const { error: err } = await db.from('content_fields').delete().eq('id', id)
    if (err) setError(err.message)
  }, [])

  // ---------- Board (statuses, core field labels) ----------
  const saveBoard = useCallback(
    async (patch: { statuses?: StatusOption[]; settings?: BoardSettings }) => {
      if (!clientId || !boardRef.current) return
      const prev = boardRef.current
      const next = { ...prev, ...patch }
      setBoard(next)
      const { error: err } = await db
        .from('content_boards')
        .update({ ...patch, updated_by: me })
        .eq('client_id', clientId)
      if (err) {
        setError(err.message)
        setBoard(prev)
      }
    },
    [clientId, me]
  )

  return {
    board,
    fields,
    items,
    loading,
    error,
    clearError: () => setError(null),
    needsMigration,
    reload: load,
    createItem,
    updateItem,
    setValue,
    deleteItems,
    duplicateItem,
    importItems,
    addField,
    addFields,
    updateField,
    deleteField,
    saveBoard,
  }
}

export type Studio = ReturnType<typeof useStudio>
