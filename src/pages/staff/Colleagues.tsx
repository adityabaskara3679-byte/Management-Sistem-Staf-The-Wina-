import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { fetchActiveStaff } from '../../services/attendance'
import type { Profile } from '../../types'

export default function Colleagues() {
  const { session } = useAuth()
  const [rows, setRows] = useState<Profile[]>([])
  useEffect(() => { fetchActiveStaff().then(setRows) }, [])
  const wa = (n: string | null) => { const d = (n ?? '').replace(/\D/g, ''); return d.startsWith('0') ? '62' + d.slice(1) : d }
  const others = rows.filter(r => r.id !== session?.user.id)
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Rekan Kerja</h1>
      {others.length === 0 && <p className="text-sm text-slate-500">Belum ada rekan kerja.</p>}
      <ul className="divide-y rounded-2xl bg-white shadow-sm">
        {others.map(p => (
          <li key={p.id} className="flex items-center justify-between p-3 text-sm">
            <div><div className="font-medium">{p.full_name}</div><div className="text-slate-500">@{p.username}</div></div>
            {p.whatsapp && <a className="rounded-lg border px-3 py-1.5 text-emerald-700" href={`https://wa.me/${wa(p.whatsapp)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
          </li>
        ))}
      </ul>
    </div>
  )
}
