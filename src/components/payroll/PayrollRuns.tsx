import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../services/supabase'
import { downloadCsv } from '../../services/reports'
import { RUN_COLOR, RUN_STATUS, normalizeRun, rupiah, type Period, type PayrollRun, type SalarySetting } from '../../services/payroll'
import type { Profile } from '../../types'
import PayrollDetail from './PayrollDetail'

export default function PayrollRuns({ period, staff, settings }: { period: Period; staff: Profile[]; settings: Record<string, SalarySetting> }) {
  const [runs, setRuns] = useState<PayrollRun[]>([])
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'name' | 'total'>('name')
  const [openId, setOpenId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('payroll_runs').select('*').eq('period_start', period.start).eq('period_end', period.end).neq('status', 'cancelled')
    setRuns(((data ?? []) as Record<string, unknown>[]).map(normalizeRun))
  }, [period.start, period.end])
  useEffect(() => { load() }, [load])

  const computeAll = async () => {
    const targets = staff.filter(s => settings[s.id])
    if (!targets.length) return setMsg('Atur gaji staf terlebih dahulu di tab Pengaturan Gaji.')
    if (!window.confirm(`Hitung penggajian ${period.start} s/d ${period.end} untuk ${targets.length} staf? Data absensi diambil otomatis.`)) return
    setBusy(true); setMsg('')
    const errs: string[] = []
    for (const s of targets) {
      const { error } = await supabase.rpc('payroll_compute', { p_user: s.id, p_start: period.start, p_end: period.end, p_type: period.type })
      if (error) errs.push(`${s.full_name}: ${error.message}`)
    }
    setBusy(false)
    setMsg(errs.length ? `Selesai dengan catatan: ${errs.join('; ')}` : 'Penggajian dihitung dari data absensi.')
    load()
  }

  const rows = useMemo(() => {
    const list = staff.filter(s => s.full_name.toLowerCase().includes(search.toLowerCase())).map(s => ({ s, r: runs.find(x => x.user_id === s.id) }))
    return list.sort((a, b) => sort === 'total' ? (b.r?.total ?? -1) - (a.r?.total ?? -1) : a.s.full_name.localeCompare(b.s.full_name))
  }, [staff, runs, search, sort])

  const sum = (f: (r: PayrollRun) => number) => runs.reduce((a, r) => a + f(r), 0)
  const stats: [string, string | number][] = [
    ['Total staf', staff.length], ['Total hari kehadiran', sum(r => r.attendance_days)], ['Total gaji periode', rupiah(sum(r => r.total))],
    ['Total komisi', rupiah(sum(r => r.commission_total))], ['Sudah dibayar', rupiah(sum(r => (r.status === 'paid' ? r.total : 0)))],
    ['Belum dibayar', rupiah(sum(r => (r.status !== 'paid' ? r.total : 0)))],
  ]
  const exportCsv = () => downloadCsv(`penggajian-${period.start}_${period.end}.csv`,
    ['Staf', 'Periode', 'Kehadiran', 'Gaji/Hari', 'Gaji Pokok', 'Komisi', 'Bonus', 'Potongan', 'Total', 'Status', 'Tanggal Bayar'],
    rows.filter(x => x.r).map(({ s, r }) => [s.full_name, `${period.start} s/d ${period.end}`, r!.attendance_days, r!.daily_rate, r!.base_salary, r!.commission_total, r!.bonus, r!.deduction, r!.total, RUN_STATUS[r!.status], r!.paid_at ?? '']))
  const ctl = 'rounded-lg border bg-white px-3 py-2 text-sm'

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([l, v]) => <div key={l} className="rounded-2xl bg-white p-3 shadow-sm"><div className="text-base font-semibold">{v}</div><div className="text-xs text-slate-500">{l}</div></div>)}
      </div>
      <div className="no-print flex flex-wrap items-center gap-2">
        <input className={ctl} placeholder="Cari nama staf" value={search} onChange={e => setSearch(e.target.value)} />
        <select className={ctl} value={sort} onChange={e => setSort(e.target.value as 'name' | 'total')}><option value="name">Urut nama</option><option value="total">Urut total gaji</option></select>
        <button disabled={busy} onClick={computeAll} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white disabled:opacity-50">{busy ? 'Menghitung...' : 'Hitung penggajian'}</button>
        <button onClick={exportCsv} className={ctl}>⬇ CSV</button>
        <button onClick={() => window.print()} className={ctl}>🖨 Cetak</button>
      </div>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-slate-500"><tr>
            {['Staf', 'Kehadiran', 'Gaji/Hari', 'Gaji Pokok', 'Komisi', 'Bonus', 'Potongan', 'Total', 'Status', ''].map((h, i) => <th key={i} className={`whitespace-nowrap p-3 ${i >= 1 && i <= 7 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody className="divide-y">
            {rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={10}>Tidak ada staf.</td></tr>}
            {rows.map(({ s, r }) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap p-3 font-medium">{s.full_name}</td>
                {r ? <>
                  <td className="p-3 text-right">{r.attendance_days}</td><td className="whitespace-nowrap p-3 text-right">{rupiah(r.daily_rate)}</td>
                  <td className="whitespace-nowrap p-3 text-right">{rupiah(r.base_salary)}</td><td className="whitespace-nowrap p-3 text-right">{rupiah(r.commission_total)}</td>
                  <td className="whitespace-nowrap p-3 text-right">{rupiah(r.bonus)}</td><td className="whitespace-nowrap p-3 text-right">{rupiah(r.deduction)}</td>
                  <td className="whitespace-nowrap p-3 text-right font-semibold">{rupiah(r.total)}</td>
                  <td className="p-3"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${RUN_COLOR[r.status]}`}>{RUN_STATUS[r.status]}</span></td>
                  <td className="no-print p-3"><button className="text-emerald-700" onClick={() => setOpenId(r.id)}>Rincian</button></td></>
                  : <td className="p-3 text-slate-400" colSpan={9}>{settings[s.id] ? 'Belum dihitung untuk periode ini' : 'Gaji belum diatur'}</td>}
              </tr>))}
          </tbody>
        </table>
      </div>
      {openId && <PayrollDetail runId={openId} name={staff.find(s => runs.find(r => r.id === openId)?.user_id === s.id)?.full_name ?? ''} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  )
}
