import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import type { TeamMember } from '../lib/studio'
import { diffSheet, newSheetToken, type SheetLink } from '../lib/sheetSync'
import type { Target } from '../lib/sheetImport'
import type { Studio } from './useStudio'

const db = supabase as unknown as SupabaseClient

function isMissingTable(e: { code?: string; message?: string } | null) {
  return !!e && (e.code === '42P01' || e.code === 'PGRST205' || /content_sheet_links/.test(e.message ?? ''))
}

export interface SyncResult {
  added: number
  changed: number
  removed: number
  problem: string | null
}

/**
 * Keeps a client's board in step with its Google Sheet. The sheet's Apps
 * Script stores a snapshot (migration 013); whichever open browser claims a
 * new snapshot first applies it, and everyone else sees the result live.
 */
export function useSheetSync(clientId: string | null, studio: Studio, team: TeamMember[], onSynced?: (r: SyncResult) => void) {
  const { profile } = useAuth()
  const [link, setLink] = useState<SheetLink | null>(null)
  const [available, setAvailable] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [lastResult, setLastResult] = useState<SyncResult | null>(null)
  const attempted = useRef<string | null>(null)
  const onSyncedRef = useRef(onSynced)
  onSyncedRef.current = onSynced

  useEffect(() => {
    setLink(null)
    setLastResult(null)
    attempted.current = null
    if (!clientId) return
    let alive = true
    db.from('content_sheet_links')
      .select('*')
      .eq('client_id', clientId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return
        if (isMissingTable(error)) {
          setAvailable(false)
          return
        }
        setAvailable(true)
        setLink((data as SheetLink) ?? null)
      })
    const channel = db
      .channel(`sheet:${clientId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'content_sheet_links', filter: `client_id=eq.${clientId}` }, (p) => {
        if (p.eventType === 'DELETE') setLink(null)
        else setLink(p.new as SheetLink)
      })
      .subscribe()
    return () => {
      alive = false
      db.removeChannel(channel)
    }
  }, [clientId])

  const apply = useCallback(
    async (l: SheetLink, force = false): Promise<SyncResult | null> => {
      const { board, fields, items } = studio
      if (!board || !l.snapshot || !l.mapping || studio.loading) return null
      if (!force) {
        const { data } = await db.rpc('studio_sheet_claim', { p_client: l.client_id, p_pushed: l.pushed_at })
        if (data !== true) return null
      }
      setSyncing(true)
      try {
        const d = diffSheet({ link: l, board, fields, items, team })
        if (d.problem) {
          const r = { added: 0, changed: 0, removed: 0, problem: d.problem }
          setLastResult(r)
          return r
        }
        if (d.newStatuses.length) await studio.saveBoard({ statuses: [...board.statuses, ...d.newStatuses] })
        for (const g of d.grownFields) await studio.updateField(g.id, { options: g.options })
        if (d.inserts.length) await studio.importItems(d.inserts)
        for (let i = 0; i < d.updates.length; i += 8) {
          await Promise.all(d.updates.slice(i, i + 8).map((u) => studio.updateItem(u.id, u.patch)))
        }
        if (d.deletes.length) await studio.deleteItems(d.deletes)
        const r = { added: d.inserts.length, changed: d.updates.length, removed: d.deletes.length, problem: null }
        setLastResult(r)
        if (r.added || r.changed || r.removed) onSyncedRef.current?.(r)
        return r
      } finally {
        setSyncing(false)
      }
    },
    [studio, team]
  )

  // A new snapshot arrived from the sheet: apply it.
  useEffect(() => {
    if (!link?.pushed_at || !link.mapping || studio.loading || !studio.board) return
    if (link.applied_at === link.pushed_at || attempted.current === link.pushed_at) return
    attempted.current = link.pushed_at
    apply(link)
  }, [link, studio.loading, studio.board, apply])

  const connect = useCallback(
    async (tab: string) => {
      if (!clientId) return null
      const row = { client_id: clientId, token: newSheetToken(), tab: tab.trim() || null, created_by: profile?.id ?? null }
      const { data, error } = await db.from('content_sheet_links').upsert(row, { onConflict: 'client_id' }).select().single()
      if (error) throw new Error(error.message)
      setLink(data as SheetLink)
      return data as SheetLink
    },
    [clientId, profile?.id]
  )

  const disconnect = useCallback(async () => {
    if (!clientId) return
    await db.from('content_sheet_links').delete().eq('client_id', clientId)
    setLink(null)
  }, [clientId])

  /** Save where each sheet column goes, then update the board from the sheet. */
  const saveMapping = useCallback(
    async (targets: Record<string, Target>) => {
      if (!link) return null
      const mapping = { targets }
      const { error } = await db.from('content_sheet_links').update({ mapping }).eq('client_id', link.client_id)
      if (error) throw new Error(error.message)
      const next = { ...link, mapping }
      setLink(next)
      attempted.current = next.pushed_at
      return apply(next, true)
    },
    [link, apply]
  )

  const syncNow = useCallback(() => (link ? apply(link, true) : Promise.resolve(null)), [link, apply])

  return { link, available, syncing, lastResult, connect, disconnect, saveMapping, syncNow }
}
