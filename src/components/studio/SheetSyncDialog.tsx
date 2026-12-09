import { useEffect, useMemo, useState } from 'react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { Check, Copy, Loader2, RefreshCw, Unplug } from 'lucide-react'
import { Dialog } from '../ui/dialog'
import { Button, Field, Input } from '../ui/primitives'
import type { StudioBoard, StudioField, TeamMember } from '../../lib/studio'
import { autoTargets, planImport, type Target } from '../../lib/sheetImport'
import { appsScript, readSnapshot } from '../../lib/sheetSync'
import type { useSheetSync } from '../../hooks/useSheetSync'
import type { Studio } from '../../hooks/useStudio'
import { MappingTable } from './SheetMapping'

type Sync = ReturnType<typeof useSheetSync>

function ago(iso: string | null) {
  return iso ? formatDistanceToNow(parseISO(iso), { addSuffix: true }) : 'never'
}

/** Connect a client's board to its Google Sheet, match columns, see sync status. */
export function SheetSyncDialog({
  open,
  onClose,
  sync,
  studio,
  team,
  clientName,
}: {
  open: boolean
  onClose: () => void
  sync: Sync
  studio: Studio
  team: TeamMember[]
  clientName: string
}) {
  const { link } = sync
  const board: StudioBoard | null = studio.board
  const fields: StudioField[] = studio.fields
  const [tab, setTab] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [showScript, setShowScript] = useState(false)
  const [mapping, setMapping] = useState(false)
  const [targets, setTargets] = useState<Target[]>([])
  const [confirmOff, setConfirmOff] = useState(false)

  const snap = useMemo(() => readSnapshot(link?.snapshot ?? null), [link?.snapshot])
  const needsMapping = !!link?.snapshot && !link.mapping
  const editing = mapping || needsMapping

  // Start the column matching from what's saved, else a fresh guess.
  useEffect(() => {
    if (!editing || !snap.header.length) return
    const guess = autoTargets([snap.header, ...snap.body], snap.bodyLinks ? [snap.header.map(() => ''), ...snap.bodyLinks] : null, board, fields)
    const saved = link?.mapping?.targets ?? {}
    setTargets(snap.keys.map((k, i) => saved[k] ?? guess[i]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, snap])

  useEffect(() => {
    if (!open) {
      setErr(null)
      setMapping(false)
      setShowScript(false)
      setConfirmOff(false)
    }
  }, [open])

  const script = link
    ? appsScript({
        url: import.meta.env.VITE_SUPABASE_URL as string,
        key: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
        token: link.token,
        tab: link.tab ?? '',
      })
    : ''

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(script)
    } catch {
      const ta = document.getElementById('sheet-script') as HTMLTextAreaElement | null
      ta?.select()
      document.execCommand('copy')
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const connect = async () => {
    setBusy(true)
    setErr(null)
    try {
      await sync.connect(tab)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const saveMatching = async () => {
    if (!board) return
    if (!targets.includes('core:title')) {
      setErr('Choose which sheet column is the Title.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      // Create the new columns first, then save the matching with their ids.
      const plan = planImport({ header: snap.header, body: snap.body, bodyLinks: snap.bodyLinks, targets, board, fields, team })
      const created = await studio.addFields(plan.newFields.map((f) => ({ name: f.name.slice(0, 60), type: f.type, options: f.options })))
      if (plan.newFields.length && created.length !== plan.newFields.length) throw new Error('Couldn’t create the new columns.')
      const byCol = new Map(plan.newFields.map((f, i) => [f.col, `field:${created[i].id}`]))
      const out: Record<string, Target> = {}
      snap.keys.forEach((k, i) => {
        out[k] = byCol.get(i) ?? targets[i]
      })
      await sync.saveMapping(out)
      setMapping(false)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  let body: JSX.Element
  let footer: JSX.Element | undefined

  if (!sync.available) {
    body = (
      <p className="text-sm text-ink-600">
        One database update is needed first: run <code className="rounded bg-ink-100 px-1.5 py-0.5 text-xs">supabase/migrations/013_studio_sheet_sync.sql</code>{' '}
        in the Supabase SQL Editor, then reload this page.
      </p>
    )
  } else if (!link) {
    body = (
      <div className="space-y-4">
        <p className="text-sm text-ink-600">
          Keep <b>{clientName || 'this client'}</b>’s board in step with their Google Sheet. Whenever someone edits the sheet, this board updates by
          itself, including the link behind each title.
        </p>
        <ul className="space-y-1.5 text-sm text-ink-600">
          <li>• The sheet stays the main copy for the columns you match. Edit those in the sheet.</li>
          <li>• Items and columns you add here (not from the sheet) are left alone.</li>
          <li>• Works with private sheets. Nothing to share publicly.</li>
        </ul>
        <Field label="Tab name (optional)" hint="Leave empty to use the first tab of the sheet.">
          <Input value={tab} onChange={(e) => setTab(e.target.value)} placeholder="e.g. December plan" />
        </Field>
      </div>
    )
    footer = (
      <>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={connect} loading={busy}>
          Connect a Google Sheet
        </Button>
      </>
    )
  } else if (editing && snap.header.length) {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-ink-600">
          The sheet has <b>{snap.body.length}</b> rows. Choose where each column goes. This is saved, so future changes in the sheet go to the
          same places.
        </p>
        <MappingTable
          header={snap.header}
          body={snap.body}
          bodyLinks={snap.bodyLinks}
          targets={targets}
          onChange={(i, v) => setTargets((t) => t.map((x, j) => (j === i ? v : x)))}
          board={board}
          fields={fields}
          skipLabel="Don’t sync"
        />
      </div>
    )
    footer = (
      <>
        {mapping && (
          <Button variant="ghost" className="mr-auto" onClick={() => setMapping(false)}>
            Back
          </Button>
        )}
        <Button onClick={saveMatching} loading={busy}>
          Save and sync
        </Button>
      </>
    )
  } else if (!link.snapshot || showScript) {
    body = (
      <div className="space-y-4">
        <ol className="space-y-2 text-sm text-ink-700">
          <li>
            <b>1.</b> Open {clientName ? <b>{clientName}</b> : 'the client'}’s Google Sheet, then <b>Extensions → Apps Script</b>.
          </li>
          <li>
            <b>2.</b> Delete what’s there, paste the code below, and press <b>Save</b> (💾).
          </li>
          <li>
            <b>3.</b> In the menu next to <b>Run</b>, pick <b>setup</b> and press <b>Run</b>. Allow access when Google asks. If it says “Google
            hasn’t verified this app”, click <b>Advanced → Go to … (unsafe)</b>. It’s your own script.
          </li>
          <li>
            <b>4.</b> Come back here. The sheet’s columns show up in a few seconds.
          </li>
        </ol>
        <div className="relative">
          <textarea
            id="sheet-script"
            readOnly
            value={script}
            rows={8}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full resize-none rounded-xl border border-ink-200 bg-ink-50 p-3 font-mono text-[11px] leading-relaxed text-ink-700"
          />
          <Button size="sm" className="absolute right-2 top-2" onClick={copy}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy code'}
          </Button>
        </div>
        <p className="text-xs text-ink-500">Keep this code private: it can update this board.</p>
        {!link.snapshot && (
          <p className="flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
            <Loader2 className="h-4 w-4 animate-spin" /> Waiting for the sheet…
          </p>
        )}
      </div>
    )
    footer = (
      <>
        <Button variant="ghost" className="mr-auto text-clay-600 hover:bg-clay-50" onClick={() => sync.disconnect()}>
          Cancel connection
        </Button>
        {showScript ? (
          <Button variant="secondary" onClick={() => setShowScript(false)}>
            Back
          </Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )}
      </>
    )
  } else {
    const r = sync.lastResult
    body = (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-pine-200 bg-pine-50 px-4 py-3">
          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-pine-500" />
          <div className="text-sm text-pine-900">
            <p className="font-semibold">Connected{link.tab || link.snapshot?.tab ? ` to “${link.snapshot?.tab ?? link.tab}”` : ''}</p>
            <p className="text-pine-800">Last change from the sheet {ago(link.pushed_at)}.</p>
            {r && !r.problem && (
              <p className="text-pine-800">
                Last update: {r.added} added, {r.changed} changed, {r.removed} removed.
              </p>
            )}
          </div>
        </div>
        {r?.problem && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{r.problem}</p>}
        {snap.keys.some((k) => !(k in (link.mapping?.targets ?? {}))) && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            New sheet column{snap.keys.filter((k) => !(k in (link.mapping?.targets ?? {}))).length === 1 ? '' : 's'}:{' '}
            <b>{snap.keys.filter((k) => !(k in (link.mapping?.targets ?? {}))).join(', ')}</b>. Use “Match columns” to bring{' '}
            {snap.keys.filter((k) => !(k in (link.mapping?.targets ?? {}))).length === 1 ? 'it' : 'them'} in.
          </p>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button variant="secondary" onClick={() => sync.syncNow()} loading={sync.syncing}>
            <RefreshCw className="h-4 w-4" /> Sync now
          </Button>
          <Button variant="secondary" onClick={() => setMapping(true)}>
            Match columns
          </Button>
          <Button variant="secondary" onClick={() => setShowScript(true)}>
            Show the code again
          </Button>
        </div>
        {confirmOff ? (
          <div className="rounded-xl border border-clay-200 bg-clay-50 p-3 text-sm text-clay-700">
            <p>Stop syncing? The items stay on the board; the sheet just won’t update them anymore. Also delete the script in the sheet.</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="danger" onClick={() => sync.disconnect()}>
                Stop syncing
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmOff(false)}>
                Keep it
              </Button>
            </div>
          </div>
        ) : (
          <button onClick={() => setConfirmOff(true)} className="inline-flex items-center gap-1.5 text-sm font-medium text-clay-600 hover:underline">
            <Unplug className="h-4 w-4" /> Stop syncing this sheet
          </button>
        )}
      </div>
    )
    footer = (
      <Button variant="secondary" onClick={onClose}>
        Done
      </Button>
    )
  }

  return (
    <Dialog open={open} onClose={onClose} title="Google Sheet sync" width={editing ? 'max-w-3xl' : 'max-w-xl'} footer={footer}>
      {body}
      {err && <p className="mt-3 rounded-lg bg-clay-50 px-3 py-2 text-sm text-clay-600">{err}</p>}
    </Dialog>
  )
}
