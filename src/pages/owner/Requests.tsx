import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { REQUEST_STATUS, signedUrls } from '../../services/missions'
import { useRealtimeRefresh } from '../../hooks/useRealtimeRefresh'
import type { CleaningRequestRow } from '../../types'

const dt = (s: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-')

function PendingCard({ r, who, room, unit, photo, onDone }: { r: CleaningRequestRow; who: string; room: string; unit: string; photo?: string; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const decide = async (approve: boolean) => {
    if (busy) return
    if (!approve && !note.trim()) return setMsg('Isi alasan penolakan terlebih dahulu.')
    if (!window.confirm(approve ? `Setujui pembersihan ${room}?` : `Tolak pengajuan ${room}?`)) return
    setBusy(true)
    const { error } = await supabase.rpc('decide_cleaning_request', { p_id: r.id, p_approve: approve, p_note: note || null })
    setBusy(false)
    if (error) setMsg(error.message); else onDone()
  }
  return (
    <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
      <div><div className="font-medium">{room} <span className="text-slate-500">· {unit}</span></div><div className="text-xs text-slate-500">Diajukan {who} · {dt(r.requested_at)} WITA</div></div>
      {r.note && <p className="text-sm">{r.note}</p>}
      {photo && <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="" className="h-24 w-24 rounded-lg object-cover" /></a>}
      <input className="w-full rounded-lg border p-2 text-sm" placeholder="Catatan untuk staf (wajib jika menolak)" value={note} onChange={e => setNote(e.target.value)} />
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => decide(true)} className="flex-1 rounded-xl bg-emerald-600 p-2.5 text-sm font-medium text-white disabled:opacity-50">Setujui</button>
        <button disabled={busy} onClick={() => decide(false)} className="flex-1 rounded-xl border p-2.5 text-sm text-red-600 disabled:opacity-50">Tolak</button>
      </div>
    </div>
  )
}

export default function OwnerRequests() {
  const [tab, setTab] = useState<'pending' | 'history'>('pending')
  const [rows, setRows] = useState<CleaningRequestRow[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [rooms, setRooms] = useState<Record<string, string>>({})
  const [units, setUnits] = useState<Record<string, string>>({})
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [r, p, rm, u] = await Promise.all([
      supabase.from('cleaning_requests').select('*').order('requested_at', { ascending: false }).limit(300),
      supabase.from('profiles').select('id,full_name'), supabase.from('rooms').select('id,name'), supabase.from('units').select('id,name'),
    ])
    setError(r.error?.message ?? '')
    const list = (r.data as CleaningRequestRow[]) ?? []
    setRows(list)
    const map = (d: unknown, k: string) => Object.fromEntries(((d ?? []) as Record<string, string>[]).map(x => [x.id, x[k]]))
    setNames(map(p.data, 'full_name')); setRooms(map(rm.data, 'name')); setUnits(map(u.data, 'name'))
    setPhotos(await signedUrls(list.map(x => x.photo_path).filter(Boolean) as string[], 'report-photos'))
  }, [])
  useEffect(() => { load() }, [load])
  useRealtimeRefresh('cleaning_requests', load)

  const pending = rows.filter(r => r.status === 'pending')
  const tabBtn = (k: 'pending' | 'history', t: string) => <button onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-sm ${tab === k ? 'bg-emerald-600 text-white' : 'border bg-white'}`}>{t}</button>

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Pengajuan Pembersihan</h1>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat data: {error}. Jika berisi "permission denied", jalankan migrasi 008_table_grants.sql di Supabase.</p>}
      <div className="flex gap-2">{tabBtn('pending', `Menunggu (${pending.length})`)}{tabBtn('history', `Riwayat (${rows.length})`)}</div>
      {tab === 'pending' && (
        <>
          {pending.length === 0 && <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">Tidak ada pengajuan yang menunggu.</p>}
          {pending.map(r => <PendingCard key={r.id} r={r} who={names[r.requested_by] ?? 'Staf'} room={rooms[r.room_id] ?? '-'} unit={units[r.unit_id] ?? ''} photo={r.photo_path ? photos[r.photo_path] : undefined} onDone={load} />)}
        </>
      )}
      {tab === 'history' && (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-slate-500"><tr>{['Diajukan', 'Staf', 'Unit', 'Kamar', 'Status', 'Dikonfirmasi', 'Catatan Owner', 'Selesai dibersihkan', ''].map(h => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y">
              {rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={9}>Belum ada pengajuan.</td></tr>}
              {rows.map(r => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap p-3">{dt(r.requested_at)}</td><td className="p-3">{names[r.requested_by] ?? '-'}</td>
                  <td className="p-3">{units[r.unit_id] ?? '-'}</td><td className="p-3">{rooms[r.room_id] ?? '-'}</td>
                  <td className="p-3">{REQUEST_STATUS[r.status]}</td><td className="whitespace-nowrap p-3">{dt(r.decided_at)}</td>
                  <td className="p-3">{r.owner_note ?? ''}</td><td className="whitespace-nowrap p-3">{dt(r.completed_at)}</td>
                  <td className="p-3">{r.mission_id && <Link className="text-emerald-700" to={`/owner/missions/${r.mission_id}`}>Misi</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
