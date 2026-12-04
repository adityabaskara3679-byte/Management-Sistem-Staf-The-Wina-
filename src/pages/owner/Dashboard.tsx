import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../services/supabase'
import { addDays, fetchActiveStaff, todayStr } from '../../services/attendance'
import { JOB_TYPES, STATUS_LABEL } from '../../services/missions'
import { fetchAttendanceReport, fetchGuestReport, fetchMissionsReport, isLate, type GuestRow, type MissionRow, type ReportFilter } from '../../services/reports'
import { useRealtimeRefresh } from '../../hooks/useRealtimeRefresh'
import AttendanceCards from '../../components/dashboard/AttendanceCards'
import InboxCards from '../../components/dashboard/InboxCards'
import Bars from '../../components/dashboard/Bars'
import type { AttendanceRow, Profile, Unit } from '../../types'

export default function OwnerDashboard() {
  const t = todayStr()
  const [f, setF] = useState<ReportFilter>({ from: t.slice(0, 8) + '01', to: t, unitId: '', staffId: '' })
  const [jobType, setJobType] = useState('')
  const [status, setStatus] = useState('')
  const [units, setUnits] = useState<Unit[]>([])
  const [staff, setStaff] = useState<Profile[]>([])
  const [pending, setPending] = useState<Profile[]>([])
  const [missions, setMissions] = useState<MissionRow[]>([])
  const [involved, setInvolved] = useState<(m: MissionRow) => string[]>(() => () => [])
  const [att, setAtt] = useState<AttendanceRow[]>([])
  const [guests, setGuests] = useState<GuestRow[]>([])

  const loadStatic = useCallback(async () => {
    const [u, s, p] = await Promise.all([supabase.from('units').select('*').order('name'), fetchActiveStaff(), supabase.from('profiles').select('*').eq('status', 'pending')])
    setUnits((u.data as Unit[]) ?? []); setStaff(s); setPending((p.data as Profile[]) ?? [])
  }, [])
  const loadData = useCallback(async () => {
    const [m, a, g] = await Promise.all([fetchMissionsReport(f, 'created_at'), fetchAttendanceReport(f), fetchGuestReport(f)])
    setMissions(m.rows); setInvolved(() => m.involved); setAtt(a); setGuests(g)
  }, [f.from, f.to, f.unitId, f.staffId])
  useEffect(() => { loadStatic() }, [loadStatic])
  useEffect(() => { loadData() }, [loadData])
  useRealtimeRefresh('monitor_ping', loadData)

  const setAcc = async (id: string, st: 'approved' | 'rejected') => { await supabase.from('profiles').update({ status: st }).eq('id', id); loadStatic() }
  const set = (k: keyof ReportFilter) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })

  const list = useMemo(() => missions.filter(m => (!jobType || m.job_type === jobType) && (!status || m.status === status)), [missions, jobType, status])
  const done = list.filter(m => m.status === 'completed')
  const c = (...s: string[]) => list.filter(m => s.includes(m.status)).length
  const newGuests = guests.filter(g => missions.find(m => m.id === g.mission_id)?.status === 'available').length
  const days = Array.from(new Set(att.filter(a => a.status === 'working').map(a => a.work_date))).sort().slice(-14)
  const ctl = 'rounded-lg border bg-white px-3 py-2 text-sm'

  const cards: [string, number][] = [
    ['Total staf aktif', staff.length], ['Total misi', list.length], ['Misi tersedia', c('available')],
    ['Sedang berjalan', c('accepted', 'in_progress', 'paused')], ['Misi selesai', done.length], ['Misi terlambat', list.filter(isLate).length],
    ['Guest Request baru', newGuests],
  ]

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Dashboard</h1>

      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button className={ctl} onClick={() => setF({ ...f, from: t, to: t })}>Hari ini</button>
          <button className={ctl} onClick={() => setF({ ...f, from: addDays(t, -6), to: t })}>7 hari</button>
          <button className={ctl} onClick={() => setF({ ...f, from: t.slice(0, 8) + '01', to: t })}>Bulan ini</button>
          <input type="date" className={ctl} value={f.from} onChange={set('from')} /><span>-</span><input type="date" className={ctl} value={f.to} onChange={set('to')} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <select className={ctl} value={f.unitId} onChange={set('unitId')}><option value="">Semua unit</option>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          <select className={ctl} value={f.staffId} onChange={set('staffId')}><option value="">Semua staf</option>{staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
          <select className={ctl} value={jobType} onChange={e => setJobType(e.target.value)}><option value="">Semua jenis</option>{JOB_TYPES.map(j => <option key={j}>{j}</option>)}</select>
          <select className={ctl} value={status} onChange={e => setStatus(e.target.value)}><option value="">Semua status</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
      </div>

      <InboxCards />

      <AttendanceCards />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map(([l, v]) => <div key={l} className="rounded-2xl bg-white p-4 shadow-sm"><div className="text-2xl font-semibold">{v}</div><div className="text-xs text-slate-500">{l}</div></div>)}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Bars title="Misi per unit usaha" data={units.filter(u => !f.unitId || u.id === f.unitId).map(u => [u.name.replace('The Wina ', ''), list.filter(m => m.unit_id === u.id).length])} />
        <Bars title="Misi selesai per staf" data={staff.map(s => [s.full_name, done.filter(m => involved(m).includes(s.id)).length] as [string, number]).filter(d => d[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 8)} />
        <Bars title="Progres pekerjaan (status)" data={Object.entries(STATUS_LABEL).map(([k, v]) => [v, list.filter(m => m.status === k).length] as [string, number]).filter(d => d[1] > 0)} />
        <Bars title="Kehadiran staf per hari (14 hari terakhir)" data={days.map(d => [d.slice(5), att.filter(a => a.work_date === d && a.status === 'working').length] as [string, number])} />
      </div>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-semibold">Pendaftaran staf menunggu persetujuan</h2>
        {pending.length === 0 && <p className="text-sm text-slate-500">Tidak ada pendaftaran baru.</p>}
        <ul className="divide-y">
          {pending.map(p => (
            <li key={p.id} className="flex items-center justify-between py-2 text-sm">
              <div><div className="font-medium">{p.full_name}</div><div className="text-slate-500">@{p.username} · {p.whatsapp}</div></div>
              <div className="flex gap-2">
                <button onClick={() => setAcc(p.id, 'approved')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-white">Setujui</button>
                <button onClick={() => setAcc(p.id, 'rejected')} className="rounded-lg border px-3 py-1.5">Tolak</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
