import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'

export default function ResetHoursCard() {
  const [hours, setHours] = useState(72)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    supabase.from('settings').select('value').eq('key', 'cleaning_reset_hours').maybeSingle().then(({ data }) => {
      const v = Number(data?.value); if (v > 0) setHours(v)
    })
  }, [])
  const save = async () => {
    if (!Number.isInteger(hours) || hours < 1 || hours > 720) return setMsg('Isi bilangan bulat 1-720 jam.')
    const { error } = await supabase.from('settings').upsert({ key: 'cleaning_reset_hours', value: hours, updated_at: new Date().toISOString() })
    setMsg(error ? error.message : 'Tersimpan. Berlaku langsung di Monitoring.')
  }
  return (
    <section className="max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-semibold">Reset status kebersihan kamar</h2>
      <p className="text-xs text-slate-500">Kamar "Sudah Dibersihkan" otomatis kembali "Belum Dibersihkan" setelah sekian jam sejak pembersihan selesai (bawaan 72 jam). Histori tidak dihapus.</p>
      <label className="block text-sm">Jam<input type="number" min={1} max={720} className="w-full rounded-lg border p-2.5 text-sm" value={hours} onChange={e => setHours(Number(e.target.value))} /></label>
      <button onClick={save} className="w-full rounded-xl bg-emerald-600 p-2.5 text-sm font-medium text-white">Simpan</button>
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </section>
  )
}
