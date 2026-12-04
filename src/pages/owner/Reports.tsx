import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'
import { addDays, fetchActiveStaff, todayStr } from '../../services/attendance'
import type { ReportFilter } from '../../services/reports'
import type { Profile, Unit } from '../../types'
import AttendanceReport from '../../components/reports/AttendanceReport'
import MissionReport from '../../components/reports/MissionReport'
import OperationalReport from '../../components/reports/OperationalReport'

type Tab = 'ops' | 'att' | 'mis'

export default function OwnerReports() {
  const t = todayStr()
  const [tab, setTab] = useState<Tab>('ops')
  const [f, setF] = useState<ReportFilter>({ from: t.slice(0, 8) + '01', to: t, unitId: '', staffId: '' })
  const [units, setUnits] = useState<Unit[]>([])
  const [staff, setStaff] = useState<Profile[]>([])

  useEffect(() => {
    supabase.from('units').select('*').order('name').then(({ data }) => setUnits((data as Unit[]) ?? []))
    fetchActiveStaff().then(setStaff)
  }, [])

  const set = (k: keyof ReportFilter) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const quick = (from: string, to: string) => () => setF({ ...f, from, to })
  const ctl = 'rounded-lg border bg-white px-3 py-2 text-sm'
  const tabBtn = (k: Tab, label: string) => (
    <button onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-sm ${tab === k ? 'bg-emerald-600 text-white' : 'border bg-white'}`}>{label}</button>
  )
  const monday = (() => { const d = new Date(t + 'T00:00:00Z'); return addDays(t, -((d.getUTCDay() + 6) % 7)) })()

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Laporan</h1>
        <button onClick={() => window.print()} className="no-print rounded-lg border bg-white px-3 py-1.5 text-sm">🖨 Cetak / PDF</button>
      </div>
      <div className="no-print flex flex-wrap gap-2">{tabBtn('ops', 'Operasional')}{tabBtn('att', 'Absensi')}{tabBtn('mis', 'Misi')}</div>

      <div className="no-print space-y-2 rounded-2xl bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button className={ctl} onClick={quick(t, t)}>Hari ini</button>
          <button className={ctl} onClick={quick(monday, t)}>Minggu ini</button>
          <button className={ctl} onClick={quick(t.slice(0, 8) + '01', t)}>Bulan ini</button>
          <input type="date" className={ctl} value={f.from} onChange={set('from')} />
          <span>-</span>
          <input type="date" className={ctl} value={f.to} onChange={set('to')} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select className={ctl} value={f.unitId} onChange={set('unitId')}>
            <option value="">Semua unit usaha</option>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select className={ctl} value={f.staffId} onChange={set('staffId')}>
            <option value="">Semua staf</option>{staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
          </select>
        </div>
      </div>
      <p className="hidden text-sm print:block">Periode: {f.from} s/d {f.to}</p>

      {tab === 'ops' && <OperationalReport f={f} units={units} staff={staff} />}
      {tab === 'att' && <AttendanceReport f={f} units={units} staff={staff} />}
      {tab === 'mis' && <MissionReport f={f} units={units} staff={staff} />}
    </div>
  )
}
