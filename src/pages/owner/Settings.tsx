import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'
import ResetHoursCard from '../../components/common/ResetHoursCard'
import OptionalChecklistCard from '../../components/common/OptionalChecklistCard'
import { JOB_TYPES } from '../../services/missions'
import type { Template } from '../../types'

export default function OwnerSettings() {
  const [start, setStart] = useState('08:00')
  const [end, setEnd] = useState('17:00')
  const [tol, setTol] = useState(15)
  const [msg, setMsg] = useState('')
  const [tpls, setTpls] = useState<Template[]>([])
  const [editId, setEditId] = useState<string | null>(null)
  const [tName, setTName] = useState('')
  const [tType, setTType] = useState('Room Cleaning')
  const [tItems, setTItems] = useState('')

  const loadTpls = useCallback(async () => {
    const { data } = await supabase.from('mission_templates').select('*').order('name')
    setTpls((data as Template[]) ?? [])
  }, [])
  useEffect(() => {
    supabase.from('settings').select('value').eq('key', 'work_rules').maybeSingle().then(({ data }) => {
      const v = data?.value as { start?: string; end?: string; late_tolerance_min?: number } | undefined
      if (v) { setStart(v.start ?? '08:00'); setEnd(v.end ?? '17:00'); setTol(v.late_tolerance_min ?? 15) }
    })
    loadTpls()
  }, [loadTpls])

  const save = async () => {
    const { error } = await supabase.from('settings').upsert({ key: 'work_rules', value: { start, end, late_tolerance_min: tol }, updated_at: new Date().toISOString() })
    setMsg(error ? error.message : 'Aturan jam kerja tersimpan.')
  }
  const reset = () => { setEditId(null); setTName(''); setTType('Room Cleaning'); setTItems('') }
  const edit = (t: Template) => { setEditId(t.id); setTName(t.name); setTType(t.job_type); setTItems(t.items.join('\n')) }
  const saveTpl = async () => {
    const items = tItems.split('\n').map(s => s.trim()).filter(Boolean)
    const row = { name: tName.trim(), job_type: tType, items }
    const { error } = editId ? await supabase.from('mission_templates').update(row).eq('id', editId) : await supabase.from('mission_templates').insert(row)
    setMsg(error ? error.message : 'Template tersimpan.'); if (!error) reset(); loadTpls()
  }
  const delTpl = async (t: Template) => {
    if (!window.confirm(`Hapus template "${t.name}"?`)) return
    const { error } = await supabase.from('mission_templates').delete().eq('id', t.id)
    setMsg(error ? error.message : 'Template dihapus.'); loadTpls()
  }

  const f = 'w-full rounded-lg border p-2.5 text-sm'
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Pengaturan</h1>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <section className="max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Aturan jam kerja (waktu Bali)</h2>
        <label className="block text-sm">Jam mulai<input type="time" className={f} value={start} onChange={e => setStart(e.target.value)} /></label>
        <label className="block text-sm">Jam selesai<input type="time" className={f} value={end} onChange={e => setEnd(e.target.value)} /></label>
        <label className="block text-sm">Toleransi keterlambatan (menit)<input type="number" min={0} className={f} value={tol} onChange={e => setTol(Number(e.target.value))} /></label>
        <button onClick={save} className="w-full rounded-xl bg-emerald-600 p-2.5 text-sm font-medium text-white">Simpan</button>
      </section>

      <ResetHoursCard />

      <OptionalChecklistCard />

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Template checklist</h2>
        <ul className="divide-y text-sm">
          {tpls.map(t => (
            <li key={t.id} className="flex items-center justify-between gap-2 py-2">
              <div><b>{t.name}</b> <span className="text-slate-500">· {t.job_type} · {t.items.length} item</span></div>
              <div className="flex gap-2"><button onClick={() => edit(t)} className="rounded-lg border px-3 py-1">Ubah</button><button onClick={() => delTpl(t)} className="rounded-lg border px-3 py-1 text-red-600">Hapus</button></div>
            </li>
          ))}
        </ul>
        <div className="space-y-2 rounded-xl border p-3">
          <b className="text-sm">{editId ? 'Ubah template' : 'Template baru'}</b>
          <input className={f} placeholder="Nama template" value={tName} onChange={e => setTName(e.target.value)} />
          <select className={f} value={tType} onChange={e => setTType(e.target.value)}>{JOB_TYPES.map(j => <option key={j}>{j}</option>)}</select>
          <textarea className={f} rows={5} placeholder="Item checklist (satu per baris)" value={tItems} onChange={e => setTItems(e.target.value)} />
          <div className="flex gap-2">
            <button onClick={saveTpl} disabled={!tName.trim()} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm text-white disabled:opacity-50">Simpan template</button>
            {editId && <button onClick={reset} className="rounded-xl border px-4 py-2 text-sm">Batal</button>}
          </div>
        </div>
      </section>
    </div>
  )
}
