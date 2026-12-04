import { supabase } from './supabase'
import { addDays } from './attendance'
import type { AttendanceRow } from '../types'

export interface ReportFilter { from: string; to: string; unitId: string; staffId: string }
export interface MissionRow {
  id: string; title: string; unit_id: string; mission_type: string; priority: string; status: string
  deadline: string | null; assigned_to: string | null; started_at: string | null; completed_at: string | null
  created_at: string; job_type: string | null
}
export interface GuestRow { id: string; unit_id: string; request_type: string; mission_id: string | null; created_at: string }

// Rentang tanggal dihitung dalam WITA (UTC+8)
export const startIso = (d: string) => `${d}T00:00:00+08:00`
export const endIso = (d: string) => `${addDays(d, 1)}T00:00:00+08:00`
export const fmtDT = (s: string | null) => (s ? new Date(s).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) : '-')
export const hoursBetween = (a: string | null, b: string | null) =>
  a && b ? Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 3600000) : 0

export const isLate = (m: { deadline: string | null; status: string; completed_at: string | null }) => {
  if (!m.deadline) return false
  const d = new Date(m.deadline).getTime()
  if (m.status === 'completed') return !!m.completed_at && new Date(m.completed_at).getTime() > d
  if (m.status === 'cancelled') return false
  return Date.now() > d
}

// PostgREST membatasi 1000 baris per permintaan, jadi halaman diambil berulang.
export async function fetchAll<T>(build: (a: number, b: number) => PromiseLike<{ data: unknown[] | null }>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < 30; i++) {
    const { data } = await build(i * 1000, i * 1000 + 999)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < 1000) break
  }
  return out
}

export function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  const esc = (v: string | number | null) => {
    const s = v == null ? '' : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\uFEFF' + [headers, ...rows].map(r => r.map(esc).join(',')).join('\r\n')
}
export function downloadCsv(name: string, headers: string[], rows: (string | number | null)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

export async function fetchAttendanceReport(f: ReportFilter): Promise<AttendanceRow[]> {
  return fetchAll<AttendanceRow>((a, b) => {
    let q = supabase.from('attendance').select('*').gte('work_date', f.from).lte('work_date', f.to)
    if (f.unitId) q = q.eq('unit_id', f.unitId)
    if (f.staffId) q = q.eq('user_id', f.staffId)
    return q.order('work_date', { ascending: false }).range(a, b)
  })
}

export async function fetchMissionsReport(f: ReportFilter, field: 'created_at' | 'completed_at') {
  const rows = await fetchAll<MissionRow>((a, b) => {
    let q = supabase.from('missions')
      .select('id,title,unit_id,mission_type,priority,status,deadline,assigned_to,started_at,completed_at,created_at,job_type')
      .gte(field, startIso(f.from)).lt(field, endIso(f.to))
    if (f.unitId) q = q.eq('unit_id', f.unitId)
    return q.order(field, { ascending: false }).range(a, b)
  })
  const as = await fetchAll<{ mission_id: string; user_id: string }>((a, b) =>
    supabase.from('mission_assignments').select('mission_id,user_id').range(a, b))
  const members = new Map<string, string[]>()
  as.forEach(x => members.set(x.mission_id, [...(members.get(x.mission_id) ?? []), x.user_id]))
  // Semua staf yang terlibat (penanggung jawab + anggota tim), tanpa duplikat
  const involved = (m: MissionRow) =>
    Array.from(new Set([m.assigned_to, ...(members.get(m.id) ?? [])].filter(Boolean) as string[]))
  const list = f.staffId ? rows.filter(m => involved(m).includes(f.staffId)) : rows
  return { rows: list, involved }
}

export async function fetchGuestReport(f: ReportFilter): Promise<GuestRow[]> {
  return fetchAll<GuestRow>((a, b) => {
    let q = supabase.from('guest_requests').select('id,unit_id,request_type,mission_id,created_at')
      .gte('created_at', startIso(f.from)).lt('created_at', endIso(f.to))
    if (f.unitId) q = q.eq('unit_id', f.unitId)
    return q.order('created_at', { ascending: false }).range(a, b)
  })
}
