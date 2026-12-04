import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { TYPE_LABEL } from '../../services/missions'
import MissionBadge from '../../components/missions/MissionBadge'
import type { MissionFull } from '../../types'

export default function StaffMissions() {
  const { session } = useAuth()
  const uid = session?.user.id ?? ''
  const [all, setAll] = useState<MissionFull[]>([])
  const [joined, setJoined] = useState<Set<string>>(new Set())
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const [m, a] = await Promise.all([
      supabase.from('missions').select('*').order('created_at', { ascending: false }).limit(150),
      supabase.from('mission_assignments').select('mission_id').eq('user_id', uid),
    ])
    setAll((m.data as MissionFull[]) ?? [])
    setJoined(new Set((a.data ?? []).map((r: { mission_id: string }) => r.mission_id)))
  }, [uid])
  useEffect(() => { load() }, [load])

  const act = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setMsg(''); const { error } = await p; setMsg(error ? error.message : ok); load()
  }

  const mine = (m: MissionFull) => (m.assigned_to === uid && m.status !== 'available') || joined.has(m.id)
  const available = all.filter(m => !mine(m) && (m.status === 'available' || (m.mission_type === 'team' && ['accepted', 'in_progress', 'paused'].includes(m.status))))
  const my = all.filter(mine)

  const Card = ({ m }: { m: MissionFull }) => (
    <div className="flex items-start justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <Link to={`/staff/missions/${m.id}`} className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><h3 className="truncate font-medium">{m.title}</h3><MissionBadge status={m.status} /></div>
        <p className="truncate text-sm text-slate-500">{m.description}</p>
        <div className="mt-1 text-xs text-slate-500">{TYPE_LABEL[m.mission_type]} · {m.priority}</div>
        <div className="mt-2 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${m.progress}%` }} /></div>
      </Link>
      {!mine(m) && m.mission_type !== 'team' && (
        <button onClick={() => act(supabase.rpc('take_mission', { p_mission_id: m.id }), 'Misi diambil.')} className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white">Take</button>
      )}
      {!mine(m) && m.mission_type === 'team' && (
        <button onClick={() => act(supabase.rpc('join_mission', { p_id: m.id }), 'Anda bergabung.')} className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white">Join</button>
      )}
    </div>
  )

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Misi</h1>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm">{msg}</p>}
      <h2 className="font-medium">Tersedia</h2>
      {available.length === 0 && <p className="text-sm text-slate-500">Belum ada misi tersedia.</p>}
      {available.map(m => <Card key={m.id} m={m} />)}
      <h2 className="pt-2 font-medium">Misi saya</h2>
      {my.length === 0 && <p className="text-sm text-slate-500">Anda belum mengambil misi.</p>}
      {my.map(m => <Card key={m.id} m={m} />)}
    </div>
  )
}
