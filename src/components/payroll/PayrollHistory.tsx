import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'
import { RUN_COLOR, RUN_STATUS, normalizeRun, rupiah, type PayrollRun } from '../../services/payroll'
import type { Profile } from '../../types'

export default function PayrollHistory({ staff }: { staff: Profile[] }) {
  const [uid, setUid] = useState('')
  const [rows, setRows] = useState<PayrollRun[]>([])
  const [msg, setMsg] = useState('')
  useEffect(() => {
    let q = supabase.from('payroll_runs').select('*')
    if (uid) q = q.eq('user_id', uid)
    q.order('period_start', { ascending: false }).limit(300).then(({ data }) => setRows(((data ?? []) as Record<string, unknown>[]).map(normalizeRun)))
  }, [uid])
  const name = (id: string) => staff.find(s => s.id === id)?.full_name ?? '-'
  const proof = async (p: string) => {
    const { data, error } = await supabase.storage.from('payroll-proofs').createSignedUrl(p, 300)
    if (error) setMsg(error.message); else window.open(data.signedUrl, '_blank')
  }
  const th = ['Staf', 'Periode', 'Hadir', 'Gaji/Hari', 'Gaji Pokok', 'Komisi', 'Bonus', 'Potongan', 'Total', 'Status', 'Dibayar', 'Metode', 'Bukti']
  return (
    <div className="space-y-3">
      <select className="rounded-lg border bg-white p-2 text-sm" value={uid} onChange={e => setUid(e.target.value)}>
        <option value="">Semua staf</option>{staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
      </select>
      {msg && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{msg}</p>}
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-slate-500"><tr>{th.map(h => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y">
            {rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={th.length}>Belum ada histori penggajian.</td></tr>}
            {rows.map(r => (
              <tr key={r.id} className={r.status === 'cancelled' ? 'text-slate-400' : ''}>
                <td className="whitespace-nowrap p-3">{name(r.user_id)}</td><td className="whitespace-nowrap p-3">{r.period_start} → {r.period_end}</td>
                <td className="p-3">{r.attendance_days}</td><td className="whitespace-nowrap p-3">{rupiah(r.daily_rate)}</td><td className="whitespace-nowrap p-3">{rupiah(r.base_salary)}</td>
                <td className="whitespace-nowrap p-3">{rupiah(r.commission_total)}</td><td className="whitespace-nowrap p-3">{rupiah(r.bonus)}</td><td className="whitespace-nowrap p-3">{rupiah(r.deduction)}</td>
                <td className="whitespace-nowrap p-3 font-semibold">{rupiah(r.total)}</td>
                <td className="p-3"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${RUN_COLOR[r.status]}`}>{RUN_STATUS[r.status]}</span></td>
                <td className="whitespace-nowrap p-3">{r.paid_at ?? ''}</td><td className="p-3">{r.payment_method === 'cash' ? 'Tunai' : r.payment_method === 'transfer' ? 'Transfer' : ''}</td>
                <td className="p-3">{r.proof_path && <button className="text-emerald-700" onClick={() => proof(r.proof_path!)}>Lihat</button>}</td>
              </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
