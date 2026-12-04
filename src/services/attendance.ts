import { supabase } from './supabase'
import type { AttendanceRow, AttendanceStatus, Profile } from '../types'

export const TZ = 'Asia/Makassar'
export const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
export const addDays = (s: string, n: number) => {
  const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}
export const fmtTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '-'

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  working: 'Working', off: 'Off', izin: 'Izin', sick: 'Sick', emergency: 'Emergency Leave',
}

export const checkIn = (unitId: string, note: string, photoPath: string | null = null) =>
  supabase.rpc('attendance_check_in', { p_unit_id: unitId, p_note: note || null, p_photo_path: photoPath })
export const checkOut = () => supabase.rpc('attendance_check_out')
export const setDayStatus = (status: AttendanceStatus, note: string) =>
  supabase.rpc('attendance_set_status', { p_status: status, p_note: note || null })

export async function fetchRange(from: string, to: string, userId?: string): Promise<AttendanceRow[]> {
  let q = supabase.from('attendance').select('*').gte('work_date', from).lte('work_date', to)
    .order('work_date', { ascending: false })
  if (userId) q = q.eq('user_id', userId)
  const { data } = await q
  return (data as AttendanceRow[]) ?? []
}

export async function fetchActiveStaff(): Promise<Profile[]> {
  const r = await supabase.from('user_roles').select('user_id').eq('role', 'staff')
  const ids = (r.data ?? []).map((x: { user_id: string }) => x.user_id)
  if (!ids.length) return []
  const p = await supabase.from('profiles').select('*').in('id', ids).eq('status', 'approved')
  return (p.data as Profile[]) ?? []
}
