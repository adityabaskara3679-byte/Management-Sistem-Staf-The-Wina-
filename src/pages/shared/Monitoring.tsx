import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useRealtimeRefresh } from '../../hooks/useRealtimeRefresh'
import { addDays, todayStr } from '../../services/attendance'
import { ROOM_STATUS, fetchMonitoring, fmtShort, fmtT, type MonitorRoom, type RoomStatus } from '../../services/monitoring'
import RoomDetailModal from '../../components/monitoring/RoomDetailModal'

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 10000) / 100 : 0)
const fmtPct = (n: number) => `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`

export default function Monitoring() {
  const { role } = useAuth()
  const [date, setDate] = useState(todayStr())
  const [rooms, setRooms] = useState<MonitorRoom[]>([])
  const [unit, setUnit] = useState('')
  const [fstatus, setFstatus] = useState<RoomStatus | ''>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sel, setSel] = useState<MonitorRoom | null>(null)

  const load = useCallback(async () => {
    try { setRooms(await fetchMonitoring(date)); setError('') } catch (e) { setError((e as Error).message) }
    setLoading(false)
  }, [date])
  useEffect(() => { setLoading(true); load() }, [load])
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t) }, [load])
  useRealtimeRefresh('monitor_ping', load)

  // Detail yang terbuka ikut diperbarui saat data realtime berubah
  useEffect(() => { setSel(s => (s ? rooms.find(r => r.room_id === s.room_id) ?? null : s)) }, [rooms])

  const units = useMemo(() => {
    const m = new Map<string, { id: string; name: string; rooms: MonitorRoom[] }>()
    rooms.forEach(r => { if (!m.has(r.unit_id)) m.set(r.unit_id, { id: r.unit_id, name: r.unit_name, rooms: [] }); m.get(r.unit_id)!.rooms.push(r) })
    m.forEach(u => u.rooms.sort((a, b) => a.room_name.localeCompare(b.room_name, 'id', { numeric: true })))
    return Array.from(m.values())
  }, [rooms])

  const count = (list: MonitorRoom[], s: RoomStatus) => list.filter(r => r.status === s).length
  const shownUnits = units.filter(u => !unit || u.id === unit)
  const today = todayStr()
  const ctl = 'rounded-lg border bg-white px-3 py-2 text-sm'

  const cards: [string, string | number][] = [
    ['Total Unit Usaha', units.length], ['Total Kamar', rooms.length],
    ['Sudah Dibersihkan', count(rooms, 'cleaned')], ['Belum Dibersihkan', count(rooms, 'not_cleaned')],
    ['Sedang Dibersihkan', count(rooms, 'cleaning')], ['Perlu Dibersihkan Ulang', count(rooms, 'needs_reclean')],
    ['Pengajuan Pembersihan', count(rooms, 'cleaning_request')],
    ['Progress Kebersihan', fmtPct(pct(count(rooms, 'cleaned'), rooms.length))],
  ]

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Monitoring Kebersihan</h1>
      <div className="flex flex-wrap items-center gap-2">
        <button className={ctl} onClick={() => setDate(addDays(date, -1))}>←</button>
        <input type="date" className={ctl} value={date} onChange={e => e.target.value && setDate(e.target.value)} />
        <button className={ctl} onClick={() => setDate(addDays(date, 1))} disabled={date >= today}>→</button>
        {date !== today && <button className={ctl} onClick={() => setDate(today)}>Hari ini</button>}
        <select className={ctl} value={unit} onChange={e => setUnit(e.target.value)}>
          <option value="">Semua unit</option>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select className={ctl} value={fstatus} onChange={e => setFstatus(e.target.value as RoomStatus | '')}>
          <option value="">Semua status</option>{(Object.keys(ROOM_STATUS) as RoomStatus[]).map(k => <option key={k} value={k}>{ROOM_STATUS[k].label}</option>)}
        </select>
      </div>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading && <p className="text-sm text-slate-500">Memuat...</p>}
      {!loading && !error && rooms.length === 0 && (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">Belum ada unit/kamar aktif. Owner dapat menambahkannya di menu Unit Usaha.</p>
      )}

      {rooms.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {cards.map(([l, v]) => <div key={l} className="rounded-2xl bg-white p-3 shadow-sm"><div className="text-xl font-semibold">{v}</div><div className="text-xs text-slate-500">{l}</div></div>)}
        </div>
      )}

      {shownUnits.map(u => {
        const done = count(u.rooms, 'cleaned')
        const p = pct(done, u.rooms.length)
        const list = fstatus ? u.rooms.filter(r => r.status === fstatus) : u.rooms
        return (
          <section key={u.id} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">{u.name}</h2><span className="text-sm font-medium">{fmtPct(p)}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${p}%` }} /></div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>Total {u.rooms.length}</span><span>✅ {done}</span><span>⬜ {count(u.rooms, 'not_cleaned')}</span>
              <span>🧽 {count(u.rooms, 'cleaning')}</span><span>🔁 {count(u.rooms, 'needs_reclean')}</span><span>📨 {count(u.rooms, 'cleaning_request')}</span>
            </div>
            {list.length === 0 && <p className="text-xs text-slate-400">Tidak ada kamar dengan status ini.</p>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {list.map(r => (
                <button key={r.room_id} onClick={() => setSel(r)} className={`rounded-xl border-2 p-2.5 text-left text-xs ${ROOM_STATUS[r.status].card}`}>
                  <div className="text-sm font-semibold">{r.room_name}</div>
                  <div className="text-[11px] font-medium">{ROOM_STATUS[r.status].label}</div>
                  {r.staff_name && <div className="mt-1 truncate">👤 {r.staff_name}</div>}
                  {r.started_at && <div className="text-slate-600">{fmtT(r.started_at)}{r.completed_at ? ` - ${fmtT(r.completed_at)}` : ' →'}</div>}
                  {r.status === 'cleaning' && <div className="text-slate-600">{r.progress ?? 0}%</div>}
                  {r.photo_count > 0 && <div>📷 {r.photo_count}</div>}
                  {r.status === 'cleaning_request' && <div className="mt-1">📨 {r.request_staff ?? '-'}</div>}
                  {r.status === 'cleaned' && r.valid_until && <div className="text-[10px] text-slate-500">Reset: {fmtShort(r.valid_until)}</div>}
                  {r.status === 'not_cleaned' && r.last_cleaned_at && <div className="mt-1 text-[10px] text-slate-500">Terakhir: {r.last_cleaned_by ?? '-'} · {fmtShort(r.last_cleaned_at)}</div>}
                </button>
              ))}
            </div>
          </section>
        )
      })}

      {sel && <RoomDetailModal room={sel} date={date} owner={role === 'owner'} onClose={() => setSel(null)} onChanged={load} />}
    </div>
  )
}
