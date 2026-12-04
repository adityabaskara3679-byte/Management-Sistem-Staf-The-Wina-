import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'

export default function OptionalChecklistCard() {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    supabase.from('settings').select('value').eq('key', 'optional_checklist_labels').maybeSingle().then(({ data }) => {
      if (Array.isArray(data?.value)) setText((data!.value as string[]).join('\n'))
    })
  }, [])
  const save = async () => {
    const labels = text.split('\n').map(s => s.trim()).filter(Boolean)
    const { error } = await supabase.from('settings').upsert({ key: 'optional_checklist_labels', value: labels, updated_at: new Date().toISOString() })
    setMsg(error ? error.message : 'Tersimpan. Berlaku untuk misi pembersihan yang dibuat setelah ini.')
  }
  return (
    <section className="max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-semibold">Checklist Tambahan (Opsional)</h2>
      <p className="text-xs text-slate-500">Item di bawah ini menjadi opsional pada misi "Room Cleaning": tidak wajib dicentang untuk menyelesaikan misi. Satu item per baris.</p>
      <textarea className="w-full rounded-lg border p-2.5 text-sm" rows={8} value={text} onChange={e => setText(e.target.value)} />
      <button onClick={save} className="w-full rounded-xl bg-emerald-600 p-2.5 text-sm font-medium text-white">Simpan</button>
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </section>
  )
}
