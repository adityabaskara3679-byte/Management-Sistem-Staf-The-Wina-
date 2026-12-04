import { supabase } from './supabase'
import type { MissionPhoto } from '../types'

export const STATUS_LABEL: Record<string, string> = {
  available: 'Available', accepted: 'Accepted', in_progress: 'In Progress', paused: 'Paused',
  completed: 'Completed', revision_required: 'Revision Required', cancelled: 'Cancelled',
}
export const TYPE_LABEL: Record<string, string> = { open: 'Open', assigned: 'Assigned', team: 'Team' }
export const AREAS = ['Guest Room', 'Bathroom', 'Laundry', 'Garden', 'Pool', 'Common Area', 'Kitchen', 'Storage', 'Maintenance', 'Other']

const OK = ['image/jpeg', 'image/png', 'image/webp']

export async function uploadPhoto(missionId: string, kind: MissionPhoto['kind'], file: File, uid: string): Promise<string | null> {
  if (!OK.includes(file.type)) return 'Format harus JPG, PNG, atau WebP.'
  if (file.size > 5 * 1024 * 1024) return 'Ukuran foto maksimal 5 MB.'
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${missionId}/${crypto.randomUUID()}.${ext}`
  const up = await supabase.storage.from('mission-photos').upload(path, file, { contentType: file.type })
  if (up.error) return up.error.message
  const ins = await supabase.from('mission_photos').insert({ mission_id: missionId, kind, path, uploaded_by: uid })
  return ins.error ? ins.error.message : null
}

export async function signedUrls(paths: string[], bucket = 'mission-photos'): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600)
  const out: Record<string, string> = {}
  ;(data ?? []).forEach(d => { if (d.path && d.signedUrl) out[d.path] = d.signedUrl })
  return out
}

export const JOB_TYPES = ['Room Cleaning', 'Laundry', 'Garden Cleaning', 'General Cleaning', 'Maintenance', 'Other']

export const REPORT_STATUS: Record<string, string> = { reported: 'Dilaporkan', in_progress: 'Dalam proses', resolved: 'Selesai ditindaklanjuti' }
export const REPORT_REASONS = ['Kendala alat/bahan', 'Kondisi kamar tidak memungkinkan', 'Tidak bisa menyelesaikan (waktu/tenaga)', 'Ada kerusakan', 'Lainnya']
export const REQUEST_STATUS: Record<string, string> = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak', cancelled: 'Dibatalkan', completed: 'Selesai' }
