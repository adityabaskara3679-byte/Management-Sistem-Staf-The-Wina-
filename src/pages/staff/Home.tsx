import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { useAuth } from '../../contexts/AuthContext'

export default function StaffHome() {
  const { session, profile } = useAuth()
  const [n, setN] = useState({ available: 0, active: 0, done: 0 })

  useEffect(() => {
    const uid = session?.user.id ?? ''
    const count = async (q: any) => (await q).count ?? 0
    const head = { count: 'exact' as const, head: true }
    Promise.all([
      count(supabase.from('missions').select('id', head).eq('status', 'available')),
      count(supabase.from('missions').select('id', head).eq('assigned_to', uid).in('status', ['accepted', 'in_progress', 'paused', 'revision_required'])),
      count(supabase.from('missions').select('id', head).eq('assigned_to', uid).eq('status', 'completed')),
    ]).then(([available, active, done]) => setN({ available, active, done }))
  }, [session])

  const cards = [['Misi tersedia', n.available], ['Misi saya (aktif)', n.active], ['Misi selesai', n.done]] as const
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Halo, {profile?.full_name}</h1>
        <p className="text-sm text-slate-500">Ambil misi dan selesaikan secara mandiri.</p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {cards.map(([l, v]) => (
          <div key={l} className="rounded-2xl bg-white p-4 shadow-sm"><div className="text-2xl font-semibold">{v}</div><div className="text-xs text-slate-500">{l}</div></div>
        ))}
      </div>
      <Link to="/staff/missions" className="block rounded-2xl bg-emerald-600 p-4 text-center font-medium text-white">Lihat misi</Link>
    </div>
  )
}
