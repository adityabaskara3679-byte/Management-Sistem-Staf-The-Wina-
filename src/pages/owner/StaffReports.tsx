import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { REPORT_STATUS, STATUS_LABEL, signedUrls } from '../../services/missions'
import { useRealtimeRefresh } from '../../hooks/useRealtimeRefresh'
import type { MissionReportRow } from '../../types'

interface MInfo { id: string; title: string; progress: number; status: string }

function Card({ r, mission, who, unit, photo, onSaved }: { r: MissionReportRow; mission?: MInfo; who: string; unit: string; photo?: string; onSaved: () => void }) {
  const [status, setStatus] = useState<string>(r.status)
  const [note, setNote] = useState(r.owner_note ?? '')
  const [msg, setMsg] = useState('')
  const save = async () => {
    const { error } = await supabase.rpc('update_report', { p_id: r.id, p_status: status, p_note: note || null })
    setMsg(error ? error.message : 'Tersimpan.'); if (!error) onSaved()
  }
  const dt = (s: string) => new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })
  return (
    <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div><div className="font-medium">{who}</div><div className="text-xs text-slate-500">{unit} · {dt(r.created_at)} WITA</div></div>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{REPORT_STATUS[r.status]}</span>
      </div>
      <div className="text-sm">Misi: {mission ? <Link className="text-emerald-700 underline" to={`/owner/missions/${mission.id}`}>{mission.title}</Link> : '-'}</div>
      <div className="text-sm"><b>{r.reason}</b>{r.details && <div className="text-slate-600">{r.details}</div>}</div>
      <div className="text-xs text-slate-500">Progres saat dilaporkan: {r.progress_snapshot}% ({STATUS_LABEL[r.mission_status_snapshot]}) · Terakhir: {mission ? `${mission.progress}% (${STATUS_LABEL[mission.status]})` : '-'}</div>
      {photo && <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="" className="h-24 w-24 rounded-lg object-cover" /></a>}
      <div className="space-y-2 rounded-xl border p-2">
        <div className="flex flex-wrap gap-2">
          <select className="rounded-lg border p-2 text-sm" value={status} onChange={e => setStatus(e.target.value)}>{Object.entries(REPORT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input className="min-w-0 flex-1 rounded-lg border p-2 text-sm" placeholder="Tindak lanjut / catatan untuk staf" value={note} onChange={e => setNote(e.target.value)} />
          <button onClick={save} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white">Simpan</button>
        </div>
        {msg && <p className="text-xs text-slate-600">{msg}</p>}
      </div>
    </div>
  )
}

export default function OwnerStaffReports() {
  const [rows, setRows] = useState<MissionReportRow[]>([])
  const [missions, setMissions] = useState<Record<string, MInfo>>({})
  const [names, setNames] = useState<Record<string, string>>({})
  const [units, setUnits] = useState<Record<string, string>>({})
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const r = await supabase.from('mission_reports').select('*').order('created_at', { ascending: false }).limit(200)
    setError(r.error?.message ?? '')
    const list = (r.data as MissionReportRow[]) ?? []
    setRows(list)
    const ids = Array.from(new Set(list.map(x => x.mission_id)))
    const [m, p, u] = await Promise.all([
      ids.length ? supabase.from('missions').select('id,title,progress,status').in('id', ids) : Promise.resolve({ data: [] }),
      supabase.from('profiles').select('id,full_name'), supabase.from('units').select('id,name'),
    ])
    setMissions(Object.fromEntries(((m.data ?? []) as MInfo[]).map(x => [x.id, x])))
    setNames(Object.fromEntries((p.data ?? []).map((x: { id: string; full_name: string }) => [x.id, x.full_name])))
    setUnits(Object.fromEntries((u.data ?? []).map((x: { id: string; name: string }) => [x.id, x.name])))
    setPhotos(await signedUrls(list.map(x => x.photo_path).filter(Boolean) as string[], 'report-photos'))
  }, [])
  useEffect(() => { load() }, [load])
  useRealtimeRefresh('mission_reports', load)

  const shown = rows.filter(r => !filter || r.status === filter)
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Laporan Staf</h1>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat data: {error}. Jika berisi "permission denied", jalankan migrasi 008_table_grants.sql di Supabase.</p>}
      <select className="rounded-lg border bg-white p-2 text-sm" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">Semua status ({rows.length})</option>{Object.entries(REPORT_STATUS).map(([k, v]) => <option key={k} value={k}>{v} ({rows.filter(r => r.status === k).length})</option>)}
      </select>
      {shown.length === 0 && <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">Belum ada laporan.</p>}
      {shown.map(r => <Card key={r.id + r.status + (r.owner_note ?? '')} r={r} mission={missions[r.mission_id]} who={names[r.reporter_id] ?? 'Staf'} unit={units[r.unit_id] ?? ''} photo={r.photo_path ? photos[r.photo_path] : undefined} onSaved={load} />)}
    </div>
  )
}
