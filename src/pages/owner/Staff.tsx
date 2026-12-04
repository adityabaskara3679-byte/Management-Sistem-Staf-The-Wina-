import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'
import StatusBadge from '../../components/common/StatusBadge'
import type { AccountStatus, Profile } from '../../types'

export default function OwnerStaff() {
  const [rows, setRows] = useState<(Profile & { start_date?: string | null })[]>([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const r = await supabase.from('user_roles').select('user_id').eq('role', 'staff')
    const ids = (r.data ?? []).map((x: { user_id: string }) => x.user_id)
    if (ids.length) {
      const { data } = await supabase.from('profiles').select('*').in('id', ids).order('created_at', { ascending: false })
      setRows((data as Profile[]) ?? [])
    } else setRows([])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const setStatus = async (id: string, status: AccountStatus) => {
    const { error } = await supabase.from('profiles').update({ status }).eq('id', id)
    setMsg(error ? error.message : ''); load()
  }
  const btn = 'rounded-lg border px-3 py-1.5 text-sm'
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Staf</h1>
      {msg && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{msg}</p>}
      {loading && <p className="text-sm text-slate-500">Memuat...</p>}
      {!loading && rows.length === 0 && <p className="text-sm text-slate-500">Belum ada staf.</p>}
      <ul className="divide-y rounded-2xl bg-white shadow-sm">
        {rows.map(p => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <div><div className="font-medium">{p.full_name} <StatusBadge status={p.status} /></div>
              <div className="text-slate-500">@{p.username} · {p.whatsapp ?? '-'}{p.start_date ? ` · mulai ${p.start_date}` : ''}</div></div>
            <div className="flex gap-2">
              {p.status === 'pending' && <><button className={`${btn} bg-emerald-600 text-white`} onClick={() => setStatus(p.id, 'approved')}>Setujui</button><button className={btn} onClick={() => setStatus(p.id, 'rejected')}>Tolak</button></>}
              {p.status === 'approved' && <button className={btn} onClick={() => window.confirm(`Suspend ${p.full_name}?`) && setStatus(p.id, 'suspended')}>Suspend</button>}
              {(p.status === 'suspended' || p.status === 'rejected') && <button className={btn} onClick={() => setStatus(p.id, 'approved')}>Aktifkan</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
