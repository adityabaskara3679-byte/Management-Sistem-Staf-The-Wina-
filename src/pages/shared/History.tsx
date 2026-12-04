import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../services/supabase'
import { addDays, fmtTime, todayStr } from '../../services/attendance'
import { signedUrls } from '../../services/missions'
import type { HistoryItem, MissionPhoto, Unit } from '../../types'

const PAGE = 30
type Detail = { photos: MissionPhoto[]; urls: Record<string, string> }

const fmtDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const duration = (a: string | null, b: string) => {
  if (!a) return '-'
  const min = Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000))
  return min >= 60 ? `${Math.floor(min / 60)} j ${min % 60} m` : `${min} m`
}

export default function History() {
  const { role, session } = useAuth()
  const uid = session?.user.id ?? ''
  const [units, setUnits] = useState<Unit[]>([])
  const [unit, setUnit] = useState('')
  const [room, setRoom] = useState('')
  const [kind, setKind] = useState('')
  const [rooms, setRooms] = useState<{ id: string; name: string; unit_id: string }[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [rows, setRows] = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [detail, setDetail] = useState<Record<string, Detail>>({})

  useEffect(() => {
    if (!uid) return
    ;(async () => {
      const u = await supabase.from('units').select('*').order('name')
      setUnits((u.data as Unit[]) ?? [])
      const rr = await supabase.from('rooms').select('id,name,unit_id').order('name')
      setRooms((rr.data as { id: string; name: string; unit_id: string }[]) ?? [])
    })()
  }, [role, uid])

  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 300); return () => clearTimeout(t) }, [search])
  useEffect(() => { setLimit(PAGE) }, [unit, room, kind, from, to, q])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true); setError('')
      let query = supabase.from('cleaning_history').select('*')
        .order('completed_at', { ascending: false }).range(0, limit - 1)
      if (unit) query = query.eq('unit_id', unit)
      if (room) query = query.eq('room_id', room)
      if (kind) query = query.eq('is_reclean', kind === 'reclean')
      if (from) query = query.gte('work_date', from)
      if (to) query = query.lte('work_date', to)
      if (q) {
        const s = q.replace(/[,()%*]/g, '')
        if (s) query = query.or(`staff_name.ilike.%${s}%,team_names.ilike.%${s}%`)
      }
      const { data, error } = await query
      if (cancelled) return
      if (error) setError(error.message)
      setRows((data as HistoryItem[]) ?? [])
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [unit, room, kind, from, to, q, limit])

  const toggle = async (id: string) => {
    if (open === id) return setOpen(null)
    setOpen(id)
    if (detail[id]) return
    const { data } = await supabase.from('mission_photos').select('*').eq('mission_id', id).order('created_at')
    const photos = (data as MissionPhoto[]) ?? []
    const urls = await signedUrls(photos.map(p => p.path))
    setDetail(d => ({ ...d, [id]: { photos, urls } }))
  }

  const t = todayStr()
  const quick = (a: string, b: string) => () => { setFrom(a); setTo(b) }
  const ctl = 'rounded-lg border bg-white px-3 py-2 text-sm'
  let lastDate = ''

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Histori Kebersihan</h1>

      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select className={ctl} value={unit} onChange={e => { setUnit(e.target.value); setRoom('') }}>
            <option value="">Semua unit usaha</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select className={ctl} value={room} onChange={e => setRoom(e.target.value)}>
            <option value="">Semua kamar</option>
            {rooms.filter(r => !unit || r.unit_id === unit).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true })).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select className={ctl} value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">Semua jenis pembersihan</option><option value="normal">Pembersihan awal</option><option value="reclean">Pembersihan ulang</option>
          </select>
          <input className={ctl} placeholder="Cari nama staf" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={ctl} onClick={quick(t, t)}>Hari ini</button>
          <button className={ctl} onClick={quick(addDays(t, -6), t)}>7 hari</button>
          <button className={ctl} onClick={quick(t.slice(0, 8) + '01', t)}>Bulan ini</button>
          <button className={ctl} onClick={quick('', '')}>Semua</button>
          <input type="date" className={ctl} value={from} onChange={e => setFrom(e.target.value)} />
          <span>-</span>
          <input type="date" className={ctl} value={to} onChange={e => setTo(e.target.value)} />
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading && rows.length === 0 && <p className="text-sm text-slate-500">Memuat...</p>}
      {!loading && !error && rows.length === 0 && (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">
          Belum ada histori kebersihan untuk filter ini. Histori muncul otomatis setelah misi selesai.
        </p>
      )}

      {rows.map(r => {
        const header = r.work_date !== lastDate
        lastDate = r.work_date
        const who = r.team_names || r.staff_name
        const d = detail[r.mission_id]
        return (
          <div key={r.mission_id}>
            {header && <div className="mb-2 mt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{fmtDate(r.work_date)}</div>}
            <div className="rounded-2xl bg-white shadow-sm">
              <button onClick={() => toggle(r.mission_id)} className="w-full p-4 text-left">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{r.unit_name}{r.room_name ? ` · ${r.room_name}` : ""}</div>
                    <div className="truncate text-sm text-slate-600">{r.title}</div>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{r.is_reclean ? 'Ulang' : 'Selesai'}</span>
                </div>
                <div className="mt-2 text-sm text-slate-700">👤 {who}</div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
                  <span>🕒 {fmtTime(r.started_at)} - {fmtTime(r.completed_at)} ({duration(r.started_at, r.completed_at)})</span>
                  {r.job_type && <span>{r.job_type}</span>}
                  {r.photo_count > 0 && <span>📷 {r.photo_count} foto</span>}
                </div>
              </button>
              {open === r.mission_id && (
                <div className="space-y-3 border-t p-4 text-sm">
                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <div>Area: {r.area_category ?? '-'}</div><div>Jenis misi: {r.mission_type}</div>
                    <div>Mulai: {fmtTime(r.started_at)} WITA</div><div>Selesai: {fmtTime(r.completed_at)} WITA</div>
                  </div>
                  <div><b>Catatan staf:</b> {r.staff_note || <span className="text-slate-400">Tidak ada catatan.</span>}</div>
                  <div><b>Pekerjaan tambahan (opsional):</b> {r.extras_done || <span className="text-slate-400">{r.extras_count > 0 ? 'Tidak ada yang dicentang.' : 'Tidak ada checklist tambahan.'}</span>}</div>
                  {!d && <p className="text-xs text-slate-400">Memuat foto...</p>}
                  {d && d.photos.length === 0 && <p className="text-xs text-slate-400">Tidak ada foto dokumentasi.</p>}
                  {d && (['before', 'after', 'other'] as const).map(k => {
                    const list = d.photos.filter(p => p.kind === k)
                    if (!list.length) return null
                    return (
                      <div key={k}>
                        <div className="mb-1 text-xs font-medium text-slate-500">{k === 'before' ? 'Sebelum' : k === 'after' ? 'Sesudah' : 'Lainnya'}</div>
                        <div className="flex flex-wrap gap-2">
                          {list.map(p => d.urls[p.path]
                            ? <a key={p.id} href={d.urls[p.path]} target="_blank" rel="noreferrer"><img src={d.urls[p.path]} alt="" className="h-24 w-24 rounded-lg object-cover" /></a>
                            : <div key={p.id} className="h-24 w-24 rounded-lg bg-slate-100" />)}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )
      })}

      {rows.length >= limit && (
        <button onClick={() => setLimit(l => l + PAGE)} className="w-full rounded-xl border bg-white p-3 text-sm">Muat lebih banyak</button>
      )}
    </div>
  )
}
