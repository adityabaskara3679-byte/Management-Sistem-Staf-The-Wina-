import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'
import { addDays, fetchActiveStaff, todayStr } from '../../services/attendance'
import { monthRange, normalizeSetting, type Period, type SalarySetting } from '../../services/payroll'
import type { Profile } from '../../types'
import PayrollRuns from '../../components/payroll/PayrollRuns'
import PayrollSettings from '../../components/payroll/PayrollSettings'
import PayrollHistory from '../../components/payroll/PayrollHistory'

type Tab = 'runs' | 'settings' | 'history'

export default function OwnerPayroll() {
  const t = todayStr()
  const [tab, setTab] = useState<Tab>('runs')
  const [ptype, setPtype] = useState<Period['type']>('monthly')
  const [month, setMonth] = useState(t.slice(0, 7))
  const [weekDay, setWeekDay] = useState(t)
  const [from, setFrom] = useState(t.slice(0, 8) + '01')
  const [to, setTo] = useState(t)
  const [staff, setStaff] = useState<Profile[]>([])
  const [settings, setSettings] = useState<Record<string, SalarySetting>>({})

  const loadSettings = useCallback(async () => {
    const { data } = await supabase.from('salary_settings').select('*')
    setSettings(Object.fromEntries(((data ?? []) as Record<string, unknown>[]).map(r => { const s = normalizeSetting(r); return [s.user_id, s] })))
  }, [])
  useEffect(() => { fetchActiveStaff().then(setStaff); loadSettings() }, [loadSettings])

  let period: Period
  if (ptype === 'monthly') period = { ...monthRange(month), type: 'monthly' }
  else if (ptype === 'weekly') { const dow = (new Date(weekDay + 'T00:00:00Z').getUTCDay() + 6) % 7; const s = addDays(weekDay, -dow); period = { start: s, end: addDays(s, 6), type: 'weekly' } }
  else period = { start: from, end: to < from ? from : to, type: 'custom' }

  const ctl = 'rounded-lg border bg-white px-3 py-2 text-sm'
  const tabBtn = (k: Tab, label: string) => <button onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-sm ${tab === k ? 'bg-emerald-600 text-white' : 'border bg-white'}`}>{label}</button>

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Dashboard Penggajian Staf</h1>
      <div className="no-print flex flex-wrap gap-2">{tabBtn('runs', 'Penggajian')}{tabBtn('settings', 'Pengaturan Gaji')}{tabBtn('history', 'Histori')}</div>

      {tab === 'runs' && (
        <>
          <div className="no-print flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-sm">
            <select className={ctl} value={ptype} onChange={e => setPtype(e.target.value as Period['type'])}>
              <option value="monthly">Bulanan</option><option value="weekly">Mingguan</option><option value="custom">Periode khusus</option></select>
            {ptype === 'monthly' && <input type="month" className={ctl} value={month} onChange={e => e.target.value && setMonth(e.target.value)} />}
            {ptype === 'weekly' && <input type="date" className={ctl} value={weekDay} onChange={e => e.target.value && setWeekDay(e.target.value)} />}
            {ptype === 'custom' && <><input type="date" className={ctl} value={from} onChange={e => setFrom(e.target.value)} /><span>-</span><input type="date" className={ctl} value={to} onChange={e => setTo(e.target.value)} /></>}
            <span className="text-sm text-slate-500">Periode: <b>{period.start}</b> s/d <b>{period.end}</b></span>
          </div>
          <PayrollRuns period={period} staff={staff} settings={settings} />
        </>
      )}
      {tab === 'settings' && <PayrollSettings staff={staff} settings={settings} onSaved={loadSettings} />}
      {tab === 'history' && <PayrollHistory staff={staff} />}
    </div>
  )
}
