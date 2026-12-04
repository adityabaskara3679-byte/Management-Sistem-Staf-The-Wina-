import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'
import { todayStr } from '../../services/attendance'
import { uploadPrivate } from '../../services/uploads'
import { COMMISSION_LABEL, RUN_COLOR, RUN_STATUS, normalizeCommission, normalizeRun, rupiah, type PayrollCommission, type PayrollRun } from '../../services/payroll'

export default function PayrollDetail({ runId, name, onClose, onChanged }: { runId: string; name: string; onClose: () => void; onChanged: () => void }) {
  const [run, setRun] = useState<PayrollRun | null>(null)
  const [comms, setComms] = useState<PayrollCommission[]>([])
  const [proofUrl, setProofUrl] = useState('')
  const [bonus, setBonus] = useState('0'); const [bonusNote, setBonusNote] = useState('')
  const [ded, setDed] = useState('0'); const [dedNote, setDedNote] = useState('')
  const [cAmt, setCAmt] = useState(''); const [cDate, setCDate] = useState(''); const [cDesc, setCDesc] = useState('')
  const [showPay, setShowPay] = useState(false)
  const [pDate, setPDate] = useState(todayStr()); const [pAmt, setPAmt] = useState(''); const [pMethod, setPMethod] = useState('transfer'); const [pNote, setPNote] = useState('')
  const [proof, setProof] = useState<File | null>(null)
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [r, c] = await Promise.all([
      supabase.from('payroll_runs').select('*').eq('id', runId).maybeSingle(),
      supabase.from('payroll_commissions').select('*').eq('run_id', runId).order('commission_date'),
    ])
    if (!r.data) return
    const run = normalizeRun(r.data as Record<string, unknown>)
    setRun(run); setComms(((c.data ?? []) as Record<string, unknown>[]).map(normalizeCommission))
    setBonus(String(run.bonus)); setBonusNote(run.bonus_note ?? ''); setDed(String(run.deduction)); setDedNote(run.deduction_note ?? '')
    setPAmt(String(run.total)); setCDate(x => x || run.period_end)
    if (run.proof_path) { const { data } = await supabase.storage.from('payroll-proofs').createSignedUrl(run.proof_path, 600); setProofUrl(data?.signedUrl ?? '') }
  }, [runId])
  useEffect(() => { load() }, [load])

  const act = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string, confirmText?: string) => {
    if (busy || (confirmText && !window.confirm(confirmText))) return
    setBusy(true); setMsg('')
    const { error } = await fn()
    setBusy(false); setMsg(error ? error.message : ok)
    if (!error) { await load(); onChanged() }
  }
  if (!run) return null
  const draft = run.status === 'draft'
  const btn = 'rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-50'
  const inp = 'w-full rounded-lg border p-2 text-sm'

  const pay = () => act(async () => {
    let path: string | null = null
    if (proof) { const up = await uploadPrivate('payroll-proofs', run.id, proof, { allowPdf: true }); if (up.error) return { error: { message: up.error } }; path = up.path }
    return supabase.rpc('payroll_set_status', { p_run: run.id, p_status: 'paid', p_paid_at: pDate, p_paid_amount: Number(pAmt), p_method: pMethod, p_note: pNote || null, p_proof: path })
  }, 'Pembayaran dicatat.', `Catat pembayaran ${rupiah(Number(pAmt))} untuk ${name}? Data tidak bisa diubah setelahnya.`)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div><h2 className="text-lg font-semibold">{name}</h2><div className="text-xs text-slate-500">{run.period_start} s/d {run.period_end}</div></div>
          <div className="flex items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-xs ${RUN_COLOR[run.status]}`}>{RUN_STATUS[run.status]}</span><button onClick={onClose} className="rounded-lg border px-2.5 py-1 text-sm">✕</button></div>
        </div>
        {msg && <p className="rounded-lg bg-slate-100 p-2 text-sm">{msg}</p>}

        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-3">
          <div>Kehadiran dibayar<b className="block">{run.attendance_days} hari</b></div><div>Gaji/hari<b className="block">{rupiah(run.daily_rate)}</b></div>
          <div>Gaji pokok<b className="block">{rupiah(run.base_salary)}</b></div><div>Komisi<b className="block">{rupiah(run.commission_total)}</b></div>
          <div>Bonus − Potongan<b className="block">{rupiah(run.bonus)} − {rupiah(run.deduction)}</b></div><div>Total gaji<b className="block text-emerald-700">{rupiah(run.total)}</b></div>
        </div>
        <p className="text-xs text-slate-500">Gaji pokok = {run.attendance_days} × {rupiah(run.daily_rate)}. Total = gaji pokok + komisi + bonus − potongan.</p>

        <section><h3 className="mb-1 text-sm font-semibold">Tanggal kehadiran yang dihitung ({run.attendance_dates.length})</h3>
          <div className="flex flex-wrap gap-1 text-xs">{run.attendance_dates.map(d => <span key={d} className="rounded bg-emerald-50 px-1.5 py-0.5">{d.slice(5)}</span>)}
            {run.attendance_dates.length === 0 && <span className="text-slate-400">Tidak ada.</span>}</div></section>

        <section><h3 className="mb-1 text-sm font-semibold">Rincian komisi ({comms.length})</h3>
          {comms.length === 0 && <p className="text-xs text-slate-400">Belum ada komisi pada periode ini.</p>}
          <ul className="divide-y text-sm">{comms.map(c => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
              <div><div>{c.description || COMMISSION_LABEL[c.source]}</div><div className="text-xs text-slate-500">{c.commission_date} · {COMMISSION_LABEL[c.source]}</div></div>
              <div className="flex items-center gap-2"><b>{rupiah(c.amount)}</b>
                {draft && c.source === 'manual' && <button className="text-xs text-red-600" onClick={() => act(() => supabase.rpc('payroll_delete_commission', { p_id: c.id }), 'Komisi dihapus.', 'Hapus komisi ini?')}>Hapus</button>}</div>
            </li>))}</ul>
          {draft && (
            <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border p-2 sm:grid-cols-4">
              <input className={inp} type="number" min={0} step={1000} placeholder="Nominal" value={cAmt} onChange={e => setCAmt(e.target.value)} />
              <input className={inp} type="date" min={run.period_start} max={run.period_end} value={cDate} onChange={e => setCDate(e.target.value)} />
              <input className={`${inp} sm:col-span-2`} placeholder="Keterangan komisi manual" value={cDesc} onChange={e => setCDesc(e.target.value)} />
              <button disabled={busy || !cAmt || !cDate} className={`${btn} col-span-2 border sm:col-span-4`} onClick={() => act(() => supabase.rpc('payroll_add_commission', { p_user: run.user_id, p_amount: Number(cAmt), p_date: cDate, p_desc: cDesc || null }), 'Komisi ditambahkan.').then(() => { setCAmt(''); setCDesc('') })}>+ Tambah komisi manual</button>
            </div>)}
        </section>

        {draft && (
          <section className="space-y-2 rounded-xl border p-2"><h3 className="text-sm font-semibold">Bonus dan potongan</h3>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-500">Bonus (Rp)<input className={inp} type="number" min={0} step={1000} value={bonus} onChange={e => setBonus(e.target.value)} /></label>
              <label className="text-xs text-slate-500">Catatan bonus<input className={inp} value={bonusNote} onChange={e => setBonusNote(e.target.value)} /></label>
              <label className="text-xs text-slate-500">Potongan (Rp)<input className={inp} type="number" min={0} step={1000} value={ded} onChange={e => setDed(e.target.value)} /></label>
              <label className="text-xs text-slate-500">Catatan potongan<input className={inp} value={dedNote} onChange={e => setDedNote(e.target.value)} /></label>
            </div>
            <button disabled={busy} className={`${btn} border`} onClick={() => act(() => supabase.rpc('payroll_adjust', { p_run: run.id, p_bonus: Number(bonus), p_bonus_note: bonusNote || null, p_deduction: Number(ded), p_deduction_note: dedNote || null }), 'Bonus/potongan disimpan.')}>Simpan bonus & potongan</button>
          </section>)}
        {!draft && (run.bonus_note || run.deduction_note) && <p className="text-xs text-slate-500">{run.bonus_note && `Bonus: ${run.bonus_note}. `}{run.deduction_note && `Potongan: ${run.deduction_note}.`}</p>}

        {run.status === 'paid' && (
          <section className="rounded-xl bg-emerald-50 p-3 text-sm">
            Dibayar {run.paid_at} · {rupiah(run.paid_amount)} · {run.payment_method === 'cash' ? 'Tunai' : 'Transfer'}{run.payment_note ? ` · ${run.payment_note}` : ''}
            {proofUrl && <> · <a className="text-emerald-700 underline" href={proofUrl} target="_blank" rel="noreferrer">Bukti pembayaran</a></>}
          </section>)}
        {run.status === 'cancelled' && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">Dibatalkan: {run.cancel_reason}</p>}

        {showPay && run.status === 'pending_payment' && (
          <section className="space-y-2 rounded-xl border p-2 text-sm"><b>Catat pembayaran</b>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-500">Tanggal bayar<input className={inp} type="date" value={pDate} onChange={e => setPDate(e.target.value)} /></label>
              <label className="text-xs text-slate-500">Nominal (Rp)<input className={inp} type="number" min={0} step={1000} value={pAmt} onChange={e => setPAmt(e.target.value)} /></label>
              <label className="text-xs text-slate-500">Metode<select className={inp} value={pMethod} onChange={e => setPMethod(e.target.value)}><option value="transfer">Transfer</option><option value="cash">Tunai</option></select></label>
              <label className="text-xs text-slate-500">Catatan<input className={inp} value={pNote} onChange={e => setPNote(e.target.value)} /></label>
            </div>
            <label className="block text-xs text-slate-500">Bukti pembayaran (opsional; foto atau PDF)<input type="file" accept="image/*,application/pdf" className="mt-1 block w-full text-sm" onChange={e => setProof(e.target.files?.[0] ?? null)} /></label>
            {Number(pAmt) !== run.total && <p className="text-xs text-amber-700">Nominal berbeda dari total gaji ({rupiah(run.total)}).</p>}
            <button disabled={busy} className={`${btn} w-full bg-emerald-600 text-white`} onClick={pay}>Simpan pembayaran</button>
          </section>)}

        <div className="flex flex-wrap gap-2 pt-1">
          {draft && <button disabled={busy} className={`${btn} border`} onClick={() => act(() => supabase.rpc('payroll_compute', { p_user: run.user_id, p_start: run.period_start, p_end: run.period_end, p_type: run.period_type }), 'Dihitung ulang dari data absensi terbaru.', 'Hitung ulang dari absensi dan komisi terbaru?')}>Hitung ulang</button>}
          {draft && <button disabled={busy} className={`${btn} bg-amber-500 text-white`} onClick={() => act(() => supabase.rpc('payroll_set_status', { p_run: run.id, p_status: 'pending_payment' }), 'Status: Menunggu Pembayaran.', 'Tandai sudah diperiksa dan menunggu pembayaran?')}>Tandai Diperiksa</button>}
          {run.status === 'pending_payment' && <button disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => setShowPay(s => !s)}>Tandai Sudah Dibayar</button>}
          {run.status === 'pending_payment' && <button disabled={busy} className={`${btn} border`} onClick={() => act(() => supabase.rpc('payroll_set_status', { p_run: run.id, p_status: 'draft' }), 'Kembali ke Draft.')}>Kembali ke Draft</button>}
          {(draft || run.status === 'pending_payment') && <button disabled={busy} className={`${btn} border text-red-600`} onClick={() => { const r = window.prompt('Alasan pembatalan:'); if (r) act(() => supabase.rpc('payroll_set_status', { p_run: run.id, p_status: 'cancelled', p_reason: r }), 'Penggajian dibatalkan.') }}>Batalkan</button>}
        </div>
      </div>
    </div>
  )
}
