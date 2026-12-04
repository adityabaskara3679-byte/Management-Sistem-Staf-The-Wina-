import { supabase } from './supabase'

export type RoomStatus = 'not_cleaned' | 'cleaning' | 'cleaned' | 'needs_reclean' | 'cleaning_request'

export interface MonitorRoom {
  unit_id: string; unit_name: string; room_id: string; room_name: string; status: RoomStatus
  mission_id: string | null; staff_name: string | null; started_at: string | null; completed_at: string | null
  progress: number | null; staff_note: string | null; photo_count: number; is_reclean: boolean; mission_status: string | null
  last_cleaned_at: string | null; last_cleaned_by: string | null; valid_until: string | null; request_id: string | null; request_staff: string | null
}
export interface MissionDetail {
  id: string; title: string; status: string; progress: number; started_at: string | null; completed_at: string | null
  created_at: string; staff_note: string | null; is_reclean: boolean; revision_reason: string | null; staff: string | null
  checklist: { label: string; done: boolean; required: boolean }[]
  photos: { kind: 'before' | 'after' | 'other'; path: string }[]
}
export interface RoomHistoryRow {
  mission_id: string; title: string; status: string; is_reclean: boolean; staff_name: string | null
  started_at: string | null; completed_at: string | null; created_at: string; staff_note: string | null; photo_count: number
  extras_done: string | null
}

export const ROOM_STATUS: Record<RoomStatus, { label: string; card: string; chip: string }> = {
  not_cleaned: { label: 'Belum Dibersihkan', card: 'border-slate-300 bg-white', chip: 'bg-slate-200 text-slate-700' },
  cleaning: { label: 'Sedang Dibersihkan', card: 'border-amber-400 bg-amber-50', chip: 'bg-amber-200 text-amber-900' },
  cleaned: { label: 'Sudah Dibersihkan', card: 'border-emerald-400 bg-emerald-50', chip: 'bg-emerald-200 text-emerald-900' },
  needs_reclean: { label: 'Perlu Dibersihkan Ulang', card: 'border-red-400 bg-red-50', chip: 'bg-red-200 text-red-900' },
  cleaning_request: { label: 'Pengajuan Pembersihan', card: 'border-sky-400 bg-sky-50', chip: 'bg-sky-200 text-sky-900' },
}

export async function fetchMonitoring(date: string): Promise<MonitorRoom[]> {
  const { data, error } = await supabase.rpc('room_monitoring', { p_date: date })
  if (error) throw new Error(error.message)
  return (data as MonitorRoom[]) ?? []
}

export const fmtT = (s: string | null) =>
  s ? new Date(s).toLocaleTimeString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit' }) : '-'
export const fmtDT = (s: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) : '-')
export const durationText = (a: string | null, b: string | null) => {
  if (!a || !b) return '-'
  const min = Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000))
  return min >= 60 ? `${Math.floor(min / 60)} j ${min % 60} m` : `${min} m`
}

export const fmtShort = (s: string | null) =>
  s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'
