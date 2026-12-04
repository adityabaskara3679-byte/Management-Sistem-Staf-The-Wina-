import { supabase } from './supabase'

export const GUEST_TYPES = ['Room Cleaning', 'Clean Towels', 'New Bed Sheets', 'Drinking Water', 'Amenities',
  'Room Service Assistance', 'Maintenance', 'Report Problem', 'Other Request']

const OK = ['image/jpeg', 'image/png', 'image/webp']
const uuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      })

export async function fetchLocation(token: string): Promise<{ unit_name: string; label: string } | null> {
  const { data } = await supabase.rpc('get_guest_location', { p_token: token })
  return (data as { unit_name: string; label: string }[] | null)?.[0] ?? null
}

export async function submitGuestRequest(token: string, type: string, message: string, file: File | null): Promise<string | null> {
  let path: string | null = null
  if (file) {
    if (!OK.includes(file.type)) return 'Photo must be JPG, PNG or WebP.'
    if (file.size > 5 * 1024 * 1024) return 'Photo must be under 5 MB.'
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    path = `${uuid()}.${ext}`
    const up = await supabase.storage.from('guest-photos').upload(path, file, { contentType: file.type })
    if (up.error) return up.error.message
  }
  const { error } = await supabase.rpc('submit_guest_request', { p_token: token, p_type: type, p_message: message || null, p_photo_path: path })
  return error ? error.message : null
}
