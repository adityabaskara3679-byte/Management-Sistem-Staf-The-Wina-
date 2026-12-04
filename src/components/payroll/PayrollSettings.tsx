import { useState } from 'react'
import { supabase } from '../../services/supabase'
import { ATT_LABEL, COMMISSION_LABEL, type CommissionType, type SalarySetting } from '../../services/payroll'
import type { Profile } from '../../types'

const blank = (uid: string): SalarySetting => ({ user_id: uid, daily_rate: 0, commission_type: 'manual', commission_per_mission: 0, job_count_target: 0, job_count_amount: 0, default_bonus: 0, default_deduction: 0, paid_statuses: ['working'] })

function Row({ p, initial, onSaved }: { p: Profile; initial?: SalarySetting; onSaved: () => void }) {
  const [s, setS] = useState<SalarySetting>(initial ?? blank(p.id))
  const [msg, setMsg] = useState('')
  const num = (k: keyof SalarySetting) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Math.max(0, Number(e.target.value)) })
  const toggle = (st: string) => setS({ ...s, paid_statuses: s.paid_statuses.includes(st) ? s.paid_statuses.filter(x => x !== st) : [...s.paid_statuses, st] })
  const save = async () => {
    const { error } = await supabase.from('salary_settings').upsert({ ...s, paid_statuses: Array.from(new Set(['working', ...s.paid_statuses])), updated_at: new Date().toISOString() })
    setMsg(error ? error.message : 'Tersimpan.'); if (!error) onSaved()
  }
  const inp = 'w-full rounded-lg border p-2 text-sm'
  return (
    <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between"><b>{p.full_name}</b>{!initial && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Belum diatur</span>}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="text-xs text-slate-500">Gaji per hari (Rp)<input type="number" min={0} step={1000} className={inp} value={s.daily_rate} onChange={num('daily_rate')} /></label>
        <label className="text-xs text-slate-500">Bonus bawaan (Rp)<input type="number" min={0} step={1000} className={inp} value={s.default_bonus} onChange={num('default_bonus')} /></label>
        <label className="text-xs text-slate-500">Potongan bawaan (Rp)<input type="number" min={0} step={1000} className={inp} value={s.default_deduction} onChange={num('default_deduction')} /></label>
        <label className="text-xs text-slate-500">Sistem komisi
          <select className={inp} value={s.commission_type} onChange={e => setS({ ...s, commission_type: e.target.value as CommissionType })}>
            {Object.entries(COMMISSION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {s.commission_type === 'per_mission' && <label className="text-xs text-slate-500">Komisi per misi (Rp)<input type="number" min={0} step={1000} className={inp} value={s.commission_per_mission} onChange={num('commission_per_mission')} /></label>}
        {s.commission_type === 'job_count' && <>
          <label className="text-xs text-slate-500">Target jumlah misi selesai<input type="number" min={0} className={inp} value={s.job_count_target} onChange={num('job_count_target')} /></label>
          <label className="text-xs text-slate-500">Komisi jika target tercapai (Rp)<input type="number" min={0} step={1000} className={inp} value={s.job_count_amount} onChange={num('job_count_amount')} /></label></>}
      </div>
      <div className="text-xs text-slate-500">Status absensi yang dibayar:
        <span className="ml-2 inline-flex flex-wrap gap-3">
          <label><input type="checkbox" checked disabled /> {ATT_LABEL.working} (selalu)</label>
          {['izin', 'sick', 'off', 'emergency'].map(st => <label key={st}><input type="checkbox" checked={s.paid_statuses.includes(st)} onChange={() => toggle(st)} /> {ATT_LABEL[st]}</label>)}
        </span>
        <div>Secara bawaan hanya hari Working (dengan check-in) yang dibayar. Centang status lain hanya jika Anda menetapkan aturan khusus.</div>
      </div>
      <div className="flex items-center gap-3"><button onClick={save} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm text-white">Simpan</button>{msg && <span className="text-xs text-slate-600">{msg}</span>}</div>
    </div>
  )
}

export default function PayrollSettings({ staff, settings, onSaved }: { staff: Profile[]; settings: Record<string, SalarySetting>; onSaved: () => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Setiap staf dapat memiliki gaji dan sistem komisi yang berbeda. Perubahan berlaku pada penghitungan berikutnya; penggajian yang sudah final tidak berubah.</p>
      {staff.length === 0 && <p className="text-sm text-slate-500">Belum ada staf aktif.</p>}
      {staff.map(p => <Row key={p.id + JSON.stringify(settings[p.id] ?? {})} p={p} initial={settings[p.id]} onSaved={onSaved} />)}
    </div>
  )
}
