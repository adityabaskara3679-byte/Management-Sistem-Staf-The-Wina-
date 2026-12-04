import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { useRealtimeRefresh } from '../../hooks/useRealtimeRefresh'

export default function InboxCards() {
  const [reports, setReports] = useState(0)
  const [requests, setRequests] = useState(0)
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from('mission_reports').select('id', { count: 'exact', head: true }).eq('status', 'reported'),
      supabase.from('cleaning_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ])
    setReports(a.count ?? 0); setRequests(b.count ?? 0)
  }, [])
  useEffect(() => { load() }, [load])
  useRealtimeRefresh('mission_reports', load)
  useRealtimeRefresh('cleaning_requests', load)

  const card = (to: string, n: number, label: string, hot: string) => (
    <Link to={to} className={`rounded-2xl p-4 shadow-sm ${n > 0 ? hot : 'bg-white'}`}>
      <div className="text-2xl font-semibold">{n}</div><div className="text-xs text-slate-600">{label}</div>
    </Link>
  )
  return (
    <div className="grid grid-cols-2 gap-3">
      {card('/owner/staff-reports', reports, 'Laporan staf baru', 'bg-amber-100')}
      {card('/owner/requests', requests, 'Pengajuan pembersihan menunggu', 'bg-sky-100')}
    </div>
  )
}
