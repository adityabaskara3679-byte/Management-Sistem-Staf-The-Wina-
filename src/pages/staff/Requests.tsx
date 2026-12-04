import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import { REQUEST_STATUS } from '../../services/missions'
import { useRealtimeRefresh } from '../../hooks/useRealtimeRefresh'
import type { CleaningRequestRow } from '../../types'

const color: Record<string, string> = { pending: 'bg-sky-100 text-sky-800', approved: 'bg-emerald-100 text-emerald-800', rejected: 'bg-red-100 text-red-800', cancelled: 'bg-slate-200 text-slate-600', completed: 'bg-emerald-200 text-emerald-900' }
const dt = (s: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-')

export default function StaffRequests() {
  const { session } = useAuth()
  const uid = session?.user.id ?? ''
  const [rows, setRows] = useState<CleaningRequestRow[]>([])
  const [rooms, setRooms] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!uid) return
    const [r, rm] = await Promise.all([
      supabase.from('cleaning_requests').select('*').eq('requested_by', uid).order('requested_at', { ascending: false }).limit(100),
      supabase.from('rooms').select('id,name'),
    ])
    setError(r.error?.message ?? '')
    setRows((r.data as CleaningRequestRow[]) ?? [])
    setRooms(Object.fromEntries((rm.data ?? []).map((x: { id: string; name: string }) => [x.id, x.name])))
  }, [uid])
  useEffect(() => { load() }, [load])
  useRealtimeRefresh('cleaning_requests', load, uid ? `requested_by=eq.${uid}` : undefined)

  const cancel = async (id: string) => {
    if (!window.confirm('Batalkan pengajuan ini?')) return
    const { error } = await supabase.rpc('cancel_cleaning_request', { p_id: id })
    setMsg(error ? error.message : 'Pengajuan dibatalkan.'); load()
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Pengajuan Pembersihan Saya</h1>
      <p className="text-sm text-slate-500">Ajukan dari menu Monitoring: ketuk kamar, lalu "Ajukan Pembersihan".</p>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat data: {error}. Jika berisi "permission denied", jalankan migrasi 008_table_grants.sql di Supabase.</p>}
      {rows.length === 0 && <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">Belum ada pengajuan.</p>}
      {rows.map(r => (
        <div key={r.id} className="space-y-1 rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2"><b>{rooms[r.room_id] ?? 'Kamar'}</b><span className={`rounded-full px-2 py-0.5 text-xs ${color[r.status]}`}>{REQUEST_STATUS[r.status]}</span></div>
          <div className="text-xs text-slate-500">Diajukan {dt(r.requested_at)} WITA{r.decided_at ? ` · diproses ${dt(r.decided_at)}` : ''}{r.completed_at ? ` · selesai ${dt(r.completed_at)}` : ''}</div>
          {r.note && <div className="text-sm">{r.note}</div>}
          {r.owner_note && <div className={`rounded-lg p-2 text-sm ${r.status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-emerald-50'}`}>Catatan Owner: {r.owner_note}</div>}
          <div className="flex gap-2 pt-1">
            {r.status === 'pending' && <button onClick={() => cancel(r.id)} className="rounded-lg border px-3 py-1.5 text-sm">Batalkan</button>}
            {(r.status === 'approved' || r.status === 'completed') && r.mission_id && <Link to={`/staff/missions/${r.mission_id}`} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white">{r.status === 'approved' ? 'Mulai pembersihan' : 'Lihat misi'}</Link>}
          </div>
        </div>
      ))}
    </div>
  )
}
